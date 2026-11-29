import { expect, test } from "@playwright/test";

test("home page explains the learning paths and safe-use boundary", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });

  await expect(page.getByRole("heading", { name: /learn to investigate/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "SOC Foundations" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "SOC Analyst Intermediate" })).toBeVisible();
  await expect(page.getByText(/lab evidence is synthetic/i)).toBeVisible();
});
