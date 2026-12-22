import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { getTestEnvironment } from "../support/environment.mjs";
import { E2E_PASSWORD } from "../support/e2e-users.mjs";

async function login(page, email) {
  await page.goto("/en/login?callbackUrl=/en/studio-v2");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === "/en/studio-v2");
  await expect.poll(async () => (await (await page.request.get("/api/auth/session")).json()).user?.email).toBe(email);
}

test("workspace controls fit six viewport widths in both languages", async ({ page }, info) => {
  test.setTimeout(150000);
  const widths = info.project.name === "desktop" ? [768, 810, 1280, 1440] : [360, 390];
  for (const theme of ["dark"]) for (const locale of ["en", "zh"]) for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/${locale}/studio-v2`);
    await expect(page.getByRole("textbox", { name: locale === "en" ? "Creative prompt" : "创作描述", exact: true })).toBeEnabled();
    await page.evaluate(value => { localStorage.setItem("theme", value); }, theme);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator(".ms-composer-hint")).toBeVisible();
    await expect(page.getByRole("button", { name: locale === "en" ? "Show canvas" : "展开画布", exact: true })).toBeVisible();
    await expect(page.getByRole("textbox", { name: locale === "en" ? "Creative prompt" : "创作描述", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({ path: info.outputPath(`${theme}-${locale}-${width}.png`) });
  }
});

test("privileged updates revoke the affected browser session and persist an audit", async ({ page, browser }, info) => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: getTestEnvironment().databaseUrl }) });
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:3100" });
  try {
    const email = `revoke-${info.project.name}@modelshot.test`;
    const user = await db.user.create({ data: { email, passwordHash: await bcrypt.hash(E2E_PASSWORD, 10), emailVerified: new Date() } });
    await login(page, email);
    const adminPage = await context.newPage();
    await login(adminPage, "m0-admin@modelshot.test");
    const key = crypto.randomUUID(), data = { id: user.id, status: "banned", reason: "Browser session revocation test" };
    const response = await adminPage.request.patch("/api/admin/users", { headers: { "Idempotency-Key": key }, data });
    expect(response.ok(), await response.text()).toBeTruthy();
    expect((await adminPage.request.patch("/api/admin/users", { headers: { "Idempotency-Key": key }, data })).ok()).toBeTruthy();
    expect((await page.request.get("/api/account")).status()).toBe(401);
    expect(await (await page.request.get("/api/auth/session")).json()).toBeNull();
    expect(await db.adminAuditLog.count({ where: { targetUserId: user.id } })).toBe(1);
  } finally { await context.close(); await db.$disconnect(); }
});
