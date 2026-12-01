import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import { authenticateFromLogin } from "./helpers/auth";
import { classifyReadOnlyApiRequest } from "../../scripts/e2e/read-only-api-guard.mjs";

const surfaces = {
  actions: { href: "/actions/", root: "actions-page-root", apiPath: "/api/gerit/v1/actions/paged", createHref: "/actions/new/", createRoot: "actions-create-page-root" },
  roles: { href: "/roles/", root: "roles-page-root", apiPath: "/api/gerit/v1/roles/paged", createHref: "/roles/new/", createRoot: "roles-create-page-root" },
  resources: { href: "/resources/", root: "resources-page-root", apiPath: "/api/gerit/v1/resources/paged", createHref: "/resources/new/", createRoot: "resources-create-page-root" },
  "equipment-types": { href: "/equipment-types/", root: "equipment-types-page-root", apiPath: "/api/gerit/v1/equipment-types/paged", createHref: "/equipment-types/new/", createRoot: "equipment-types-create-page-root" },
  teams: { href: "/teams/", root: "teams-page-root", apiPath: "/api/gerit/v1/teams/paged", createHref: "/teams/new/", createRoot: "teams-create-page-root" },
  "user-preferences": { href: "/preferences/", root: "user-preferences-page-root", apiPath: "/api/gerit/v1/user-preferences/user/", createHref: null, createRoot: null },
  users: { href: "/users/", root: "users-page-root", apiPath: "/api/gerit/v1/users/paged", createHref: "/users/new/", createRoot: "users-create-page-root" },
} as const;

type VisualCapability = keyof typeof surfaces;
type SafeRequest = { method: string; path: string; status?: number };
type BlockedRequest = { method: string; path: string };

const capability = process.env.E2E_READ_ONLY_VISUAL_CAPABILITY as VisualCapability | undefined;
if (!capability || !Object.hasOwn(surfaces, capability)) {
  throw new Error("The read-only visual runner must provide one explicitly supported capability.");
}
const surface = surfaces[capability];

function safePath(pathname: string) {
  return pathname.split("/").map((part) => /^\d+$/.test(part) ? "{id}" : part).join("/");
}

async function installReadOnlyApiGuard(page: Page, blockedRequests: BlockedRequest[]) {
  const allowedOrigin = new URL(process.env.E2E_BASE_URL || "http://127.0.0.1:3100").origin;
  await page.context().route("**/*", async (route: Route) => {
    const url = new URL(route.request().url());
    const decision = classifyReadOnlyApiRequest({
      pathname: url.pathname,
      method: route.request().method(),
      origin: url.origin,
      allowedOrigin,
    });
    if (decision === "allow-authentication" || decision === "allow-business-read" || decision === "outside-api") {
      await route.continue();
      return;
    }
    blockedRequests.push({ method: route.request().method().toUpperCase(), path: safePath(url.pathname) });
    await route.abort("blockedbyclient");
  });
}

function observeBusinessReads(page: Page, reads: SafeRequest[]) {
  const pending = new WeakMap<object, SafeRequest>();
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith("/api/gerit/v1/") || !["GET", "HEAD"].includes(request.method().toUpperCase())) return;
    pending.set(request, { method: request.method().toUpperCase(), path: safePath(url.pathname) });
  });
  page.on("response", (response) => {
    const read = pending.get(response.request());
    if (read) reads.push({ ...read, status: response.status() });
  });
}

async function waitForListRead(page: Page) {
  return page.waitForResponse((response) => {
    const url = new URL(response.url());
    return response.request().method().toUpperCase() === "GET" &&
      url.pathname.startsWith(surface.apiPath) &&
      response.status() === 200;
  }, { timeout: 30_000 });
}
async function installVisualPointer(page: Page) {
  await page.addInitScript(() => {
    const install = () => {
      if (document.getElementById("gerit-e2e-pointer")) return;
      const pointer = document.createElement("div");
      pointer.id = "gerit-e2e-pointer";
      pointer.style.cssText = "position:fixed;z-index:2147483647;width:18px;height:18px;border:2px solid #ff3b30;border-radius:50%;pointer-events:none;transform:translate(-50%,-50%);background:#ff3b3040";
      document.body.appendChild(pointer);
      document.addEventListener("pointermove", (event) => {
        pointer.style.left = event.clientX + "px";
        pointer.style.top = event.clientY + "px";
      }, true);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install, { once: true });
    else install();
  });
}

