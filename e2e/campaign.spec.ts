import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

// Headless pages stay visible even when another page is brought to front.
async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate(value => {
    if (value) Object.defineProperty(document, "hidden", { configurable: true, value });
    else Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event(value ? "blur" : "focus"));
  }, hidden);
}

async function returnToDashboard(page: Page, blocked: boolean) {
  const fresh = blocked ? page.waitForRequest(request =>
    request.headers().rsc === "1" && new URL(request.url()).pathname === new URL(page.url()).pathname,
    { timeout: 2000 },
  ) : page.waitForResponse(response =>
    response.url().endsWith("/api/dashboard/events") && response.status() === 200,
    { timeout: 2000 },
  );
  await setHidden(page, false);
  await fresh;
}

async function login(page: Page, identity: string) {
  await page.route("https://accounts.google.com/**", async route => {
    const params = new URL(route.request().url()).searchParams;
    const callback = new URL(params.get("redirect_uri")!);
    expect(callback.href).toBe(process.env.AUTH_URL + "/api/auth/callback/google");
    expect(params.get("client_id")).toBe("clippulse-test");
    expect(params.get("code_challenge_method")).toBe("S256");
    callback.searchParams.set("code", identity);
    callback.searchParams.set("state", params.get("state")!);
    await route.fulfill({ status: 302, headers: { location: callback.href } });
  });
  await page.goto("/creator");
  await expect(page).toHaveURL(/sign-in/);
  await page.getByText("Continue with Google").click();
}

test("clip previews and guide work across phone and desktop layouts", async ({ page }, info) => {
  await page.goto("/sign-in");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1366, 820, 375]) {
    await page.setViewportSize({ width, height: 840 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath(`landing-${width}.png`), fullPage: true });
    await page.getByRole("button", { name: "Podcast preview" }).click();
    await expect(page.getByRole("button", { name: "Podcast preview" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "How it works" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByText("Got it").click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.getByRole("button", { name: "Skateboarding preview" }).click();
  }
});

test("beta denies a new Google identity before signup but admits a linked account", async ({ page, browser }) => {
  const url = new URL(process.env.DATABASE_URL!);
  expect(url.host).toBe("127.0.0.1:55437");
  const db = new Client({ connectionString: url.href });
  await db.connect();
  const returning = await browser.newPage();
  try {
    await login(page, "visitor");
    await expect(page).toHaveURL(/error=InviteRequired/);
    await expect(page.getByRole("alert")).toContainText("hasn’t been invited");
    await expect(page.getByRole("link", { name: "Request access on LinkedIn" })).toHaveAttribute(
      "href", "https://www.linkedin.com/in/takafakare-chapwanya-098433263/");
    expect(await (await page.request.get("/api/auth/session")).json()).toBeNull();
    expect((await db.query(`SELECT id FROM "User" WHERE email='visitor@example.test'`)).rowCount).toBe(0);
    expect((await db.query(`SELECT id FROM "Account" WHERE "providerAccountId"='visitor'`)).rowCount).toBe(0);
    await page.goto("/onboarding");
    await expect(page).toHaveURL(/sign-in/);
    await db.query(`WITH existing AS (
      INSERT INTO "User" (id,email,"updatedAt","onboardingComplete")
      VALUES (gen_random_uuid(),'returning@example.test',NOW(),true) RETURNING id
    ) INSERT INTO "Account" (id,"userId",type,provider,"providerAccountId")
      SELECT 'returning',id,'oidc','google','returning' FROM existing`);
    await login(returning, "returning");
    await expect(returning.getByText("CLIPPER WORKSPACE")).toBeVisible();
  } finally {
    await returning.close();
    await db.end();
  }
});

test("unverified Google email cannot sign in", async ({ page }) => {
  const health = await page.request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ status: "ok" });
  expect(health.headers()["cache-control"]).toContain("no-store");
  expect(health.headers()["x-frame-options"]).toBe("DENY");
  expect(health.headers()["permissions-policy"]).toContain("camera=()");
  expect((await page.request.get("/api/dashboard/events")).status()).toBe(401);
  await login(page, "unverified");
  await expect(page).toHaveURL(/error=AccessDenied/);
  expect(await (await page.request.get("/api/auth/session")).json()).toBeNull();
});

