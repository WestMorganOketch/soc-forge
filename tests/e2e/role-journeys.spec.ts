import { expect, test, type Page, type Response } from "@playwright/test";

type TestRole = "learner" | "facilitator" | "admin";
type Credentials = { email: string; password: string };

const credentials: Record<TestRole, Credentials> = {
  learner: {
    email: process.env.E2E_LEARNER_EMAIL ?? "",
    password: process.env.E2E_LEARNER_PASSWORD ?? "",
  },
  facilitator: {
    email: process.env.E2E_FACILITATOR_EMAIL ?? "",
    password: process.env.E2E_FACILITATOR_PASSWORD ?? "",
  },
  admin: {
    email: process.env.E2E_ADMIN_EMAIL ?? "",
    password: process.env.E2E_ADMIN_PASSWORD ?? "",
  },
};

async function signIn(page: Page, account: Credentials, waitForDashboard = true) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(account.email);
  const passwordInput = page.getByLabel("Password");
  await passwordInput.fill(account.password);
  const loginResponsePromise = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith("/auth/v1/token"),
    { timeout: 45_000 },
  );
  await page.getByRole("button", { name: "Sign in" }).click();
  let loginResponse: Response;
  try {
    loginResponse = await loginResponsePromise;
  } catch (error) {
    if (!page.isClosed() && new URL(page.url()).pathname === "/login") await passwordInput.fill("");
    throw error;
  }
  if (loginResponse.status() !== 200 && new URL(page.url()).pathname === "/login") {
    await passwordInput.fill("");
  }
  expect(loginResponse.status()).toBe(200);
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
  if (waitForDashboard) {
    await expect(page.getByRole("heading", { name: /welcome back/i })).toBeVisible({ timeout: 30_000 });
  }
}

test("signed-out users are redirected from learner and staff routes", async ({ request, baseURL }) => {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    test.skip(true, "Set local Supabase URL and anon key to test protected-route redirects.");
    return;
  }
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
  const account = credentials.learner;
  if (!account.email || !account.password) {
    test.skip(true, "Set E2E_LEARNER_EMAIL and E2E_LEARNER_PASSWORD to run this journey.");
    return;
  }
  await signIn(page, account, false);
  const response = await page.goto(
    "/paths/soc-analyst-intermediate/modules/network-investigations/lessons/flow-analysis-and-scope",
    { waitUntil: "domcontentloaded" },
  );
  expect(response?.status()).toBe(200);
  await expect(page.getByText("WEEK LOCKED", { exact: true })).toBeVisible();
  await expect(page.getByText(/complete all lessons and labs in the previous week/i)).toBeVisible();
  await expect(page.getByRole("link", { name: "Review your path" })).toBeVisible();
});

for (const role of ["learner", "facilitator", "admin"] as const) {
  test(`${role} can access its intended portal and is denied the other staff portal`, async ({ page }) => {
    test.setTimeout(60_000);
    const account = credentials[role];
    if (!account.email || !account.password) {
      test.skip(true, `Set E2E_${role.toUpperCase()}_EMAIL and PASSWORD to run this journey.`);
      return;
    }
    await signIn(page, account);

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
