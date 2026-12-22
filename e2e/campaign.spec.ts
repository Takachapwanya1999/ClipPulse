import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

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

test("unverified Google email cannot sign in", async ({ page }) => {
  await login(page, "unverified");
  await expect(page).toHaveURL(/error=AccessDenied/);
  expect(await (await page.request.get("/api/auth/session")).json()).toBeNull();
});

test("private campaign from onboarding through recorded payment", async ({ page, browser }) => {
  const clipper = await browser.newPage();
  for (const [user, role] of [[page, "creator"], [clipper, "clipper"]] as const) {
    await login(user, role);
    await expect(user).toHaveURL(/onboarding/);
    await user.locator(`[value="${role.toUpperCase()}"]`).check();
    await user.getByText("Continue", { exact: true }).click();
    await expect(user).toHaveURL(new RegExp("/" + role + "$"));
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
  await clipper.reload();
  await expect(clipper.locator("#campaignId")).toHaveCount(0);
  await clipper.fill("#inviteCode", invite);
  await clipper.getByText("Join campaign").click();
  await clipper.locator("summary").click();
  await expect(clipper.getByText("Use subtitles")).toBeVisible();
  for (const suffix of ["", "?feature=share"]) {
    await clipper.selectOption("#campaignId", { index: 1 });
    await clipper.fill("#rawUrl", "https://youtube.com/shorts/abcdefghijk" + suffix);
    await clipper.getByText("Submit clip", { exact: true }).click();
    await expect(clipper.getByText(suffix ? /already been submitted/ : "PENDING", { exact: true })).toBeVisible();
  }
  await page.reload();
  const approve = page.getByText("Save snapshot & approve");
  await page.getByLabel("Verified views", { exact: true }).fill("2002");
  await approve.click();
  await expect(page.getByText(/would exceed/)).toBeVisible();
  await page.goto("/creator");
  await page.getByLabel("Verified views", { exact: true }).fill("1000");
  await approve.click();
  await expect(page.getByText("Remaining $2.50")).toBeVisible();
  await page.getByLabel("Verified views", { exact: true }).fill("2000");
  await approve.click();
  await expect(page.getByText("Remaining $0.00")).toBeVisible();
  await page.getByText("Mark as paid (external)").click();
  await expect(page.getByText("PAID", { exact: true })).toBeVisible();
  await clipper.reload();
  await expect(clipper.getByText("Earned: $5.00")).toBeVisible();
  await expect(clipper.getByText("PAID", { exact: true })).toBeVisible();
  await clipper.getByText("Sign out").click();
  await expect(clipper).toHaveURL(/sign-in/);
  await clipper.close();

  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    expect((await db.query('SELECT "viewCount" FROM "ViewSnapshot" ORDER BY 1')).rows)
      .toEqual([{ viewCount: 1000 }, { viewCount: 2000 }]);
    expect((await db.query('SELECT * FROM "Session"')).rowCount).toBe(1);
    expect((await db.query('SELECT * FROM "Account" WHERE access_token IS NOT NULL OR id_token IS NOT NULL')).rowCount).toBe(0);
    await expect(db.query('UPDATE "Campaign" SET "remainingBudget" = -1')).rejects.toMatchObject({ code: "23514" });
  } finally {
    await db.end();
  }
});