test("private campaign from onboarding through recorded payment", async ({ page, browser }) => {
  test.setTimeout(100_000);
  const clipper = await browser.newPage();
  let blocked = true;
  const failures = new Set<Page>();
  for (const [user, role] of [[page, "creator"], [clipper, "clipper"]] as const) {
    await user.route("**/api/dashboard/events", route => {
      if (!blocked) return route.continue();
      failures.add(user);
      return route.fulfill({ status: 503, body: "Stream unavailable" });
    });
    await login(user, role);
    await expect(user).toHaveURL(/onboarding/);
    await user.locator(`[value="${role.toUpperCase()}"]`).check();
    await user.getByText("Continue", { exact: true }).click();
    await expect(user).toHaveURL(new RegExp("/" + role + "$"));
    await user.setViewportSize({ width: 375, height: 812 });
    await user.evaluate(() => document.fonts.ready);
    expect(await user.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await user.screenshot({ path: test.info().outputPath(role + ".png"), fullPage: true });
    await user.setViewportSize({ width: 1280, height: 800 });
  }
  await clipper.goto("/creator");
  await expect(clipper).toHaveURL(/clipper$/);
  await page.fill("#title", "Launch episode");
  await page.fill("#podcastName", "Studio");
  await page.fill("#episodeOrDriveUrl", "https://example.test/source");
  await page.fill("#cpmRate", "2.5");
  await page.fill("#totalBudget", "5");
  await page.fill("#guidelines", "Use subtitles");
  await page.getByText("Create draft campaign").click();
  const invite = await page.locator("article strong").first().innerText();
  await page.getByText("Activate", { exact: true }).click();
  await expect(page.getByText("Pause", { exact: true })).toBeVisible();
  await expect.poll(() => failures.size).toBe(2);
  await expect(clipper.locator("#campaignId")).toHaveCount(0);
  await clipper.fill("#inviteCode", invite);
  await clipper.getByText("Join campaign").click();
  await clipper.locator("summary").click();
  await expect(clipper.getByText("Use subtitles")).toBeVisible();
  await setHidden(page, true);
  await returnToDashboard(page, blocked);
  await expect(page.getByText("Pause", { exact: true })).toBeVisible();
  for (const suffix of ["", "?feature=share"]) {
    await clipper.selectOption("#campaignId", { index: 1 });
    await clipper.fill("#rawUrl", "https://instagram.com/reel/abcdefghijk" + suffix);
    await clipper.getByText("Submit clip", { exact: true }).click();
    await expect(clipper.getByText(suffix ? /already been submitted/ : "PENDING", { exact: true })).toBeVisible();
  }
  await expect(page.getByText("PENDING", { exact: true })).toBeVisible({ timeout: 20000 });
  const approve = page.getByText("Save snapshot & approve");
  await page.getByLabel("Verified views", { exact: true }).fill("2002");
  await approve.click();
  await expect(page.getByText(/would exceed/)).toBeVisible();
  await page.getByLabel("Verified views", { exact: true }).fill("1000");
  await approve.click();
  await expect(page.getByText("Remaining $2.50")).toBeVisible();
  await expect(clipper.getByText("APPROVED", { exact: true })).toBeVisible({ timeout: 20000 });
  await expect(clipper.getByText("Earned: $2.50")).toBeVisible();
  const recovered = [page, clipper].map(user => user.waitForResponse(
    response => response.url().endsWith("/api/dashboard/events") && response.status() === 200,
    { timeout: 20000 },
  ));
  blocked = false;
  await Promise.all(recovered);
  await expect(page.getByText("Remaining $2.50")).toBeVisible();
  await expect(clipper.getByText("Earned: $2.50")).toHaveCount(1);
  await page.getByLabel("Verified views", { exact: true }).fill("2000");
  await approve.click();
  await expect(page.getByText("Remaining $0.00")).toBeVisible();
  await expect(clipper.getByText("Earned: $5.00")).toBeVisible();
  await expect(clipper.locator("#campaignId")).toHaveCount(0);
  await setHidden(clipper, true);
  await page.getByText("Mark as paid (external)").click();
  await expect(page.getByText("PAID", { exact: true })).toBeVisible();
  await expect(clipper.getByText("APPROVED", { exact: true })).toBeVisible();
  await returnToDashboard(clipper, blocked);
  await expect(clipper.getByText("PAID", { exact: true })).toBeVisible({ timeout: 2000 });
  await expect(clipper.getByText("Earned: $5.00")).toHaveCount(1);
  await page.fill("#title", "Shorts simulation");
  await page.fill("#podcastName", "Test");
  await page.fill("#episodeOrDriveUrl", "https://example.test/test");
  await page.fill("#cpmRate", "2.50");
  await page.fill("#totalBudget", "5");
  await page.getByText("Create draft campaign").click();
  const demo = page.locator("article").filter({ hasText: "Shorts simulation" });
  const code = await demo.locator("strong").first().innerText();
  await demo.getByText("Activate", { exact: true }).click();
  await expect(demo.getByText("Pause", { exact: true })).toBeVisible();
  await clipper.fill("#inviteCode", code);
  await clipper.getByText("Join campaign").click();
  await clipper.selectOption("#campaignId", { index: 1 });
  await clipper.fill("#rawUrl", "https://youtube.com/shorts/CPdemo01000");
  await clipper.getByText("Submit clip", { exact: true }).click();
  await expect(demo.getByText(/1,000 test views/)).toBeVisible({ timeout: 15000 });
  await expect(demo.locator('input[name="verifiedViews"]')).toHaveCount(0);
  await expect(demo.getByText("Remaining $5.00")).toBeVisible();
  await setHidden(page, true);
  const approveDemo = demo.getByText("Approve simulated earnings");
  await approveDemo.evaluate(button => {
    const input = document.createElement("input");
    input.name = "verifiedViews";
    input.value = "1900";
    button.closest("form")!.append(input);
  });
  const demoReviewer = await page.context().newPage();
  await demoReviewer.goto("/creator");
  await expect(demoReviewer.getByText("Approve simulated earnings")).toBeVisible();
  await setHidden(demoReviewer, true);
  await expect(demo.locator('input[name="verifiedViews"]')).toHaveValue("1900");
  await race([page, demoReviewer], "Approve simulated earnings");
  await demoReviewer.close();
  await page.reload();
  await expect(demo.getByText("Remaining $2.50")).toBeVisible();
  await expect(clipper.getByText("Simulated: $2.50")).toBeVisible({ timeout: 15000 });
  await expect(demo.getByText("Mark as paid (external)")).toHaveCount(0);
  await clipper.getByText("Sign out").click();
  await expect(clipper).toHaveURL(/sign-in/);
  expect((await clipper.request.get("/api/dashboard/events")).status()).toBe(401);
  await clipper.close();

  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    expect((await db.query(`SELECT "viewCount" FROM "ViewSnapshot" v JOIN "Submission" s
      ON s.id = v."submissionId" WHERE s."platformVideoId" = 'abcdefghijk' ORDER BY 1`)).rows)
      .toEqual([{ viewCount: 1000 }, { viewCount: 2000 }]);
    expect((await db.query(`SELECT "viewCount" FROM "ViewSnapshot" v JOIN "Submission" s ON s.id = v."submissionId" WHERE s."platformVideoId" = 'CPdemo01000'`)).rows).toEqual([{ viewCount: 1000 }]);
    expect((await db.query(`SELECT 1 FROM "Session" s JOIN "User" u ON u.id = s."userId"
      WHERE u.email IN ('creator@example.test','clipper@example.test')`)).rowCount).toBe(1);
    expect((await db.query('SELECT * FROM "Account" WHERE access_token IS NOT NULL OR id_token IS NOT NULL')).rowCount).toBe(0);
    await expect(db.query('UPDATE "Campaign" SET "remainingBudget" = -1')).rejects.toMatchObject({ code: "23514" });
  } finally {
    await db.end();
  }
});

