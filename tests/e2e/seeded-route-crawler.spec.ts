import { expect, test, type Browser, type Page } from "@playwright/test";
import { coursePaths } from "../../scripts/course-content";
import { requireCredentials, signIn, type TestRole } from "./support";

type LinkInfo = {
  href: string;
  name: string;
  hash: string;
  download: boolean;
  hashTargetExists: boolean;
};

type ButtonInfo = {
  name: string;
  outerHTML: string;
  disabled: boolean;
  disabledReason: string;
  inForm: boolean;
  type: string;
};

const roles: TestRole[] = ["learner", "facilitator", "admin"];
const uuidLike = /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi;

function slugify(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function seededContentRoutes() {
  const routes = new Set<string>([
    "/paths/soc-foundations/modules/soc-operations/lessons/first-day-in-the-soc",
    "/paths/soc-foundations/modules/soc-operations/labs/after-hours-auth-review",
  ]);
  for (const path of coursePaths) {
    routes.add(`/paths/${path.slug}`);
    for (const courseModule of path.modules) {
      const moduleSlug = `${courseModule.slug}-core`;
      for (const lesson of courseModule.lessons) {
        routes.add(`/paths/${path.slug}/modules/${moduleSlug}/lessons/${slugify(lesson.title)}`);
      }
      for (const lab of courseModule.labs) {
        routes.add(`/paths/${path.slug}/modules/${moduleSlug}/labs/${lab.slug}`);
      }
    }
  }
  return [...routes];
}

const contentRoutes = seededContentRoutes();
const roleEntryRoutes: Record<TestRole, string[]> = {
  learner: ["/", "/dashboard", "/leaderboard", "/profile", ...contentRoutes],
  facilitator: ["/", "/dashboard", "/facilitator", "/leaderboard", "/profile", ...contentRoutes],
  admin: ["/", "/dashboard", "/admin", "/admin/content", "/leaderboard", "/profile", ...contentRoutes],
};

function safePath(value: string, baseURL: string) {
  const url = new URL(value, baseURL);
  return url.pathname
    .replace(uuidLike, "[id]")
    .replace(/\/verify\/[^/]+/i, "/verify/[token]")
    .replace(/\/certificates\/[^/]+/i, "/certificates/[token]");
}

function routeFromHref(href: string, baseURL: string) {
  const url = new URL(href, baseURL);
  if (url.origin !== new URL(baseURL).origin || url.pathname.startsWith("/_next/")) return null;
  url.hash = "";
  url.searchParams.delete("_rsc");
  return `${url.pathname}${url.search}`;
}

async function inspectLinks(page: Page): Promise<LinkInfo[]> {
  const pagePath = new URL(page.url()).pathname;
  return page.locator("a[href]").evaluateAll((anchors, currentPath) => anchors.map((anchor) => {
    const link = anchor as HTMLAnchorElement;
    const imageAlt = [...link.querySelectorAll("img[alt]")].map((image) => image.getAttribute("alt") ?? "").join(" ");
    const name = link.getAttribute("aria-label")
      ?? link.innerText.trim()
      ?? imageAlt
      ?? link.getAttribute("title")
      ?? "";
    const hash = new URL(link.href).hash;
    const linkPath = new URL(link.href).pathname;
    return {
      href: link.href,
      name: name.trim(),
      hash,
      download: link.hasAttribute("download"),
      hashTargetExists: !hash || linkPath !== currentPath || Boolean(document.getElementById(decodeURIComponent(hash.slice(1)))),
    };
  }), pagePath);
}

async function inspectButtons(page: Page): Promise<ButtonInfo[]> {
  return page.locator("button").evaluateAll((buttons) => buttons.map((button) => {
    const element = button as HTMLButtonElement;
    const name = element.getAttribute("aria-label")
      || element.innerText.trim()
      || element.textContent?.trim()
      || element.title
      || "";
    const describedText = (element.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.innerText ?? "")
      .join(" ");
    const statusText = element.closest("section, article, form, div")
      ?.querySelector('[role="status"],[role="alert"],[aria-live]')
      ?.textContent ?? "";
    const completionText = element.closest("section, article, form, div")
      ?.querySelector('[aria-label="Completion requirements"]')
      ?.textContent ?? "";
    const parentText = element.parentElement?.innerText.replace(element.innerText, "").trim() ?? "";
    return {
      name: name.trim(),
      outerHTML: element.outerHTML.slice(0, 500),
      disabled: element.disabled,
      disabledReason: [describedText, statusText, completionText, parentText].join(" ").trim(),
      inForm: Boolean(element.closest("form")),
      type: element.closest("form") ? element.type : "button",
    };
  }));
}

async function assertNoErrorPage(page: Page, route: string, baseURL: string) {
  const body = await page.locator("body").innerText();
  expect(
    /Application error: a server-side exception has occurred|Internal Server Error|This page could not be found/i.test(body),
    `Next.js error page at ${safePath(route, baseURL)}`,
  ).toBe(false);
  await expect(page.locator("h1").first(), `Page did not render a heading at ${safePath(route, baseURL)}`)
    .toBeVisible({ timeout: 45_000 });
}

async function crawlRole(browser: Browser, baseURL: string, role: TestRole) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push("console error");
  });
  page.on("pageerror", (error) => pageErrors.push(error.name || "page error"));
  page.on("response", (response) => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${safePath(response.url(), baseURL)}`);
  });

  let visitedCount = 0;
  try {
    await signIn(page, role);
    const queued = [...roleEntryRoutes[role]];
    const queuedSet = new Set(queued);
    const visited = new Set<string>();

    while (queued.length) {
      const route = queued.shift()!;
      if (visited.has(route)) continue;
      visited.add(route);
      visitedCount = visited.size;

      const routeUrl = new URL(route, baseURL);
      if (/\/(?:api\/.*\/download|.*\/export|certificates\/[^/]+)$/i.test(routeUrl.pathname)) {
        const response = await context.request.get(routeUrl.href);
        expect(response.status(), `Resource failed at ${safePath(route, baseURL)}`).toBeLessThan(400);
        expect(response.status(), `Server error at ${safePath(route, baseURL)}`).toBeLessThan(500);
        continue;
      }

      const consoleCount = consoleErrors.length;
      const pageErrorCount = pageErrors.length;
      const serverErrorCount = serverErrors.length;
      const response = await page.goto(routeUrl.href, { waitUntil: "domcontentloaded", timeout: 60_000 });
      expect(response, `No response for ${safePath(route, baseURL)}`).not.toBeNull();
      expect(response!.status(), `HTTP ${response!.status()} at ${safePath(route, baseURL)}`).toBeLessThan(400);
      expect(response!.status(), `HTTP ${response!.status()} at ${safePath(route, baseURL)}`).toBeLessThan(500);
      await assertNoErrorPage(page, route, baseURL);

      const links = await inspectLinks(page);
      for (const link of links) {
        expect(link.name, `Unnamed link at ${safePath(route, baseURL)}`).not.toBe("");
        expect(
          link.hashTargetExists,
          `Broken in-page link ${link.href} (${link.name}) at ${safePath(route, baseURL)}`,
        ).toBe(true);
        const linkedRoute = routeFromHref(link.href, baseURL);
        if (!linkedRoute || link.download || queuedSet.has(linkedRoute)) continue;
        queuedSet.add(linkedRoute);
        queued.push(linkedRoute);
      }

      const buttons = await inspectButtons(page);
      for (const button of buttons) {
        expect(button.name, `Unnamed button ${button.outerHTML} at ${safePath(route, baseURL)}`).not.toBe("");
        if (button.disabled) {
          expect(
            button.disabledReason || /solved|loading|submitting|unlocking|saving|grading|completing/i.test(button.name),
            `Disabled button has no visible explanation at ${safePath(route, baseURL)}`,
          ).toBeTruthy();
        }
        if (button.type === "submit") {
          expect(button.inForm, `Submit button is not attached to a form at ${safePath(route, baseURL)}`).toBe(true);
        }
      }

      expect(consoleErrors.length, `Browser console error at ${safePath(route, baseURL)}`).toBe(consoleCount);
      expect(pageErrors.length, `Client exception at ${safePath(route, baseURL)}`).toBe(pageErrorCount);
      expect(serverErrors.length, `HTTP 5xx response at ${safePath(route, baseURL)}`).toBe(serverErrorCount);

      if (route.startsWith("/paths/") && !route.includes("/modules/")) {
        const pathSeed = coursePaths.find((item) => route === `/paths/${item.slug}`);
        if (pathSeed) {
          for (const [index, module] of pathSeed.modules.entries()) {
            const week = String(module.weekNumber ?? index + 1).padStart(2, "0");
            await expect(page.getByText(`WEEK ${week}`, { exact: true })).toBeVisible();
            await expect(page.getByRole("heading", { name: module.title, exact: true })).toBeVisible();
            await expect(page.getByRole("heading", { name: `${module.title} - Core`, exact: true })).toBeVisible();
          }
        }
      }
    }
  } finally {
    await context.close();
  }

  expect(consoleErrors, `${role} encountered browser console errors`).toEqual([]);
  expect(pageErrors, `${role} encountered client exceptions`).toEqual([]);
  expect(serverErrors, `${role} encountered HTTP 5xx responses`).toEqual([]);
  expect(visitedCount, `${role} crawler should cover all seeded routes`).toBeGreaterThan(contentRoutes.length);
}

test("authenticated route crawler checks seeded content and portals for every role", async ({ browser, baseURL }) => {
  test.setTimeout(1_200_000);
  expect(baseURL, "Playwright baseURL must be configured.").toBeTruthy();
  for (const role of roles) requireCredentials(role);

  for (const role of roles) {
    await test.step(`crawl seeded routes as ${role}`, async () => {
      await crawlRole(browser, baseURL!, role);
    });
  }
});
