import { test, expect } from "@playwright/test";
import { Client } from "pg";
import { randomUUID } from "node:crypto";
import { LocalConnections } from "./http2-client";

// Only the disposable cluster created by run.mjs. No configurable target.
test("500 synthetic dashboards with active streams", async () => {
  test.skip(process.env.CLIPPULSE_CAPACITY !== "500");
  test.setTimeout(240000);
  const dbURL = new URL(process.env.DATABASE_URL!);
  expect(dbURL.host).toBe("127.0.0.1:55437");
  expect(process.env.AUTH_GOOGLE_ID).toBe("clippulse-test");
  const db = new Client({ connectionString: dbURL.href });
  const stop = new AbortController();
  const connections = process.env.CLIPPULSE_HTTP2 === "1" ? new LocalConnections() : null;
  console.log("Transport", connections ? "HTTP/2 loopback" : "HTTP/1.1");
  const users = Array.from({ length: 500 }, (_, n) => ({
    n, id: randomUUID(), token: randomUUID(), role: n % 5 ? "clipper" : "creator",
    campaign: "Capacity " + Math.floor(n / 5),
  }));
  const instances = Number(process.env.CLIPPULSE_INSTANCES ?? 1);
  console.log("Dashboard server instances", instances);
  const origin = (n: number) => "http://127.0.0.1:" + (3219 + n % instances);
  const stats = (name: string, times: number[]) => {
    times.sort((a, b) => a - b);
    console.log(name, { count: times.length, p50: times[249], p95: times[474], max: times.at(-1) });
  };
  await db.connect();
  try {
    if (process.env.PROFILE_DASHBOARD) {
      for (const path of ["/api/health", "/sign-in"]) {
        await (await fetch(origin(0) + path)).text();
        stats(path + " baseline ms", await Promise.all(users.map(async ({ n }) => {
          const start = Date.now();
          const res = await fetch(origin(n) + path);
          await res.text();
          if (!res.ok) throw new Error("Profile request failed");
          return Date.now() - start;
        })));
      }
    }
    await db.query(`CREATE TEMP TABLE fixtures AS SELECT * FROM json_to_recordset($1::json)
      AS f(n int, id uuid, token text, role text, campaign text)`, [JSON.stringify(users)]);
    await db.query(`
      INSERT INTO "User" (id, email, role, "onboardingComplete", "updatedAt")
        SELECT id, n||'@capacity.test', upper(role)::"UserRole", true, now() FROM fixtures;
      INSERT INTO "Session" (id, "userId", "sessionToken", expires)
        SELECT gen_random_uuid()::text, id, token, (now() AT TIME ZONE 'UTC')+interval '15 minutes' FROM fixtures;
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
    type User = typeof users[number];
    function request(user: User, path: string, signal = AbortSignal.timeout(30000)) {
      const base = origin(user.n);
      const auth = headers(path === "/sign-in" ? "" : user.token);
      return connections
        ? connections.get(user.n, base, path, auth.cookie, signal)
        : fetch(base + path, { headers: auth, signal, redirect: "manual" });
    }
    function correctClips(user: User, body: string) {
      const clips = new Set(body.match(/shorts\/[0-9]{11}/g));
      const owners = user.role === "creator" ? [1, 2, 3, 4].map(i => user.n + i) : [user.n];
      return clips.size === owners.length * 5 && owners.every(owner =>
        [1, 2, 3, 4, 5].every(i => clips.has("shorts/" + String(10 * owner + i).padStart(11, "0"))));
    }
    const readers = new Map<User, { reader: ReadableStreamDefaultReader<string>; buffer: string }>();
    async function signal(user: User, paused = false, revoked = false) {
      const stream = readers.get(user)!;
      let text = "";
      // TCP can split an event or deliver a heartbeat and snapshot together.
      // Consume exactly one data event and retain the next frame for its check.
      while (!text) {
        const end = stream.buffer.indexOf("\n\n");
        if (end >= 0) {
          const frame = stream.buffer.slice(0, end);
          stream.buffer = stream.buffer.slice(end + 2);
          if (frame.startsWith("data: ")) text = frame.slice(6);
          continue;
        }
        const chunk = await stream.reader.read();
        if (chunk.done) throw new Error("Live connection ended early");
        stream.buffer += chunk.value;
      }
      if (revoked) {
        expect(text).toBe("refresh");
        return;
      }
      const snapshot = JSON.parse(text);
      const { data } = snapshot;
      const creator = user.role === "creator";
      const titles = new Set(text.match(/Capacity [0-9]+/g));
      if (snapshot.userId !== user.id || snapshot.role !== user.role.toUpperCase()
        || titles.size !== 1 || !titles.has(user.campaign) || !correctClips(user, text)
        || (creator ? data[0].submissions.length !== 20 || data[0].status !== (paused ? "PAUSED" : "ACTIVE")
          : data.submissions.length !== 5 || data.campaigns.length !== (paused ? 0 : 1)
            || text.includes('"inviteCode"'))) {
        throw new Error("Wrong stream owner, state or submission count");
      }
    }
    async function setup(action: (user: User) => Promise<void>) {
      for (let i = 0; i < users.length; i += 25) {
        await Promise.all(users.slice(i, i+25).map(action));
      }
    }
    async function openStreams() {
      const opened = Date.now();
      await setup(async user => {
        const res = await request(user, "/api/dashboard/events", stop.signal);
        if (res.status !== 200 || !res.body) throw new Error("Stream HTTP " + res.status);
        readers.set(user, { reader: res.body.pipeThrough(new TextDecoderStream()).getReader(), buffer: "" });
        await signal(user);
      });
      console.log("Streams ready", readers.size, Date.now() - opened, "ms");
    }
    const firstVisit = process.env.CLIPPULSE_SIGN_IN_FIRST === "1";
    if (firstVisit) {
      const signInTimes: number[] = [];
      await setup(async user => {
        const start = Date.now();
        const login = await request(user, "/sign-in");
        if (login.status !== 200 || !(await login.text()).includes("Continue with Google")) {
          throw new Error("Sign-in page unavailable");
        }
        signInTimes.push(Date.now() - start);
      });
      stats("sign-in page ms (batches of 25)", signInTimes);
      // Model newly issued database sessions. The existing stream-first
      // workload renews the short fixture sessions while opening streams.
      await db.query(`UPDATE "Session" SET expires=(now() AT TIME ZONE 'UTC')+interval '30 days'
        WHERE "sessionToken" IN (SELECT token FROM fixtures)`);
    } else {
      await openStreams();
    }
    const landing = process.env.CLIPPULSE_LANDING === "1";
    console.log("Dashboard entry", landing ? "home" : "role URLs");
    async function dbConnections() {
      const { rows } = await db.query(`SELECT count(*)::int AS clients FROM pg_stat_activity
        WHERE datname = current_database() AND backend_type = 'client backend' AND pid <> pg_backend_pid()`);
      return rows[0].clients as number;
    }
    const before = await dbConnections();
    for (const phase of ["initial", "paused", "resumed"]) {
      if (phase !== "initial") {
        const start = Date.now();
        await db.query(`UPDATE "Campaign" SET status=$1 WHERE "creatorId" IN (SELECT id FROM fixtures)`,
          [phase === "paused" ? "PAUSED" : "ACTIVE"]);
        stats(phase + " full live update ms", await Promise.all(users.map(async user => {
          await signal(user, phase === "paused");
          return Date.now() - start;
        })));
      }
      const wave = Date.now();
      const arrival: number[] = [];
      const toHeaders: number[] = [];
      const toBody: number[] = [];
      let totalBytes = 0;
      const results = await Promise.allSettled(users.map(async user => {
        const start = Date.now();
        const res = await request(user, landing ? "/" : "/" + user.role);
        const headersAt = Date.now();
        const html = await res.text();
        const received = Number(res.headers.get("x-test-received"));
        if (received) {
          arrival.push(received - start);
          toHeaders.push(headersAt - received);
          toBody.push(Date.now() - headersAt);
        }
        totalBytes += Buffer.byteLength(html);
        const expected = user.role === "creator"
          ? (phase === "paused" ? "PAUSED" : "ACTIVE")
          : (phase === "paused" ? "There are no active campaigns" : "Campaign brief");
        const titles = new Set(html.match(/Capacity [0-9]+/g));
        if (res.status !== 200 || titles.size !== 1 || !titles.has(user.campaign) || !html.includes(expected)
          || !correctClips(user, html) || !res.headers.get("cache-control")?.includes("no-store")) {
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
      if (arrival.length === users.length) {
        stats(phase + " dispatch to Node ms", arrival);
        stats(phase + " Node to response headers ms", toHeaders);
        stats(phase + " headers to complete HTML ms", toBody);
      }
      console.log("Total HTML bytes", totalBytes);
      console.log("Wave duration ms", Date.now() - wave, "errors", results.length - times.length);
      if (phase === "initial") console.log("Database connections before/after", before, await dbConnections());
      expect.soft(times.length).toBe(500);
      if (firstVisit && phase === "initial") await openStreams();
    }
    for (const user of users.slice(0, 2)) {
      await db.query('DELETE FROM "Session" WHERE "sessionToken"=$1', [user.token]);
      await db.query("SELECT pg_notify('clippulse_dashboard', $1)", [user.id]);
      await signal(user, false, true);
      const signedOut = await request(user, landing ? "/" : "/" + user.role);
      expect(signedOut.status).toBe(307);
      expect(signedOut.headers.get("location")).toBe("/sign-in");
    }
  } finally {
    stop.abort();
    connections?.close();
    await db.end();
  }
});