// Exercise ordinary UI actions in multiple tabs. Hold the first POST in each
// tab until every participant has submitted, then release the batch together.
async function race(tabs: Page[], label: string, distinct = false, buttonIndex = 0) {
  const creatorRoute = (url: URL) => url.pathname === "/creator";
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let waiting = 0;
  const timer = setTimeout(release, 8000);
  try {
    await Promise.all(tabs.map(async (tab, index) => {
      await tab.route(creatorRoute, async route => {
        if (route.request().method() === "POST" && ++waiting === tabs.length) release();
        if (route.request().method() === "POST") await gate;
        await route.continue();
      });
      const result = tab.waitForResponse(r => r.request().method() === "POST");
      await tab.getByRole("button", { name: label, exact: true }).nth(distinct ? index : buttonIndex).click();
      expect((await result).status()).toBeLessThan(400);
    }));
    expect(waiting).toBe(tabs.length);
  } finally {
    clearTimeout(timer);
    await Promise.all(tabs.map(tab => tab.unroute(creatorRoute)));
  }
}

async function measureDashboards(owner: Page, worker: Page) {
  const timings: number[] = [];
  const start = performance.now();
  await Promise.all(Array.from({ length: 12 }, async (_, index) => {
    const creator = index % 2 === 0;
    for (let i = 0; i < 10; i++) {
      const before = performance.now();
      const res = await (creator ? owner : worker).request.get(creator ? "/creator" : "/clipper",
        { maxRedirects: 0, timeout: 10000 });
      try {
        expect(res.status()).toBe(200);
        expect(res.headers()["cache-control"]).toContain("no-store");
        const html = await res.text();
        expect(html.includes(creator ? "CREATOR WORKSPACE" : "CLIPPER WORKSPACE")).toBe(true);
        expect(html.includes("Concurrency QA")).toBe(true);
        expect(html.includes("Launch episode")).toBe(false);
        timings.push(performance.now() - before);
      } finally {
        await res.dispose();
      }
    }
  }));
  timings.sort((a, b) => a - b);
  expect(timings).toHaveLength(120);
  console.log("Local authenticated reads", {
    concurrency: 12, requests: timings.length, rps: Math.round(120000 / (performance.now() - start)),
    p50ms: Math.round(timings[59]), p95ms: Math.round(timings[113]), maxMs: Math.round(timings[119]),
  });
}

