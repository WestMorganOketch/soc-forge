import { expect, test, type Page } from "@playwright/test";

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

async function signIn(page: Page, account: Credentials) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password").fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("LEARNER DASHBOARD")).toBeVisible();
}

test("signed-out users are redirected from learner and staff routes", async ({ page }) => {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    test.skip(true, "Set local Supabase URL and anon key to test protected-route redirects.");
    return;
  }
  for (const route of ["/dashboard", "/facilitator", "/admin", "/paths/soc-foundations"]) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/login/);
  }
});

test("login controls have accessible names", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

for (const role of ["learner", "facilitator", "admin"] as const) {
  test(`${role} can access its intended portal and is denied the other staff portal`, async ({ page }) => {
    const account = credentials[role];
    if (!account.email || !account.password) {
      test.skip(true, `Set E2E_${role.toUpperCase()}_EMAIL and PASSWORD to run this journey.`);
      return;
    }
    await signIn(page, account);

    if (role === "learner") {
      await page.goto("/paths/soc-foundations");
      await expect(page.getByRole("heading", { name: "SOC Foundations" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "How a SOC works" })).toBeVisible();
      await page.goto("/facilitator");
      await expect(page).toHaveURL(/\/dashboard\?error=forbidden/);
      await page.goto("/admin");
      await expect(page).toHaveURL(/\/dashboard\?error=forbidden/);
      return;
    }

    if (role === "facilitator") {
      await page.goto("/facilitator");
      await expect(page.getByText("FACILITATOR PORTAL")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Your courses" })).toBeVisible();
      await page.goto("/admin");
      await expect(page).toHaveURL(/\/dashboard\?error=forbidden/);
      return;
    }

    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Facilitator governance" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Platform analytics" })).toBeVisible();
    await page.goto("/facilitator");
    await expect(page).toHaveURL(/\/dashboard\?error=forbidden/);
  });
}
