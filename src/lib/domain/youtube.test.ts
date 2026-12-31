import assert from "node:assert/strict";
import test from "node:test";
import { simulatedViews } from "./youtube-demo";
import { publicViewCount, youtubeStaging } from "./youtube";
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

test("production cannot enable the staging flow", () => {
  const env = process.env;
  try {
    process.env = { ...env, VERCEL_ENV: "production", VERCEL: "1", NEON_PROJECT_ID: "autumn-frog-23465979" };
    assert.equal(youtubeStaging(), false);
    process.env.VERCEL_ENV = "preview";
    assert.equal(youtubeStaging(), true);
    process.env.NEON_PROJECT_ID = "other";
    assert.equal(youtubeStaging(), false);
  } finally { process.env = env; }
});