async function navigateThroughSidebar(page: Page, reads: SafeRequest[]) {
  const sidebar = page.getByTestId("desktop-sidebar");
  await expect(sidebar).toBeVisible();
  const bareHref = surface.href.replace(/\/$/, "");
  const link = sidebar.locator('a[href="' + surface.href + '"], a[href="' + bareHref + '"]').first();

  for (let index = 0; index < await sidebar.getByRole("button").count() && !(await link.isVisible()); index += 1) {
    const section = sidebar.getByRole("button").nth(index);
    if (await section.getAttribute("aria-expanded") === "false") await section.click();
  }

  await expect(link).toBeVisible();
  const root = page.getByTestId(surface.root);
  if (capability === "user-preferences") {
    await link.click();
    await expect(root).toBeVisible();
    await expect.poll(() => reads.some((read) => read.path.startsWith(safePath(surface.apiPath)) && read.status === 200), { timeout: 30_000 }).toBe(true);
    return root;
  }

  const pageResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return response.request().method() === "GET" &&
      !(response.status() >= 300 && response.status() < 400) &&
      url.pathname.startsWith(surface.apiPath);
  }, { timeout: 30_000 });
  await link.click();
  await expect(root).toBeVisible();
  const response = await pageResponse;
  expect(response.status(), capability + " surface must load from the QA API").toBe(200);
  return root;
}

async function ensureTheme(page: Page, target: "light" | "dark", blockedRequests: BlockedRequest[]) {
  const isDark = await page.locator("html").evaluate((element) => element.classList.contains("dark"));
  const desiredIsDark = target === "dark";
  if (isDark !== desiredIsDark) {
    const before = blockedRequests.filter((request) => request.path.includes("/user-preferences/")).length;
    const themeToggle = page.getByTestId("theme-toggle");
    await expect(themeToggle).toBeVisible();
    await expect(themeToggle).toBeEnabled();
    await themeToggle.click();
    await expect.poll(async () => page.locator("html").evaluate((element) => element.classList.contains("dark"))).toBe(desiredIsDark);
    await expect.poll(() => blockedRequests.filter((request) => request.path.includes("/user-preferences/")).length).toBeGreaterThan(before);
  }
  const applied = await page.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light");
  expect(applied).toBe(target);
}

async function capture(page: Page, directory: string, name: string, capturedScreenshots: string[]) {
  const fileName = name + ".png";
  await page.screenshot({
    path: resolve(directory, fileName),
    fullPage: false,
    animations: "disabled",
    maskColor: "#e9eef4",
    mask: [
      page.getByTestId("user-profile-menu-root"),
      page.locator("table tbody td"),
      page.locator("table tbody th"),
      page.locator("main input:not([type=hidden])"),
      page.locator("main textarea"),
      page.locator("main [role=combobox]"),
    ],
    style: [
      "table tbody td, table tbody th { color: transparent !important; text-shadow: none !important; }",
      "[data-testid='user-profile-menu-root'] { visibility: hidden !important; }",
      "main input:not([type=hidden]), main textarea { color: transparent !important; text-shadow: none !important; }",
    ].join("\n"),
  });
  capturedScreenshots.push(fileName);
}

test("synthetic business and preference writes are blocked before network", async ({ page }) => {
  const blockedRequests: BlockedRequest[] = [];
  const responses: string[] = [];
  await installReadOnlyApiGuard(page, blockedRequests);
  page.on("response", (response) => {
    const path = new URL(response.url()).pathname;
    if (path.includes("/actions/") || path.includes("/user-preferences/")) responses.push(path);
  });
  await page.goto("/login/", { waitUntil: "domcontentloaded" });
  const result = await page.evaluate(async () => {
    const attempts = [
      { url: "/api/gerit/v1/actions/", method: "POST" },
      { url: "/api/gerit/v1/user-preferences/user/987654321", method: "PUT" },
    ];
    const outcomes: string[] = [];
    for (const attempt of attempts) {
      try {
        await fetch(attempt.url, {
          method: attempt.method,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ synthetic: true }),
        });
        outcomes.push("resolved");
      } catch {
        outcomes.push("blocked");
      }
    }
    return outcomes;
  });
  expect(result).toEqual(["blocked", "blocked"]);
  expect(blockedRequests).toEqual([
    { method: "POST", path: "/api/gerit/v1/actions/" },
    { method: "PUT", path: "/api/gerit/v1/user-preferences/user/{id}" },
  ]);
  expect(responses).toEqual([]);
});

