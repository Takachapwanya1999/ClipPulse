import { test, expect } from "@playwright/test";
import { Client } from "pg";
import { randomUUID } from "node:crypto";

// Only the disposable cluster created by run.mjs. No configurable target.
test("500 synthetic dashboards with active streams", async () => {
  test.skip(process.env.CLIPPULSE_CAPACITY !== "500");
  test.setTimeout(240000);
  const dbURL = new URL(process.env.DATABASE_URL!);
  expect(dbURL.host).toBe("127.0.0.1:55437");
  expect(process.env.AUTH_GOOGLE_ID).toBe("clippulse-test");
  const db = new Client({ connectionString: dbURL.href });
  const stop = new AbortController();
  const users = Array.from({ length: 500 }, (_, n) => ({
    n, id: randomUUID(), token: randomUUID(), role: n % 5 ? "clipper" : "creator",
    campaign: "Capacity " + Math.floor(n / 5),
  }));
  const origin = "http://127.0.0.1:3219";
  const stats = (name: string, times: number[]) => {
    times.sort((a, b) => a - b);
    console.log(name, { count: times.length, p50: times[249], p95: times[474], max: times.at(-1) });
  };
  await db.connect();
  try {
    await db.query(`CREATE TEMP TABLE fixtures AS SELECT * FROM json_to_recordset($1::json)
      AS f(n int, id uuid, token text, role text, campaign text)`, [JSON.stringify(users)]);
    await db.query(`
      INSERT INTO "User" (id, email, role, "onboardingComplete", "updatedAt")
        SELECT id, n||'@capacity.test', upper(role)::"UserRole", true, now() FROM fixtures;
      INSERT INTO "Session" (id, "userId", "sessionToken", expires)
        SELECT gen_random_uuid()::text, id, token, now()+interval '15 minutes' FROM fixtures;
      INSERT INTO "Campaign" (id,"creatorId","inviteCode",title,"podcastName","episodeOrDriveUrl",
        "cpmRate","totalBudget","remainingBudget",status,"updatedAt")
        SELECT gen_random_uuid(), id, gen_random_uuid()::text, campaign, 'Sample', 'https://example.test/',
          2.50, 100, 100, 'ACTIVE', now() FROM fixtures WHERE role='creator';
      INSERT INTO "CampaignMember" (id,"campaignId","clipperId")
        SELECT gen_random_uuid(),c.id,f.id FROM fixtures f JOIN "Campaign" c ON c.title=f.campaign
        WHERE f.role='clipper';
      INSERT INTO "Submission" (id,"campaignId","clipperId",platform,"rawUrl","normalizedUrl","updatedAt")
        SELECT gen_random_uuid(), c.id, f.id, 'YOUTUBE_SHORTS', 'https://example.test/',
          'https://youtube.com/shorts/'||lpad((10*f.n+i)::text,11,'0'),now()
        FROM fixtures f JOIN "Campaign" c ON c.title=f.campaign CROSS JOIN generate_series(1,5) i
        WHERE f.role='clipper';
    `);
    const headers = (token: string) => ({ cookie: "authjs.session-token=" + token });
    const readers: ReadableStreamDefaultReader<Uint8Array>[] = [];
    async function signal(reader: ReadableStreamDefaultReader<Uint8Array>) {
      let text = "";
      while (!text.includes("data: refresh")) {
        const chunk = await reader.read();
        if (chunk.done) throw new Error("Live connection ended early");
        text += new TextDecoder().decode(chunk.value);
      }
    }
    const opened = Date.now();
    for (let i = 0; i < users.length; i += 25) {
      await Promise.all(users.slice(i, i+25).map(async user => {
        const res = await fetch(origin + "/api/dashboard/events", {
          signal: stop.signal, headers: headers(user.token), redirect: "error",
        });
        if (res.status !== 200 || !res.body) throw new Error("Stream HTTP " + res.status);
        const reader = res.body.getReader();
        await signal(reader);
        readers.push(reader);
      }));
    }
    console.log("Streams ready", readers.length, Date.now() - opened, "ms");
    for (const phase of ["initial", "paused", "resumed"]) {
      if (phase !== "initial") {
        const start = Date.now();
        await db.query(`UPDATE "Campaign" SET status=$1 WHERE "creatorId" IN (SELECT id FROM fixtures)`,
          [phase === "paused" ? "PAUSED" : "ACTIVE"]);
        stats(phase + " notification ms", await Promise.all(readers.map(async reader => {
          await signal(reader);
          return Date.now() - start;
        })));
      }
      const wave = Date.now();
      const results = await Promise.allSettled(users.map(async user => {
        const start = Date.now();
        const res = await fetch(origin + "/" + user.role, {
          headers: headers(user.token), signal: AbortSignal.timeout(30000), redirect: "error",
        });
        const html = await res.text();
        const expected = user.role === "creator"
          ? (phase === "paused" ? "PAUSED" : "ACTIVE")
          : (phase === "paused" ? "There are no active campaigns" : "Campaign brief");
        const titles = new Set(html.match(/Capacity [0-9]+/g));
        if (res.status !== 200 || titles.size !== 1 || !titles.has(user.campaign) || !html.includes(expected)) {
          throw new Error("Unexpected dashboard or role data, HTTP " + res.status);
        }
        return Date.now() - start;
      }));
      const times = results.flatMap(r => r.status === "fulfilled" ? [r.value] : []);
      const errors = new Map<string, number>();
      for (const result of results) {
        if (result.status === "rejected") {
          const reason = result.reason.cause?.code ?? result.reason.message;
          errors.set(reason, (errors.get(reason) ?? 0) + 1);
        }
      }
      if (errors.size) console.log("Request failures", Object.fromEntries(errors));
      stats(phase + " dashboard ms", times);
      console.log("Wave duration ms", Date.now() - wave, "errors", results.length - times.length);
      expect.soft(times.length).toBe(500);
    }
  } finally {
    stop.abort();
    await db.end();
  }
});
