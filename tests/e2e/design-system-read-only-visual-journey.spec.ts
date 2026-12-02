import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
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
const captureEvidence: Array<Record<string, unknown>> = [];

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
async function navigateThroughSidebar(page: Page, reads: SafeRequest[]) {
  const sidebar = page.getByTestId("desktop-sidebar");
  await expect(sidebar).toBeVisible();
  const bareHref = surface.href.replace(/\/$/, "");
  const link = sidebar.locator('a[href="' + surface.href + '"], a[href="' + bareHref + '"]').first();

  const linkGroup = link.locator("xpath=ancestor::*[@data-sidebar='group'][1]");
  const groupToggle = linkGroup.getByRole("button").first();
  if (await groupToggle.count() && await groupToggle.getAttribute("aria-expanded") === "false") {
    await groupToggle.click();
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

async function applyCaptureTheme(page: Page, target: "light" | "dark") {
  const applied = async () => page.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light");
  if (await applied() !== target) {
    if (capability === "user-preferences") {
      const targetRadio = page.getByRole("radio").filter({ hasText: target === "dark" ? /dark|escuro|oscuro/i : /light|claro|claro/i }).first();
      await expect(targetRadio).toBeVisible();
      await targetRadio.click();
      await expect(targetRadio).toHaveAttribute("aria-checked", "true");
    } else {
      await page.getByTestId("theme-toggle").click();
    }
  }
  await expect.poll(applied).toBe(target);
  if (capability === "user-preferences") {
    const selected = page.getByRole("radio", { checked: true });
    await expect(selected).toContainText(target === "dark" ? /dark|escuro|oscuro/i : /light|claro/i);
  }
}

async function sanitizeCaptureData(page: Page) {
  await page.evaluate(() => {
    const profile = document.querySelector<HTMLElement>("[data-testid='user-profile-menu-root'] > button");
    if (profile) profile.textContent = "DV";

    document.querySelectorAll<HTMLInputElement>("main input:not([type=hidden]):not([type=password]):not([type=file])").forEach((input, index) => {
      const label = [input.getAttribute("aria-label"), input.getAttribute("placeholder"), input.labels?.[0]?.textContent].filter(Boolean).join(" ").toLowerCase();
      const value = input.type === "email" || /email|e-mail/.test(label) ? `utilizador${String(index + 1).padStart(2, "0")}@example.test`
        : input.type === "tel" || /telefone|phone|telemóvel|celular/.test(label) ? "+351 210 000 001"
          : input.type === "search" || /pesquis|search|buscar/.test(label) ? "Registo de teste"
            : input.type === "date" ? "2026-12-02"
              : input.type === "number" ? "1"
                : "Registo de teste";
      if (value) input.value = value;
    });
    document.querySelectorAll<HTMLTextAreaElement>("main textarea").forEach((textarea) => {
      if (textarea.value) textarea.value = "Descrição de teste sintética.";
    });

    const replaceVisibleText = (element: HTMLElement, value: string) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let first = true;
      let node = walker.nextNode();
      while (node) {
        const current = node;
        node = walker.nextNode();
        if (!current.textContent?.trim()) continue;
        current.textContent = first ? value : "";
        first = false;
      }
      if (first) element.append(document.createTextNode(value));
    };
    document.querySelectorAll<HTMLTableElement>("main table").forEach((table) => {
      const headers = Array.from(table.querySelectorAll("thead th"), (header) => header.textContent?.trim().toLowerCase() ?? "");
      table.querySelectorAll("tbody tr").forEach((row, rowIndex) => {
        Array.from(row.querySelectorAll("td")).forEach((cell, cellIndex) => {
          const header = headers[cellIndex] ?? "";
          if (cell.querySelector("button, [role=button]") || cell.querySelector("[data-status], [role=status]")) return;
          if (/status|estado|situação|situacion|action|ação|acao|acciones/.test(header)) return;
          const value = /email|e-mail/.test(header) ? `utilizador${String(rowIndex + 1).padStart(2, "0")}@example.test`
            : /telefone|phone|telemóvel|celular/.test(header) ? "+351 210 000 001"
              : /data|date|criado|atualizado|acesso/.test(header) ? "02/12/2026"
                : `Registo de teste ${String(rowIndex + 1).padStart(2, "0")}`;
          replaceVisibleText(cell, value);
        });
      });
    });
  });
}

async function assertCaptureSafety(page: Page) {
  const profileButton = page.getByTestId("user-profile-menu-root").getByRole("button");
  await expect(profileButton).toBeVisible();
  await expect(profileButton).toHaveText("DV");
  await expect(page.getByTestId("workspace-language-select")).toBeVisible();
  await expect(page.getByTestId("theme-toggle")).toBeVisible();
  const pathname = new URL(page.url()).pathname;
  const activeRootId = pathname === surface.createHref && surface.createRoot ? surface.createRoot : surface.root;
  const combos = page.getByTestId(activeRootId).getByRole("combobox");
  if (await combos.count()) await expect(combos.first()).toBeVisible();

  const violations = await page.evaluate(() => {
    const failures: string[] = [];
    document.querySelectorAll<HTMLInputElement>("main input:not([type=hidden]):not([type=password]):not([type=file])").forEach((input) => {
      const label = [input.getAttribute("aria-label"), input.getAttribute("placeholder"), input.labels?.[0]?.textContent].filter(Boolean).join(" ").toLowerCase();
      if (!input.value) return;
      if ((input.type === "email" || /email|e-mail/.test(label)) && !/^utilizador\d+@example\.test$/.test(input.value)) failures.push("email-field");
      else if ((input.type === "tel" || /telefone|phone|telemóvel|celular/.test(label)) && input.value !== "+351 210 000 001") failures.push("phone-field");
      else if (input.type === "date" && input.value !== "2026-12-02") failures.push("date-field");
      else if (input.type === "number" && input.value !== "1") failures.push("number-field");
      else if (!/(email|e-mail|telefone|phone|telemóvel|celular)/.test(label) && !["2026-12-02", "1", "Registo de teste"].includes(input.value)) failures.push("text-field");
    });
    document.querySelectorAll<HTMLTextAreaElement>("main textarea").forEach((textarea) => {
      if (textarea.value && textarea.value !== "Descrição de teste sintética.") failures.push("textarea");
    });
    document.querySelectorAll<HTMLTableElement>("main table").forEach((table) => {
      const headers = Array.from(table.querySelectorAll("thead th"), (header) => header.textContent?.trim().toLowerCase() ?? "");
      table.querySelectorAll("tbody tr").forEach((row) => Array.from(row.querySelectorAll("td")).forEach((cell, index) => {
        const header = headers[index] ?? "";
        if (cell.querySelector("button, [role=button], [data-status], [role=status]") || /status|estado|situação|situacion|action|ação|acao|acciones/.test(header)) return;
        const value = (cell as HTMLElement).innerText.trim();
        if (/email|e-mail/.test(header) && !/^utilizador\d+@example\.test$/.test(value)) failures.push("grid-email");
        else if (/telefone|phone|telemóvel|celular/.test(header) && value !== "+351 210 000 001") failures.push("grid-phone");
        else if (/data|date|criado|atualizado|acesso/.test(header) && value !== "02/12/2026") failures.push("grid-date");
        else if (!/(email|e-mail|telefone|phone|telemóvel|celular|data|date|criado|atualizado|acesso)/.test(header) && !/^Registo de teste \d{2}$/.test(value)) failures.push("grid-text");
      }));
    });
    return failures;
  });
  expect(violations, "capture must retain synthetic text only in personal/free-text fields").toEqual([]);
}
async function waitForCaptureReadiness(page: Page) {
  const pathname = new URL(page.url()).pathname;
  const isCreateSurface = Boolean(surface.createHref) && pathname === surface.createHref;
  const activeRoot = isCreateSurface && surface.createRoot ? surface.createRoot : surface.root;
  await expect(page.getByTestId(activeRoot)).toBeVisible();
  if (capability !== "user-preferences" && !isCreateSurface) {
    await expect(page.locator("main table tbody tr").first()).toBeVisible();
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (image) => image.decode().catch(() => undefined)));
  });
}