test("real QA visual surface in Light and Dark at Desktop and Mobile viewports", async ({ page }) => {
  test.setTimeout(300_000);
  const blockedRequests: BlockedRequest[] = [];
  const reads: SafeRequest[] = [];
  const directory = resolve("test-results/design-system-read-only-visual", capability);
  await mkdir(directory, { recursive: true });
  const capturedScreenshots: string[] = [];

  await installReadOnlyApiGuard(page, blockedRequests);
  await installVisualPointer(page);
  observeBusinessReads(page, reads);

  const loginResponsePromise = page.waitForResponse((response) =>
    response.request().method() === "POST" &&
    new URL(response.url()).pathname.replace(/\/$/, "") === "/api/auth/login" &&
    !(response.status() >= 300 && response.status() < 400),
  );
  await authenticateFromLogin(page);
  expect((await loginResponsePromise).status()).toBe(200);

  const preferencesReady = page.getByTestId("workspace-header-controls");
  await expect(preferencesReady).toHaveAttribute("data-preferences-hydrated", "true");
  await expect(page.getByTestId("theme-toggle")).toBeEnabled();

  const root = await navigateThroughSidebar(page, reads);
  const combinations: Array<{ surface: "list" | "create" | "preferences"; theme: "light" | "dark"; viewport: "desktop" | "mobile"; width: number; height: number; overflow: boolean }> = [];
  if (capability !== "user-preferences") {
    await ensureTheme(page, "light", blockedRequests);
    await page.setViewportSize({ width: 1440, height: 900 });
    const search = root.locator("input:not([type=hidden])").first();
    if (await search.count() && await search.isVisible()) {
      const originalSearch = await search.inputValue();
      const filtered = waitForListRead(page);
      await search.fill("GERIT-VISUAL-NO-MATCH-" + Date.now().toString(36));
      await filtered;
      await capture(page, directory, "list-light-desktop-search-empty", capturedScreenshots);
      const restored = waitForListRead(page);
      await search.fill(originalSearch);
      await restored;
    }
    const statusFilter = root.getByRole("combobox").first();
    if (await statusFilter.count()) {
      const originalLabel = (await statusFilter.innerText()).trim();
      await statusFilter.click();
      const options = page.getByRole("option");
      const labels = (await options.allInnerTexts()).map((label) => label.trim());
      const targetIndex = labels.findIndex((label) => label.length > 0 && label !== originalLabel);
      if (targetIndex >= 0) {
        const changed = waitForListRead(page);
        await options.nth(targetIndex).click();
        await changed;
        await capture(page, directory, "list-light-desktop-filter-selected", capturedScreenshots);
        const restore = waitForListRead(page);
        await statusFilter.click();
        const restoredOptions = page.getByRole("option");
        const restoredLabels = (await restoredOptions.allInnerTexts()).map((label) => label.trim());
        const originalIndex = restoredLabels.findIndex((label) => label === originalLabel);
        if (originalIndex < 0) throw new Error("Original status filter could not be restored.");
        await restoredOptions.nth(originalIndex).click();
        await restore;
      } else {
        await page.keyboard.press("Escape");
      }
    }
  }
  let themeChangeCount = 0;

  for (const theme of ["light", "dark"] as const) {
    const before = await page.locator("html").evaluate((element) => element.classList.contains("dark"));
    await ensureTheme(page, theme, blockedRequests);
    const after = await page.locator("html").evaluate((element) => element.classList.contains("dark"));
    if (before !== after) themeChangeCount += 1;

    for (const viewport of [
      { name: "desktop" as const, width: 1440, height: 900 },
      { name: "mobile" as const, width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await expect(root).toBeVisible();
      const layout = await page.evaluate(() => ({
        width: window.innerWidth,
        height: window.innerHeight,
        documentWidth: document.documentElement.scrollWidth,
      }));
      expect(layout.width).toBe(viewport.width);
      expect(layout.height).toBe(viewport.height);
      const overflow = layout.documentWidth > layout.width;
      expect(overflow, capability + " " + theme + "/" + viewport.name + " has horizontal page overflow").toBe(false);
      const suffix = theme + "-" + viewport.name;
      await capture(page, directory, suffix, capturedScreenshots);
      combinations.push({ surface: capability === "user-preferences" ? "preferences" : "list", theme, viewport: viewport.name, width: layout.width, height: layout.height, overflow });

      if (viewport.name === "desktop") {
        const action = root.locator("button:not([disabled]), input:not([type=hidden]):not([disabled]), [role=button]:not([aria-disabled=true])").first();
        if (await action.count() && await action.isVisible()) {
          await action.hover();
          await capture(page, directory, suffix + "-hover", capturedScreenshots);
          await action.focus();
          await expect(action).toBeFocused();
          await page.keyboard.press("Tab");
          await capture(page, directory, suffix + "-keyboard-focus", capturedScreenshots);
        }
      } else {
        const hamburger = page.getByTestId("hamburger-menu");
        if (await hamburger.count() && await hamburger.isVisible()) {
          await hamburger.click();
          await expect(hamburger).toHaveAttribute("aria-expanded", "true");
          await expect(page.getByRole("dialog", { name: /navigation menu|menu de navegação|menú de navegación/i })).toBeVisible();
          await page.keyboard.press("Escape");
          await expect(page.getByRole("dialog", { name: /navigation menu|menu de navegação|menú de navegación/i })).toBeHidden();
        }
      }
    }
  }

  if (surface.createHref && surface.createRoot) {
    await page.setViewportSize({ width: 1440, height: 900 });
    const createButton = root.getByRole("button").filter({
      hasText: /add|create|new|adicionar|criar|novo|nova|añadir|agregar|crear|nuevo|nueva/i,
    }).first();
    await expect(createButton, capability + " create form must be reachable through the capability UI").toBeVisible();
    await createButton.click();
    await expect(page).toHaveURL(surface.createHref);
    const createRoot = page.getByTestId(surface.createRoot);
    await expect(createRoot).toBeVisible();
    for (const theme of ["light", "dark"] as const) {
      await ensureTheme(page, theme, blockedRequests);
      for (const viewport of [
        { name: "desktop" as const, width: 1440, height: 900 },
        { name: "mobile" as const, width: 390, height: 844 },
      ]) {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        const layout = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight, documentWidth: document.documentElement.scrollWidth }));
        expect(layout.width).toBe(viewport.width);
        expect(layout.height).toBe(viewport.height);
        const overflow = layout.documentWidth > layout.width;
        expect(overflow, capability + " create " + theme + "/" + viewport.name + " has horizontal page overflow").toBe(false);
        const suffix = "create-" + theme + "-" + viewport.name;
        await capture(page, directory, suffix, capturedScreenshots);
        combinations.push({ surface: "create", theme, viewport: viewport.name, width: layout.width, height: layout.height, overflow });
        if (viewport.name === "desktop") {
          const action = createRoot.locator("button:not([disabled]), input:not([type=hidden]):not([disabled]), [role=button]:not([aria-disabled=true])").first();
          if (await action.count() && await action.isVisible()) {
            await action.hover();
            await capture(page, directory, suffix + "-hover", capturedScreenshots);
            await action.focus();
            await expect(action).toBeFocused();
            await page.keyboard.press("Tab");
            await capture(page, directory, suffix + "-keyboard-focus", capturedScreenshots);
          }
        }
      }
    }
  }
  const preferenceWrites = blockedRequests.filter((request) => request.path.includes("/user-preferences/"));
  expect(themeChangeCount).toBeGreaterThan(0);
  expect(preferenceWrites.length).toBeGreaterThanOrEqual(themeChangeCount);
  expect(blockedRequests.every((request) => request.path.includes("/user-preferences/"))).toBe(true);

  const report = {
    status: "PASS",
    capability,
    loginHttp: 200,
    dataOrigin: "real QA API through the same-origin proxy",
    preferenceWrites: { attempted: preferenceWrites.length, reachedQa: false, blockedBeforeNetwork: true },
    combinations,
    businessReads: reads,
    capturedScreenshots,
  };
  await writeFile(resolve(directory, "read-only-visual-report.json"), JSON.stringify(report, null, 2), "utf8");

  const statusPath = process.env.E2E_READ_ONLY_HOMOLOGATION_STATUS;
  if (statusPath) {
    await mkdir(resolve(statusPath, ".."), { recursive: true });
    await writeFile(statusPath, JSON.stringify({ status: "PASS", capability, screenshots: combinations.length }), "utf8");
  }
});
