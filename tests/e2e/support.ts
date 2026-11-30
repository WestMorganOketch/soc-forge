import { expect, type Page, type Response } from "@playwright/test";

export type TestRole = "learner" | "facilitator" | "admin";
export type Credentials = { email: string; password: string };

export const credentials: Record<TestRole, Credentials> = {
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

export function requireCredentials(role: TestRole): Credentials {
  const account = credentials[role];
  if (!account.email || !account.password) {
    throw new Error(`Set E2E_${role.toUpperCase()}_EMAIL and E2E_${role.toUpperCase()}_PASSWORD for E2E.`);
  }
  return account;
}

export async function signIn(page: Page, role: TestRole) {
  const account = requireCredentials(role);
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
}