async function capture(page: Page, directory: string, name: string, capturedScreenshots: string[]) {
  const fileName = name + ".png";
  const expanded = page.getByTestId("user-profile-menu-root").getByRole("button");
  if (await expanded.getAttribute("aria-expanded") === "true") await expanded.click();
  await waitForCaptureReadiness(page);
  await sanitizeCaptureData(page);
  await assertCaptureSafety(page);
  const screenshotPath = resolve(directory, fileName);
  const image = await page.screenshot({ path: screenshotPath, fullPage: false, animations: "disabled" });
  capturedScreenshots.push(fileName);
  const viewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
  const pngWidth = image.readUInt32BE(16);
  const pngHeight = image.readUInt32BE(20);
  const pathname = new URL(page.url()).pathname;
  const capturedSurface = pathname === surface.createHref ? "create" : capability === "user-preferences" ? "preferences" : "list";
  const actualTheme = await page.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light");
  captureEvidence.push({
    capability,
    surface: capturedSurface,
    theme: actualTheme,
    viewport: viewport.width === 390 ? "mobile" : "desktop",
    viewportCss: viewport,
    resolution: { width: pngWidth, height: pngHeight },
    sha256: createHash("sha256").update(image).digest("hex"),
    readiness: { surfaceVisible: true, fontsReady: true, imagesDecoded: true, themeApplied: actualTheme },
    data: "Non-sensitive QA status/actions are preserved; personal and free-text values are synthetic in screenshot DOM",
    sanitization: ["profile initials replaced with DV", "visible free-text values replaced with synthetic values", "grid personal fields replaced; status and action cells preserved"],
    protectedElements: ["personal names", "email addresses", "telephone numbers", "free-text descriptions"],
    criteria: ["visual hierarchy", "component rendering", "theme", "responsive viewport", "readability"],
    result: "PASS",
    path: screenshotPath,
  });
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
    await applyCaptureTheme(page, "light");
    await page.setViewportSize({ width: 1440, height: 900 });
    const search = root.locator("input:not([type=hidden]):not([type=file])").first();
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
  for (const theme of ["light", "dark"] as const) {
    await applyCaptureTheme(page, theme);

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
      if (viewport.name === "mobile" && capability !== "user-preferences") {
        const headerWidths = await root.locator("thead th").evaluateAll((headers) =>
          headers.map((header) => header.getBoundingClientRect().width),
        );
        expect(headerWidths.length).toBeGreaterThan(0);
        expect(Math.min(...headerWidths), capability + " mobile table columns must remain readable and scrollable").toBeGreaterThanOrEqual(96);
      }
      const suffix = theme + "-" + viewport.name;
      await capture(page, directory, suffix, capturedScreenshots);
      combinations.push({ surface: capability === "user-preferences" ? "preferences" : "list", theme, viewport: viewport.name, width: layout.width, height: layout.height, overflow });

      if (viewport.name === "desktop") {
        const action = root.locator("button:not([disabled]), input:not([type=hidden]):not([type=file]):not([disabled]), [role=button]:not([aria-disabled=true])").first();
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
      await applyCaptureTheme(page, theme);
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
          const action = createRoot.locator("button:not([disabled]), input:not([type=hidden]):not([type=file]):not([disabled]), [role=button]:not([aria-disabled=true])").first();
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
  expect(blockedRequests.every((request) => request.path.includes("/user-preferences/"))).toBe(true);
  expect(blockedRequests.some((request) => request.method !== "GET" && request.method !== "HEAD")).toBe(preferenceWrites.length > 0);

  const report = {
    status: "PASS",
    capability,
    loginHttp: 200,
    dataOrigin: "real QA API through the same-origin proxy",
    preferenceWrites: { attempted: preferenceWrites.length, reachedQa: false, guardInstalled: true },
    combinations,
    businessReads: reads,
    capturedScreenshots,
    captureEvidence,
  };
  await writeFile(resolve(directory, "read-only-visual-report.json"), JSON.stringify(report, null, 2), "utf8");

  const statusPath = process.env.E2E_READ_ONLY_HOMOLOGATION_STATUS;
  if (statusPath) {
    await mkdir(resolve(statusPath, ".."), { recursive: true });
    await writeFile(statusPath, JSON.stringify({ status: "PASS", capability, screenshots: combinations.length }), "utf8");
  }
});
