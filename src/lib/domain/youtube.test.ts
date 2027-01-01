import { assertDatabaseIsolation, isolatedPreview, localFixture } from "../isolation";
import assert from "node:assert/strict";
import test from "node:test";
import { simulatedViews } from "./youtube-demo";
import { publicViewCount } from "./youtube";
import { calculateEarningsCents } from "./cpm";

const id = "abcdeFG_123";
const item = {
  id, status: { privacyStatus: "public", uploadStatus: "processed" },
  statistics: { viewCount: "1234" },
};

test("reads the requested public count without putting credentials in the URL", async () => {
  const count = await publicViewCount(id, "test-key", async (input, options) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://www.googleapis.com");
    assert.equal(url.searchParams.get("id"), id);
    assert.equal(url.searchParams.has("key"), false);
    assert.equal(new Headers(options?.headers).get("X-Goog-Api-Key"), "test-key");
    return Response.json({ items: [item] });
  });
  assert.equal(count, "1234");
  assert.equal(await publicViewCount(id, "key", async () =>
    Response.json({ items: [{ ...item, statistics: { viewCount: "0" } }] })), "0");
});

test("missing, private, mismatched, malformed and failed results stay unavailable", async () => {
  for (const items of [[], [item, item], [{ ...item, id: "different" }],
    [{ ...item, status: { ...item.status, privacyStatus: "private" } }],
    [{ ...item, statistics: {} }], [{ ...item, statistics: { viewCount: "-1" } }]]) {
    assert.equal(await publicViewCount(id, "key", async () => Response.json({ items })), null);
  }
  assert.equal(await publicViewCount(id, "key", async () => new Response(null, { status: 403 })), null);
  assert.equal(await publicViewCount(id, "key", async () => { throw Error("timeout"); }), null);
});

test("simulation is explicit and never calls Google", async () => {
  let calls = 0;
  for (const [video, key] of [["CPdemo01000", "key"], ["bad", "key"], [id, ""]]) {
    await publicViewCount(video, key, async () => { calls++; return Response.json({}); });
  }
  assert.equal(calls, 0);
  assert.equal(simulatedViews(id), null);
  assert.equal(simulatedViews("CPdemo00000"), 0);
  assert.equal(calculateEarningsCents(simulatedViews("CPdemo01234")!, "2.50"), 309);
});

const direct = "ep-test-123.eu-central-1.aws.neon.tech";
const pooled = direct.replace(".", "-pooler.");
const preview = {
  VERCEL: "1", VERCEL_ENV: "preview", VERCEL_PROJECT_ID: "prj_ATI1VwSM69nRP96JPvScWZuRXGzb",
  NEON_PROJECT_ID: "autumn-frog-23465979", CLIPPULSE_STAGING_HOST: direct,
  PGHOST: pooled, PGHOST_UNPOOLED: direct,
  DATABASE_URL: "postgresql://user:pass@" + pooled + "/neondb?sslmode=require&channel_binding=require",
  DATABASE_URL_UNPOOLED: "postgres://user:pass@" + direct + "/neondb?sslmode=verify-full",
};

test("preview requires independent staging identity and both database endpoints", () => {
  assertDatabaseIsolation(preview);
  assert.equal(isolatedPreview(preview), true);
  for (const key of Object.keys(preview)) {
    const env = { ...preview, [key]: undefined };
    assert.equal(isolatedPreview(env), false);
    assert.throws(() => assertDatabaseIsolation(env), /isolation/);
  }
  for (const change of [{ VERCEL_ENV: "production" }, { NEON_PROJECT_ID: "other" },
    { VERCEL_PROJECT_ID: "production" }, { PGHOST: direct }, { CLIPPULSE_STAGING_HOST: pooled },
    { DATABASE_URL_UNPOOLED: preview.DATABASE_URL_UNPOOLED.replace(direct, "other.neon.tech") }]) {
    assert.throws(() => assertDatabaseIsolation({ ...preview, ...change }), /isolation/);
  }
});

test("preview rejects misleading hosts and pg connection overrides without leaking URLs", () => {
  const url = preview.DATABASE_URL;
  for (const DATABASE_URL of ["bad", url.replace(pooled, pooled + ".example.com"),
    url.replace(pooled, "production.neon.tech"), url.replace(pooled, pooled + "@example.org"),
    url.replace("postgresql", "http"), url.replace("neondb", "other"), url.replace("require", "disable"),
    url + "&host=other", url + "&%68ost=other", url + "&options=endpoint%3Dother",
    url + "&sslmode=disable", url + "&port=6543", url + "#fragment"]) {
    assert.throws(() => assertDatabaseIsolation({ ...preview, DATABASE_URL }),
      { message: "Staging database isolation check failed." });
  }
});

test("local fixture identity cannot authorize a remote database or hosted simulation", () => {
  const fixture = { AUTH_GOOGLE_ID: "clippulse-test", AUTH_URL: "http://localhost:3219",
    DATABASE_URL: "postgresql://postgres:" + "a".repeat(64) + "@127.0.0.1:55437/postgres" };
  assert.equal(localFixture(fixture), true);
  for (const change of [{ VERCEL_ENV: "production" }, { VERCEL: "1" },
    { DATABASE_URL: preview.DATABASE_URL }, { DATABASE_URL_UNPOOLED: preview.DATABASE_URL_UNPOOLED },
    { DATABASE_URL: fixture.DATABASE_URL + "?host=other" }]) {
    assert.throws(() => assertDatabaseIsolation({ ...fixture, ...change }), /isolation/);
  }
});