test("isolation, competing approvals, stale and simultaneous payouts, dashboard load", async ({ page, browser }) => {
  test.setTimeout(150000);
  const dbURL = new URL(process.env.DATABASE_URL!);
  expect(dbURL.host).toBe("127.0.0.1:55437");
  const db = new Client({ connectionString: dbURL.href });
  await db.connect();
  const worker = await browser.newPage();
  const other = await browser.newPage();
  const approve = "Save snapshot & approve";
  const pay = "Mark as paid (external)";
  async function reviewer() {
    const tab = await page.context().newPage();
    await tab.goto("/creator");
    await expect(tab.getByText("Concurrency QA", { exact: true })).toBeVisible();
    await setHidden(tab, true);
    return tab;
  }
  try {
    for (const path of ["/", "/creator", "/clipper"]) {
      const res = await page.request.get(path);
      expect(new URL(res.url()).pathname).toBe("/sign-in");
      expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
      expect(res.headers()["x-content-type-options"]).toBe("nosniff");
      expect(res.headers()["referrer-policy"]).toBe("same-origin");
    }
    for (const [tab, identity] of [[page, "owner"], [worker, "worker"], [other, "other"]] as const) {
      const role = tab === worker ? "clipper" : "creator";
      await login(tab, identity);
      await tab.locator(`[value="${role.toUpperCase()}"]`).check();
      await tab.getByText("Continue", { exact: true }).click();
      await expect(tab).toHaveURL(new RegExp("/" + role + "$"));
    }
    await page.goto("/clipper");
    await expect(page).toHaveURL(/creator$/);
    await page.fill("#title", "Concurrency QA");
    await page.fill("#podcastName", "Fixture");
    await page.fill("#episodeOrDriveUrl", "https://example.test/source");
    await page.fill("#cpmRate", "2.5");
    await page.fill("#totalBudget", "5");
    await page.getByText("Create draft campaign").click();
    const code = await page.locator("article strong").first().innerText();
    await page.getByText("Activate", { exact: true }).click();
    await expect(page.getByText("Pause", { exact: true })).toBeVisible();
    await other.goto("/creator");
    await expect(other.getByText("Concurrency QA")).toHaveCount(0);
    await expect(other.getByText(code)).toHaveCount(0);
    await worker.goto("/clipper");
    await expect(worker.locator("#campaignId")).toHaveCount(0);
    await worker.fill("#inviteCode", code);
    await worker.getByText("Join campaign").click();
    for (const [index, path] of ["@one/video/45678", "@renamed/video/45678", "@one/video/45679"].entries()) {
      await worker.selectOption("#campaignId", { index: 1 });
      await worker.fill("#rawUrl", "https://www.tiktok.com/" + path);
      await worker.getByText("Submit clip", { exact: true }).click();
      if (index === 1) await expect(worker.getByText(/already been submitted/)).toBeVisible();
      await expect(worker.getByText("PENDING", { exact: true })).toHaveCount(index === 2 ? 2 : 1);
    }
    // A test-only audit counts writes, even when duplicate responses look identical.
    await db.query(`
      CREATE TABLE test_paid (id uuid);
      CREATE FUNCTION audit_test_paid() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN INSERT INTO test_paid VALUES (NEW.id); RETURN NULL; END; $$;
      CREATE TRIGGER count_paid AFTER UPDATE ON "Submission"
        FOR EACH ROW WHEN (NEW.status = 'PAID') EXECUTE FUNCTION audit_test_paid();
    `);
    const reviewers = await Promise.all([reviewer(), reviewer()]);
    for (const [i, tab] of reviewers.entries()) {
      const field = tab.getByLabel("Verified views", { exact: true }).nth(i);
      await field.fill("1200");
    }
    await race(reviewers, approve, true);
    await expect(page.getByText("Remaining $2.00")).toBeVisible();
    await expect(page.getByText("APPROVED", { exact: true })).toHaveCount(1);
    await expect(page.getByText("PENDING", { exact: true })).toHaveCount(1);
    const stale = await reviewer();
    const repeat = await Promise.all([reviewer(), reviewer()]);
    const approvedIndex = await stale.locator('input[name="verifiedViews"]').evaluateAll(
      fields => fields.findIndex(field => (field as HTMLInputElement).value === "1200"),
    );
    expect(approvedIndex).toBeGreaterThanOrEqual(0);
    for (const tab of repeat) {
      await tab.getByLabel("Verified views", { exact: true }).nth(approvedIndex).fill("1600");
    }
    await race(repeat, approve, false, approvedIndex);
    await expect(page.getByText("Remaining $1.00")).toBeVisible();
    await stale.getByText(pay).click();
    await expect(stale.getByText(/review changed/)).toBeVisible();
    expect((await db.query("SELECT * FROM test_paid")).rowCount).toBe(0);
    const payers = await Promise.all(Array.from({ length: 5 }, reviewer));
    await race(payers, pay);
    await expect(worker.getByText("PAID", { exact: true })).toHaveCount(1);
    await expect(worker.getByText("Earned: $4.00")).toBeVisible();
    const ledger = await db.query(`
      SELECT s.status, s."earnedAmount", c."remainingBudget",
        (SELECT count(*)::int FROM "ViewSnapshot" WHERE "submissionId" = s.id) AS snapshots,
        (SELECT count(*)::int FROM test_paid WHERE id = s.id) AS payments
      FROM "Submission" s JOIN "Campaign" c ON s."campaignId" = c.id
      WHERE c.title = 'Concurrency QA' ORDER BY s."earnedAmount" DESC`);
    expect(ledger.rows).toEqual([
      { status: "PAID", earnedAmount: "4.00", remainingBudget: "1.00", snapshots: 2, payments: 1 },
      { status: "PENDING", earnedAmount: "0.00", remainingBudget: "1.00", snapshots: 0, payments: 0 },
    ]);
    // Shared forms must submit only the ID of the button that was clicked.
    for (const id of ["45680", "45681"]) {
      await worker.selectOption("#campaignId", { index: 1 });
      await worker.fill("#rawUrl", "https://www.tiktok.com/@one/video/" + id);
      await worker.getByText("Submit clip", { exact: true }).click();
      await expect(worker.locator(`a[href$="/${id}"]`)).toBeVisible();
    }
    const selected = (tab: Page, id: string) =>
      tab.locator(".submission-card").filter({ has: tab.locator(`a[href$="/${id}"]`) });
    await selected(worker, "45680").getByRole("button", { name: "Remove pending submission" }).click();
    await expect(selected(worker, "45680")).toHaveCount(0);
    await selected(page, "45681").getByRole("button", { name: "Reject" }).click();
    await expect(selected(worker, "45681")).toContainText("REJECTED");
    await expect(worker.getByText("PENDING", { exact: true })).toHaveCount(1);
    await expect(worker.getByText("PAID", { exact: true })).toHaveCount(1);
    for (const [tab, role] of [[page, "CREATOR"], [worker, "CLIPPER"]] as const) {
      const first = await tab.goto("/");
      expect(first?.status()).toBe(200);
      expect(first?.request().redirectedFrom()).toBeNull();
      await expect(tab.getByText(role + " WORKSPACE")).toBeVisible();
      await expect(tab.getByText("PAID", { exact: true })).toHaveCount(1);
      await expect(tab.getByText(code, { exact: true })).toHaveCount(role === "CREATOR" ? 1 : 0);
    }
    const observers = await Promise.all(Array.from({ length: 12 }, async (_, i) => {
      const role = i % 2 ? "creator" : "clipper";
      // Independent browser connection pools prevent the per-origin HTTP/1
      // connection limit from queuing the load requests behind open streams.
      const observer = await browser.newPage({
        storageState: await (i % 2 ? page : worker).context().storageState(),
      });
      const stream = observer.waitForResponse(r => r.url().endsWith("/api/dashboard/events"));
      await observer.goto("/" + role);
      expect((await stream).status()).toBe(200);
      return observer;
    }));
    try {
      await measureDashboards(page, worker);
      await page.getByText("Pause", { exact: true }).click();
      await Promise.all(observers.map((observer, i) => i % 2
        ? expect(observer.getByText("PAUSED", { exact: true })).toBeVisible({ timeout: 8000 })
        : expect(observer.getByText(/There are no active campaigns/)).toBeVisible({ timeout: 8000 })));
      await page.getByText("Resume", { exact: true }).click();
      await expect(worker.locator("#campaignId")).toHaveCount(1);
      await page.getByText("Complete", { exact: true }).click();
      await expect(page.getByText("COMPLETED", { exact: true })).toBeVisible();
      await expect(worker.locator("#campaignId")).toHaveCount(0);
    } finally {
      await Promise.all(observers.map(tab => tab.close()));
    }
  } finally {
    await db.end();
    await worker.close();
    await other.close();
  }
});
