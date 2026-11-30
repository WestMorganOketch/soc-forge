import { expect, test } from "@playwright/test";
import { requireCredentials, signIn, type TestRole } from "./support";

test("signed-out users are redirected from learner and staff routes", async ({ request, baseURL }) => {
  expect(process.env.NEXT_PUBLIC_SUPABASE_URL, "Set NEXT_PUBLIC_SUPABASE_URL for E2E.").toBeTruthy();
  expect(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Set NEXT_PUBLIC_SUPABASE_ANON_KEY for E2E.").toBeTruthy();
  for (const route of ["/dashboard", "/facilitator", "/admin", "/paths/soc-foundations"]) {
    const response = await request.get(`${baseURL}${route}`, { maxRedirects: 0 });
    expect(
      response.status(),
      `${route} should redirect with HTTP 307; received ${response.status()} with location ${response.headers().location ?? "none"}`,
    ).toBe(307);
    expect(response.headers().location).toMatch(/^\/login(?:\?|$)/);
  }
});

test("login controls have accessible names", async ({ page }) => {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("direct navigation to a locked lesson explains how to unlock it", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "learner");
  const response = await page.goto(
    "/paths/soc-analyst-intermediate/modules/network-investigations/lessons/flow-analysis-and-scope",
    { waitUntil: "domcontentloaded" },
  );
  expect(response?.status()).toBe(200);
  await expect(page.getByText("WEEK LOCKED", { exact: true })).toBeVisible();
  await expect(page.getByText(/complete all lessons and labs in the previous week/i)).toBeVisible();
  await expect(page.getByRole("link", { name: "Review your path" })).toBeVisible();
});

for (const role of ["learner", "facilitator", "admin"] as const satisfies readonly TestRole[]) {
  test(`${role} can access its intended portal and is denied the other staff portal`, async ({ page }) => {
    test.setTimeout(60_000);
    requireCredentials(role);
    await signIn(page, role);

    if (role === "learner") {
      await expect(page.locator(".portal-shell--learner")).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Learner portal navigation" })).toBeVisible();
      const pathResponse = await page.goto("/paths/soc-foundations", { waitUntil: "domcontentloaded" });
      expect(pathResponse?.status()).toBe(200);
      await expect(page.getByRole("heading", { name: "SOC Foundations" })).toBeVisible();
      await expect(page.getByText("WEEK 01", { exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { name: "How a SOC works", exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { name: "How a SOC works - Core", exact: true })).toBeVisible();
      const firstLesson = page.locator(
        'a[href="/paths/soc-foundations/modules/soc-operations-core/lessons/your-first-day-in-the-soc"]',
      );
      await expect(firstLesson).toHaveAccessibleName("Your first day in the SOC");
      await expect(firstLesson).toBeVisible();
      await page.goto("/facilitator");
      await expect(page).toHaveURL(/\/dashboard\?error=forbidden/);
      await page.goto("/admin");
      await expect(page).toHaveURL(/\/dashboard\?error=forbidden/);
      return;
    }

    if (role === "facilitator") {
      await page.goto("/facilitator");
      await expect(page.locator(".portal-shell--facilitator")).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Facilitator portal navigation" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Your courses" })).toBeVisible();
      await page.goto("/admin");
      await expect(page).toHaveURL(/\/dashboard\?error=forbidden/);
      return;
    }

    await page.goto("/admin");
    await expect(page.locator(".portal-shell--admin")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Administration navigation" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Control room" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Platform analytics" })).toBeVisible();
    await page.goto("/facilitator");
    await expect(page).toHaveURL(/\/dashboard\?error=forbidden/);
  });
}
