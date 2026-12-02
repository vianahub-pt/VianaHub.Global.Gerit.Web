import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import type { BrowserContext } from "@playwright/test";
import { relative, resolve } from "node:path";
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
type ApplicationCapability = VisualCapability | "clients" | "equipments" | "team-members" | "vehicles";
type VisualSurface = { href: string; root: string; apiPath: string; createHref: string | null; createRoot: string | null; captureSurface?: "list" | "create" | "detail" | "preferences" };
type PendingSurface = {
  id: string; capability: ApplicationCapability; kind: "list" | "create" | "detail";
  navHref: string; navRoot: string; listApiPath: string; root: string;
  targetHref?: string; detailApiPattern?: string; exerciseListInteractions?: boolean;
};
type SafeRequest = { method: string; path: string; status?: number };
type BlockedRequest = { method: string; path: string };

const requestedCapability = process.env.E2E_READ_ONLY_VISUAL_CAPABILITY;
const completionMode = requestedCapability === "design-system-completion";
if (!requestedCapability || (!completionMode && !Object.hasOwn(surfaces, requestedCapability))) {
  throw new Error("The read-only visual runner must provide one explicitly supported capability.");
}
let capability: ApplicationCapability = completionMode ? "actions" : requestedCapability as VisualCapability;
let surface: VisualSurface = surfaces[capability as VisualCapability] as VisualSurface;
const captureEvidence: Array<Record<string, unknown>> = [];

const pendingOperationalSurfaces: PendingSurface[] = [
  { id: "actions-detail", capability: "actions", kind: "detail", navHref: "/actions/", navRoot: "actions-page-root", listApiPath: "/api/gerit/v1/actions/paged", root: "action-details-page-root", detailApiPattern: "^/api/gerit/v1/actions/\\d+/?$" },
  { id: "roles-detail", capability: "roles", kind: "detail", navHref: "/roles/", navRoot: "roles-page-root", listApiPath: "/api/gerit/v1/roles/paged", root: "role-details-page-root", detailApiPattern: "^/api/gerit/v1/roles/\\d+/?$" },
  { id: "resources-detail", capability: "resources", kind: "detail", navHref: "/resources/", navRoot: "resources-page-root", listApiPath: "/api/gerit/v1/resources/paged", root: "resource-details-page-root", detailApiPattern: "^/api/gerit/v1/resources/\\d+/?$" },
  { id: "equipment-types-detail", capability: "equipment-types", kind: "detail", navHref: "/equipment-types/", navRoot: "equipment-types-page-root", listApiPath: "/api/gerit/v1/equipment-types/paged", root: "equipment-type-details-page-root", detailApiPattern: "^/api/gerit/v1/equipment-types/\\d+/?$" },
  { id: "teams-detail", capability: "teams", kind: "detail", navHref: "/teams/", navRoot: "teams-page-root", listApiPath: "/api/gerit/v1/teams/paged", root: "team-details-page-root", detailApiPattern: "^/api/gerit/v1/teams/\\d+/?$" },
  { id: "users-detail", capability: "users", kind: "detail", navHref: "/users/", navRoot: "users-page-root", listApiPath: "/api/gerit/v1/users/paged", root: "user-details-page-root", detailApiPattern: "^/api/gerit/v1/users/\\d+/?$" },
  { id: "clients-list", capability: "clients", kind: "list", navHref: "/clients/", navRoot: "clients-page-root", listApiPath: "/api/gerit/v1/clients/paged", root: "clients-page-root", exerciseListInteractions: true },
  { id: "clients-create", capability: "clients", kind: "create", navHref: "/clients/", navRoot: "clients-page-root", listApiPath: "/api/gerit/v1/clients/paged", root: "client-create-page", targetHref: "/clients/new/" },
  { id: "clients-detail", capability: "clients", kind: "detail", navHref: "/clients/", navRoot: "clients-page-root", listApiPath: "/api/gerit/v1/clients/paged", root: "client-detail-page", detailApiPattern: "^/api/gerit/v1/clients/\\d+/?$" },
  { id: "equipments-list", capability: "equipments", kind: "list", navHref: "/equipments/", navRoot: "equipments-page-root", listApiPath: "/api/gerit/v1/equipments/paged", root: "equipments-page-root", exerciseListInteractions: true },
  { id: "team-members-list", capability: "team-members", kind: "list", navHref: "/teamMembers/", navRoot: "team-members-page-root", listApiPath: "/api/gerit/v1/team-members/paged", root: "team-members-page-root", exerciseListInteractions: true },
  { id: "vehicles-list", capability: "vehicles", kind: "list", navHref: "/vehicles/", navRoot: "vehicles-page-root", listApiPath: "/api/gerit/v1/vehicles/paged", root: "vehicles-page-root", exerciseListInteractions: true },
];

const pendingSurfaceFilter = process.env.E2E_READ_ONLY_VISUAL_SURFACES;
const selectedPendingOperationalSurfaces = pendingSurfaceFilter
  ? pendingOperationalSurfaces.filter((pending) => pendingSurfaceFilter.split(",").includes(pending.id))
  : pendingOperationalSurfaces;
if (pendingSurfaceFilter && (selectedPendingOperationalSurfaces.length === 0 || selectedPendingOperationalSurfaces.length !== pendingSurfaceFilter.split(",").length)) {
  throw new Error("The focused visual run selected an unsupported or duplicate surface.");
}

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

async function waitForListRead(page: Page, activeSurface: VisualSurface = surface) {
  return page.waitForResponse((response) => {
    const url = new URL(response.url());
    return response.request().method().toUpperCase() === "GET" && url.pathname.startsWith(activeSurface.apiPath) && response.status() === 200;
  }, { timeout: 30_000 });
}

async function navigateThroughSidebar(page: Page, reads: SafeRequest[], activeSurface: VisualSurface = surface, activeCapability: ApplicationCapability = capability) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const sidebar = page.getByTestId("desktop-sidebar");
  await expect(sidebar).toBeVisible();
  const bareHref = activeSurface.href.replace(/\/$/, "");
  const linkCandidate = sidebar.locator('a[href="' + activeSurface.href + '"], a[href="' + bareHref + '"]').first();
  const controlledSectionId = await linkCandidate.evaluate((anchor) => anchor.closest('[data-sidebar="group"]')?.querySelector<HTMLButtonElement>('button[aria-controls]')?.getAttribute("aria-controls") ?? null);
  if (!controlledSectionId) throw new Error(activeCapability + " sidebar link has no controlled menu section.");
  const groupToggle = sidebar.locator('button[aria-controls="' + controlledSectionId + '"]');
  await expect(groupToggle).toHaveCount(1);
  if (await groupToggle.getAttribute("aria-expanded") === "false") await groupToggle.click();
  await expect(groupToggle).toHaveAttribute("aria-expanded", "true");
  const controlledSection = sidebar.locator('[id="' + controlledSectionId + '"]');
  const link = controlledSection.locator('a[href="' + activeSurface.href + '"], a[href="' + bareHref + '"]').first();
  await expect(link).toBeVisible();
  const root = page.getByTestId(activeSurface.root);
  if (activeCapability === "user-preferences") {
    await link.click();
    await expect(root).toBeVisible();
    await expect.poll(() => reads.some((read) => read.path.startsWith(safePath(activeSurface.apiPath)) && read.status === 200), { timeout: 30_000 }).toBe(true);
    return root;
  }
  const currentPath = new URL(page.url()).pathname.replace(/\/+$/, "") || "/";
  const targetPath = activeSurface.href.replace(/\/+$/, "") || "/";
  if (currentPath === targetPath) {
    await expect(root).toBeVisible();
    await expect.poll(() => reads.some((read) => read.path.startsWith(safePath(activeSurface.apiPath)) && read.status === 200), { timeout: 30_000 }).toBe(true);
    return root;
  }
  const pageResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return response.request().method() === "GET" && !(response.status() >= 300 && response.status() < 400) && url.pathname.startsWith(activeSurface.apiPath);
  }, { timeout: 30_000 });
  await link.click();
  await expect(root).toBeVisible();
  const response = await pageResponse;
  expect(response.status(), activeCapability + " surface must load from the QA API").toBe(200);
  return root;
}

async function applyCaptureTheme(page: Page, target: "light" | "dark", activeCapability: ApplicationCapability = capability, blockedRequests: BlockedRequest[] = []) {
  const applied = async () => page.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light");
  if (await applied() !== target) {
    if (activeCapability === "user-preferences") {
      const targetRadio = page.getByRole("radio").filter({ hasText: target === "dark" ? /dark|escuro|oscuro/i : /light|claro/i }).first();
      await expect(targetRadio).toBeVisible();
      await targetRadio.click();
      await expect(targetRadio).toHaveAttribute("aria-checked", "true");
    } else {
      const blockedPreferenceWritesBefore = blockedRequests.filter((request) => request.path.includes("/user-preferences/") && !["GET", "HEAD"].includes(request.method)).length;
      await page.getByTestId("theme-toggle").click();
      await expect.poll(applied).toBe(target);
      const blockedPreferenceWritesAfter = blockedRequests.filter((request) => request.path.includes("/user-preferences/") && !["GET", "HEAD"].includes(request.method)).length;
      if (blockedPreferenceWritesAfter > blockedPreferenceWritesBefore) {
        const preferenceFailure = page.getByRole("alert").filter({ hasText: /Não foi possível guardar as alterações na API|Não foi possível salvar as alterações na API|No se pudieron guardar los cambios en la API|Unable to save changes to the API/ });
        const toastCloses = preferenceFailure.locator("[toast-close]");
        await expect(toastCloses.first(), "the read-only preference write failure must be dismissed before screenshot capture").toBeVisible();
        for (const toastClose of await toastCloses.all()) {
          await toastClose.evaluate((button) => (button as HTMLButtonElement).click());
        }
        await expect(preferenceFailure, "no read-only preference error toast may remain in visual evidence").toHaveCount(0);
      }
    }
  }
  await expect.poll(applied).toBe(target);
  if (activeCapability === "user-preferences") {
    const selected = page.getByRole("radio", { checked: true });
    await expect(selected).toContainText(target === "dark" ? /dark|escuro|oscuro/i : /light|claro/i);
  }
}

async function sanitizeCaptureData(page: Page, activeCapability: ApplicationCapability, activeSurface: VisualSurface) {
  await page.evaluate(({ capability: captureCapability, rootId, captureSurface }) => {
    const profile = document.querySelector<HTMLElement>("[data-testid='user-profile-menu-root'] > button");
    if (profile) profile.textContent = "DV";
    if (captureCapability === "clients" && captureSurface === "detail") {
      const clientTitle = document.querySelector<HTMLElement>(`[data-testid="${rootId}"] h1`);
      if (clientTitle) clientTitle.textContent = "Cliente de teste";
    }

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
  }, { capability: activeCapability, rootId: activeSurface.root, captureSurface: activeSurface.captureSurface });
}

async function assertCaptureSafety(page: Page, activeSurface: VisualSurface = surface) {
  const profileButton = page.getByTestId("user-profile-menu-root").getByRole("button");
  await expect(profileButton).toBeVisible();
  await expect(profileButton).toHaveText("DV");
  await expect(page.getByTestId("workspace-language-select")).toBeVisible();
  await expect(page.getByTestId("theme-toggle")).toBeVisible();
  const pathname = new URL(page.url()).pathname;
  const activeRootId = pathname === activeSurface.createHref && activeSurface.createRoot ? activeSurface.createRoot : activeSurface.root;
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
    document.querySelectorAll<HTMLTextAreaElement>("main textarea").forEach((textarea) => { if (textarea.value && textarea.value !== "Descrição de teste sintética.") failures.push("textarea"); });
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

async function waitForCaptureReadiness(page: Page, activeSurface: VisualSurface = surface, activeCapability: ApplicationCapability = capability) {
  const pathname = new URL(page.url()).pathname;
  const isCreateSurface = Boolean(activeSurface.createHref) && pathname === activeSurface.createHref;
  await expect(page.getByTestId(isCreateSurface && activeSurface.createRoot ? activeSurface.createRoot : activeSurface.root)).toBeVisible();
  const isDetail = activeSurface.captureSurface === "detail";
  if (activeCapability !== "user-preferences" && !isCreateSurface && !isDetail) await expect(page.locator("main table tbody tr").first()).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (image) => image.decode().catch(() => undefined)));
  });
}

async function capture(
  page: Page, directory: string, name: string, capturedScreenshots: string[],
  activeSurface: VisualSurface = surface, activeCapability: ApplicationCapability = capability,
  metadata: Record<string, unknown> = {},
) {
  await expect(page.locator("[toast-close]"), "visual evidence must not contain transient notifications").toHaveCount(0);
  const fileName = name + ".png";
  const expanded = page.getByTestId("user-profile-menu-root").getByRole("button");
  if (await expanded.getAttribute("aria-expanded") === "true") await expanded.click();
  await waitForCaptureReadiness(page, activeSurface, activeCapability);
  await sanitizeCaptureData(page, activeCapability, activeSurface);
  if (activeCapability === "clients" && activeSurface.captureSurface === "detail") {
    await expect(page.getByTestId(activeSurface.root).getByRole("heading", { level: 1 })).toHaveText("Cliente de teste");
  }
  await assertCaptureSafety(page, activeSurface);
  const screenshotPath = resolve(directory, fileName);
  const image = await page.screenshot({ path: screenshotPath, fullPage: false, animations: "disabled" });
  capturedScreenshots.push(fileName);
  const viewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
  const pngWidth = image.readUInt32BE(16);
  const pngHeight = image.readUInt32BE(20);
  const pathname = new URL(page.url()).pathname;
  const capturedSurface = activeSurface.captureSurface ?? (pathname === activeSurface.createHref ? "create" : activeCapability === "user-preferences" ? "preferences" : "list");
  const actualTheme = await page.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light");
  captureEvidence.push({
    ...metadata,
    capability: activeCapability,
    surface: capturedSurface,
    route: safePath(pathname),
    theme: actualTheme,
    viewport: viewport.width === 390 ? "mobile" : "desktop",
    viewportCss: viewport,
    resolution: { width: pngWidth, height: pngHeight },
    sha256: createHash("sha256").update(image).digest("hex"),
    readiness: { surfaceVisible: true, fontsReady: true, imagesDecoded: true, themeApplied: actualTheme },
    dataPolicy: "Real QA surface; personal/free-text values replaced in the rendered DOM; API writes blocked before network",
    sanitization: ["profile initials replaced with DV", "visible input and textarea values replaced with synthetic values", "grid cell values replaced; status and action cells preserved", ...(activeCapability === "clients" && activeSurface.captureSurface === "detail" ? ["client detail heading replaced with a synthetic label"] : [])],
    protectedElements: ["personal names", "email addresses", "telephone numbers", "free-text descriptions", "vehicle/equipment identifiers"],
    criteria: ["SF01 visual hierarchy: screenshot evidence for human review", "SF02 refinements: screenshot evidence for human review", "SF03 representative content/readability", "SF05 theme and viewport", "GH05 responsive viewport", "GH04 contrast measurement"],
    result: "PASS",
    visualJudgment: "human review required; PASS is the deterministic capture gate only",
    path: relative(process.cwd(), screenshotPath).replaceAll("\\", "/"),
  });
}


async function exerciseListSearchAndFilter(page: Page, root: ReturnType<Page["getByTestId"]>, listSurface: VisualSurface) {
  const search = root.locator('input[type="search"], input[role="searchbox"], input[placeholder]').first();
  await expect(search, "list surface must expose a searchable field").toBeVisible();
  const originalSearch = await search.inputValue();
  const noMatchRead = waitForListRead(page, listSurface);
  await search.fill("GERIT-DS-CERT-NO-MATCH");
  expect((await noMatchRead).status()).toBe(200);
  const restoreSearch = waitForListRead(page, listSurface);
  await search.fill(originalSearch);
  expect((await restoreSearch).status()).toBe(200);

  const labeledFilter = root.getByRole("combobox", { name: /status|estado|situação|situacion/i }).first();
  const filter = await labeledFilter.count() ? labeledFilter : root.getByRole("combobox").first();
  if (!(await filter.count())) return { search: "PASS", filter: "NOT_APPLICABLE" };
  if (await filter.getAttribute("aria-pressed") !== null) {
    const buttons = root.locator('button[aria-pressed]');
    const count = await buttons.count();
    if (count < 2) return { search: "PASS", filter: "NOT_APPLICABLE" };
    const original = await buttons.evaluateAll((elements) => elements.findIndex((element) => element.getAttribute("aria-pressed") === "true"));
    const target = original === 0 ? 1 : 0;
    const changed = waitForListRead(page, listSurface);
    await buttons.nth(target).click();
    expect((await changed).status()).toBe(200);
    const restore = waitForListRead(page, listSurface);
    await buttons.nth(original < 0 ? 0 : original).click();
    expect((await restore).status()).toBe(200);
    return { search: "PASS", filter: "PASS" };
  }
  const originalLabel = (await filter.innerText()).trim();
  await filter.click();
  const options = page.getByRole("option");
  const labels = (await options.allInnerTexts()).map((label) => label.trim());
  const targetIndex = labels.findIndex((label) => label.length > 0 && label !== originalLabel);
  if (targetIndex < 0) {
    await page.keyboard.press("Escape");
    return { search: "PASS", filter: "NOT_APPLICABLE" };
  }
  const changed = waitForListRead(page, listSurface);
  await options.nth(targetIndex).click();
  expect((await changed).status()).toBe(200);
  const restore = waitForListRead(page, listSurface);
  await filter.click();
  const restoreOptions = page.getByRole("option");
  const restoreLabels = (await restoreOptions.allInnerTexts()).map((label) => label.trim());
  const originalIndex = restoreLabels.findIndex((label) => label === originalLabel);
  if (originalIndex < 0) throw new Error("Original status filter option is unavailable for restoration.");
  await restoreOptions.nth(originalIndex).click();
  expect((await restore).status()).toBe(200);
  return { search: "PASS", filter: "PASS" };
}

async function measureContrast(page: Page) {
  return page.evaluate(() => {
    type Color = { r: number; g: number; b: number; a: number };
    const parse = (value: string): Color | null => {
      const match = value.match(/rgba?\(([^)]+)\)/);
      if (!match) return null;
      const values = match[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      if (values.length < 3 || values.some((value) => !Number.isFinite(value))) return null;
      return { r: values[0], g: values[1], b: values[2], a: values[3] ?? 1 };
    };
    const blend = (top: Color, bottom: Color): Color => ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
    const luminance = (color: Color) => {
      const channel = (value: number) => { const normalized = value / 255; return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
    };
    const ratio = (foreground: Color, background: Color) => { const fg = luminance(blend(foreground, background)); const bg = luminance(background); return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05); };
    const fallback = document.documentElement.classList.contains("dark") ? { r: 8, g: 10, b: 12, a: 1 } : { r: 242, g: 245, b: 248, a: 1 };
    const samples: Array<{ ratio: number; threshold: number }> = [];
    const lowContrastSamples: Array<Record<string, string | number | null>> = [];
    const main = document.querySelector("main");
    if (!main) return { samples: 0, belowInternalAaThreshold: 0, minimumRatio: null, lowContrastSamples };
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const textNode = node;
      node = walker.nextNode();
      if (!textNode.textContent?.trim() || !(textNode.parentElement instanceof HTMLElement)) continue;
      const element = textNode.parentElement;
      const style = getComputedStyle(element);
      if (style.visibility === "hidden" || Number(style.opacity) < 0.6 || element.getClientRects().length === 0) continue;
      const foreground = parse(style.color);
      if (!foreground || foreground.a === 0) continue;
      const ancestors: HTMLElement[] = [];
      let current: HTMLElement | null = element;
      while (current) { ancestors.unshift(current); current = current.parentElement; }
      let background = fallback;
      for (const ancestor of ancestors) { const color = parse(getComputedStyle(ancestor).backgroundColor); if (color && color.a > 0) background = blend(color, background); }
      const fontSize = Number.parseFloat(style.fontSize);
      const weight = Number.parseInt(style.fontWeight, 10) || 400;
      const large = fontSize >= 24 || (fontSize >= 18.66 && weight >= 700);
      const measuredRatio = ratio(foreground, background);
      const threshold = large ? 3 : 4.5;
      samples.push({ ratio: measuredRatio, threshold });
      if (measuredRatio < threshold && lowContrastSamples.length < 25) lowContrastSamples.push({
        testId: element.closest("[data-testid]")?.getAttribute("data-testid") ?? null,
        tag: element.tagName.toLowerCase(),
        className: typeof element.className === "string" ? element.className : "",
        foreground: style.color,
        background: "rgb(" + [background.r, background.g, background.b].map(Math.round).join(", ") + ")",
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        ratio: Number(measuredRatio.toFixed(2)),
        threshold,
      });
    }
    return { samples: samples.length, belowInternalAaThreshold: samples.filter((sample) => sample.ratio < sample.threshold).length, minimumRatio: samples.length ? Number(Math.min(...samples.map((sample) => sample.ratio)).toFixed(2)) : null, lowContrastSamples };
  });
}

async function inspectKeyboardAndNames(page: Page) {
  const semantics = await page.evaluate(() => {
    const visible = (element: HTMLElement) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
    const allVisibleControls = Array.from(document.querySelectorAll<HTMLElement>("main button, main a[href], main input:not([type=hidden]), main select, main textarea, main [role=button], main [role=combobox]")).filter(visible);
    const ignoredControls = allVisibleControls.filter((element) => element.closest('[aria-hidden="true"]'));
    const controls = allVisibleControls.filter((element) => !element.closest('[aria-hidden="true"]'));
    const hasName = (element: HTMLElement) => {
      const labelledBy = element.getAttribute("aria-labelledby")?.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim();
      const nativeLabels = "labels" in element ? (element as HTMLInputElement).labels : null;
      const placeholderFallback = /^(INPUT|TEXTAREA)$/.test(element.tagName) ? element.getAttribute("placeholder")?.trim() : "";
      return Boolean(element.getAttribute("aria-label")?.trim() || labelledBy || nativeLabels?.length || element.getAttribute("title")?.trim() || element.innerText?.trim() || placeholderFallback);
    };
    const unnamed = controls.filter((element) => !hasName(element));
    const diagnosticIds = new Set([
      "hub-image-file", "hub-image-dropzone", "client-party-type", "client-party-type-required",
      "client-acquisition-source", "client-acquisition-source-required", "client-business-status", "client-business-status-required",
    ]);
    return {
      visibleControls: controls.length,
      unnamedControls: unnamed.length,
      ignoredAriaHiddenControls: ignoredControls.map((element) => ({
        tag: element.tagName.toLowerCase(),
        type: element.getAttribute("type"),
        testId: element.getAttribute("data-testid"),
      })),
      unnamedControlDetails: unnamed.map((element) => ({
        tag: element.tagName.toLowerCase(),
        role: element.getAttribute("role"),
        type: element.getAttribute("type"),
        testId: element.getAttribute("data-testid"),
        id: element.id || null,
      })),
      accessibilitySamples: allVisibleControls.filter((element) => diagnosticIds.has(element.getAttribute("data-testid") ?? "")).map((element) => ({
        testId: element.getAttribute("data-testid"),
        role: element.getAttribute("role"),
        tag: element.tagName.toLowerCase(),
        type: element.getAttribute("type"),
        hiddenFromAccessibilityTree: Boolean(element.closest('[aria-hidden="true"]')),
        computedAccessibleName: null as string | null,
      })),
    };
  });
  const accessibilitySamples = await Promise.all(semantics.accessibilitySamples.map(async (sample) => {
    if (sample.hiddenFromAccessibilityTree || !sample.testId) return sample;
    const snapshot = await page.getByTestId(sample.testId).ariaSnapshot();
    const match = snapshot.match(/^\s*-\s+[\w-]+\s+"((?:[^"\\]|\\.)*)"/m);
    return { ...sample, computedAccessibleName: match?.[1]?.replaceAll('\\"', '"') ?? null };
  }));
  await page.keyboard.press("Tab");
  const keyboard = await page.evaluate(() => {
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!active) return { focusReached: false, focusVisible: false, outlineStyle: "none" };
    const style = getComputedStyle(active);
    return { focusReached: active !== document.body, focusVisible: active.matches(":focus-visible"), outlineStyle: style.outlineStyle };
  });
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
  return { ...semantics, accessibilitySamples, ...keyboard };
}

async function createContactSheets(context: BrowserContext, directory: string) {
  const contactSheets: Array<Record<string, unknown>> = [];
  for (const theme of ["light", "dark"] as const) for (const viewport of ["desktop", "mobile"] as const) {
    const items = captureEvidence.filter((item) => item.theme === theme && item.viewport === viewport && typeof item.path === "string");
    const cards: string[] = [];
    for (const item of items) {
      const file = await readFile(resolve(process.cwd(), String(item.path)));
      cards.push('<figure><figcaption>' + String(item.matrixId) + ' · ' + String(item.capability) + ' · ' + String(item.surface) + '</figcaption><img alt="' + String(item.matrixId) + '" src="data:image/png;base64,' + file.toString("base64") + '"></figure>');
    }
    const indexPage = await context.newPage();
    await indexPage.setViewportSize({ width: 1440, height: 900 });
    const html = '<!doctype html><html><head><style>body{font:14px Arial,sans-serif;background:#f2f5f8;color:#111;padding:20px}h1{font-size:22px}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}figure{margin:0;padding:8px;background:#fff;border:1px solid #bbb}figcaption{font-weight:700;margin-bottom:6px}img{display:block;width:100%;height:420px;object-fit:contain;background:#ddd}</style></head><body><h1>' + theme + ' · ' + viewport + ' · ' + items.length + ' evidence screenshots</h1><div class="grid">' + cards.join("") + '</div></body></html>';
    await indexPage.setContent(html);
    await indexPage.locator("img").evaluateAll(async (images) => Promise.all(images.map((image) => image instanceof HTMLImageElement ? image.decode().catch(() => undefined) : Promise.resolve())));
    const height = await indexPage.evaluate(() => document.documentElement.scrollHeight);
    const name = "contact-" + theme + "-" + viewport + ".png";
    const contactPath = resolve(directory, name);
    const image = await indexPage.screenshot({ path: contactPath, fullPage: true, animations: "disabled" });
    contactSheets.push({ theme, viewport, items: items.length, resolution: { width: image.readUInt32BE(16), height: image.readUInt32BE(20) }, documentHeight: height, sha256: createHash("sha256").update(image).digest("hex"), path: relative(process.cwd(), contactPath).replaceAll("\\", "/") });
    await indexPage.close();
  }
  return contactSheets;
}

async function runPendingOperationalMatrix(page: Page) {
  test.setTimeout(900_000);
  const blockedRequests: BlockedRequest[] = [];
  const reads: SafeRequest[] = [];
  const sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const sourceFingerprint = execFileSync(process.execPath, ["--input-type=module", "-e", "import { computeSourceFingerprint } from './scripts/e2e/build-fingerprint.mjs'; console.log(await computeSourceFingerprint());"], { encoding: "utf8" }).trim();
  const buildManifest = JSON.parse(await readFile(resolve(".next-e2e/e2e-build-manifest.json"), "utf8")) as { sourceFingerprint?: string };
  expect(buildManifest.sourceFingerprint).toBe(sourceFingerprint);
  const runId = Date.now().toString(36) + "-" + process.pid.toString(36);
  const directory = resolve(".e2e-debug/design-system-complete-visual-certification-2026-12-02", sourceCommit.slice(0, 12) + "-" + runId);
  await mkdir(directory, { recursive: true });
  const capturedScreenshots: string[] = [];
  const matrix: Array<Record<string, unknown>> = [];
  const interactions: Array<Record<string, unknown>> = [];
  const accessibility: Array<Record<string, unknown>> = [];
  const failures: Array<Record<string, unknown>> = [];
  await installReadOnlyApiGuard(page, blockedRequests);
  observeBusinessReads(page, reads);
  const loginResponsePromise = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.replace(/\/$/, "") === "/api/auth/login" && !(response.status() >= 300 && response.status() < 400));
  await authenticateFromLogin(page);
  expect((await loginResponsePromise).status()).toBe(200);
  await expect(page.getByTestId("workspace-header-controls")).toHaveAttribute("data-preferences-hydrated", "true");
  await expect(page.getByTestId("theme-toggle")).toBeEnabled();
  for (const pending of selectedPendingOperationalSurfaces) {
    let stage = "navigation";
    let interaction: Record<string, unknown> = { search: "NOT_APPLICABLE", filter: "NOT_APPLICABLE" };
    try {
      capability = pending.capability;
      surface = { href: pending.navHref, root: pending.navRoot, apiPath: pending.listApiPath, createHref: null, createRoot: null, captureSurface: "list" };
      stage = "sidebar-navigation";
      const listRoot = await navigateThroughSidebar(page, reads, surface, capability);
      stage = "list-interactions";
      if (pending.exerciseListInteractions) interaction = await exerciseListSearchAndFilter(page, listRoot, surface);
        stage = "detail-open";
      if (pending.kind === "detail") {
        const firstRow = listRoot.locator("tbody tr").first();
        await expect(firstRow, pending.id + " needs a read-only QA row fixture").toBeVisible();
        const detailPattern = new RegExp(pending.detailApiPattern ?? "$");
        const detailResponsePromise = page.waitForResponse((response) => response.request().method().toUpperCase() === "GET" && !(response.status() >= 300 && response.status() < 400) && detailPattern.test(new URL(response.url()).pathname));
        const pathPrefix = pending.navHref.replace(/\/$/, "");
        const detailRoutePromise = page.waitForURL((url) => new RegExp("^" + pathPrefix + "/\\d+/$").test(url.pathname));
        const openDetailControl = firstRow.getByRole("button", { name: /edit|editar|modificar|alterar/i }).first();
        await expect(openDetailControl, pending.id + " must expose its canonical Edit action").toBeVisible();
        await openDetailControl.click();
        const [detailResponse] = await Promise.all([detailResponsePromise, detailRoutePromise]);
        expect(detailResponse.status(), pending.id + " detail read must return HTTP 200").toBe(200);
        surface = { href: pending.navHref, root: pending.root, apiPath: pending.detailApiPattern ?? "", createHref: null, createRoot: null, captureSurface: "detail" };
        await expect(page.getByTestId(surface.root)).toBeVisible();
        stage = "create-open";
      } else if (pending.kind === "create") {
        stage = "create-open";
        const createButton = listRoot.getByRole("button").filter({ hasText: /add|create|new|adicionar|criar|novo|nova|añadir|agregar|crear|nuevo|nueva/i }).first();
        await expect(createButton, pending.id + " form entry must be reachable through the capability UI").toBeVisible();
        await createButton.click();
        await expect(page).toHaveURL(pending.targetHref ?? "");
        surface = { href: pending.targetHref ?? "", root: pending.root, apiPath: pending.listApiPath, createHref: pending.targetHref ?? null, createRoot: pending.root, captureSurface: "create" };
        await expect(page.getByTestId(surface.root)).toBeVisible();
      } else surface = { href: pending.navHref, root: pending.root, apiPath: pending.listApiPath, createHref: null, createRoot: null, captureSurface: "list" };
      stage = "matrix";
      const keyboard: {
        visibleControls: number;
        unnamedControls: number;
        focusReached: boolean;
        focusVisible: boolean;
        outlineStyle: string;
        unnamedControlDetails: Array<{ tag: string; role: string | null; type: string | null; testId: string | null; id: string | null }>;
        ignoredAriaHiddenControls: Array<{ tag: string; type: string | null; testId: string | null }>;
        accessibilitySamples: Array<{ testId: string | null; role: string | null; tag: string; type: string | null; hiddenFromAccessibilityTree: boolean; computedAccessibleName: string | null }>;
      } = { visibleControls: 0, unnamedControls: 0, focusReached: false, focusVisible: false, outlineStyle: "none", unnamedControlDetails: [], ignoredAriaHiddenControls: [], accessibilitySamples: [] };
      for (const theme of ["light", "dark"] as const) {
      await applyCaptureTheme(page, theme, pending.capability, blockedRequests);
        for (const viewport of [{ name: "desktop" as const, width: 1440, height: 900 }, { name: "mobile" as const, width: 390, height: 844 }]) {
          await page.setViewportSize({ width: viewport.width, height: viewport.height });
          const root = page.getByTestId(surface.root);
          await expect(root).toBeVisible();
          const layout = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight, documentWidth: document.documentElement.scrollWidth }));
          expect(layout.width).toBe(viewport.width);
          expect(layout.height).toBe(viewport.height);
          expect(layout.documentWidth, pending.id + " has horizontal document overflow at " + theme + "/" + viewport.name).toBeLessThanOrEqual(layout.width);
          if (viewport.name === "mobile" && pending.kind === "list") {
            const headerWidths = await root.locator("thead th").evaluateAll((headers) => headers.map((header) => header.getBoundingClientRect().width));
            if (headerWidths.length) expect(Math.min(...headerWidths), pending.id + " mobile table columns must remain at least 96px").toBeGreaterThanOrEqual(96);
            const scrollRegion = await root.locator("table").evaluate((table) => {
              let parent = table.parentElement;
              while (parent) { const overflow = getComputedStyle(parent).overflowX; if (overflow === "auto" || overflow === "scroll") return true; parent = parent.parentElement; }
              return false;
            });
            expect(scrollRegion, pending.id + " mobile grid must retain a horizontal scroll region").toBe(true);
          }
          const contrast = await measureContrast(page);
          const capturedAt = new Date().toISOString();
          const before = captureEvidence.length;
          await capture(page, directory, pending.id + "-" + theme + "-" + viewport.name, capturedScreenshots, surface, pending.capability, {
            matrixId: pending.id, sourceCommit, sourceFingerprint, capturedAt, expectedViewport: viewport.name, expectedTheme: theme, deterministicChecks: { noHorizontalOverflow: true, contrast },
          });
          const evidence = captureEvidence[before];
          const resolution = evidence.resolution as { width: number; height: number };
          expect(resolution.width).toBe(viewport.width);
          expect(resolution.height).toBe(viewport.height);
          matrix.push({ matrixId: pending.id, capability: pending.capability, surface: pending.kind, route: evidence.route, theme, viewport: viewport.name, expectedResolution: { width: viewport.width, height: viewport.height }, observedResolution: resolution, overflow: false, contrast, screenshot: evidence.path, sha256: evidence.sha256, result: "PASS" });
          if (viewport.name === "desktop" && theme === "light") {
            Object.assign(keyboard, await inspectKeyboardAndNames(page));
          }
        }
      }
      const surfaceMatrix = matrix.filter((item) => item.matrixId === pending.id);
      accessibility.push({ matrixId: pending.id, ...keyboard, automatedContrastSamples: surfaceMatrix.reduce((sum, item) => sum + Number((item.contrast as { samples: number }).samples), 0), contrastViolations: surfaceMatrix.reduce((sum, item) => sum + Number((item.contrast as { belowInternalAaThreshold: number }).belowInternalAaThreshold), 0), limitations: ["DOM accessible-name sampling is not a screen-reader test", "contrast calculation is an internal diagnostic, not official WCAG conformance"] });
      interactions.push({ matrixId: pending.id, ...interaction, detailReadHttp: pending.kind === "detail" ? 200 : null, reachedViaSidebar: true, mutations: 0 });
    } catch (error) {
      const result = stage === "matrix" ? "FAIL" : "NOT_TESTED";
      const errorSummary = error instanceof Error ? error.message.split(/\r?\n/, 1)[0].replace(/https?:\/\/\S+/g, "<url>").replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "<email>"): "Unknown failure";
      failures.push({ matrixId: pending.id, stage, result, errorType: error instanceof Error ? error.name : "UnknownError", errorSummary, observedReads: reads.slice(-5) });
      if (pending.id === "team-members-list" && stage === "sidebar-navigation" && reads.some((read) => read.path === "/api/gerit/v1/team-members/paged/" && read.status === 404)) {
        const toastCloses = page.locator("[toast-close]");
        for (const toastClose of await toastCloses.all()) await toastClose.evaluate((button) => (button as HTMLButtonElement).click());
        await expect(toastCloses).toHaveCount(0);
      }
      for (const theme of ["light", "dark"] as const) for (const viewport of ["desktop", "mobile"] as const) {
        if (!matrix.some((item) => item.matrixId === pending.id && item.theme === theme && item.viewport === viewport)) matrix.push({ matrixId: pending.id, capability: pending.capability, surface: pending.kind, theme, viewport, result, reason: "execution did not produce the screenshot and structural assertions" });
      }
    }
  }
  const integrity: Array<Record<string, unknown>> = [];
  for (const evidence of captureEvidence) {
    const file = resolve(process.cwd(), String(evidence.path));
    const image = await readFile(file);
    const observedHash = createHash("sha256").update(image).digest("hex");
    const width = image.readUInt32BE(16);
    const height = image.readUInt32BE(20);
    const expected = evidence.resolution as { width: number; height: number };
    integrity.push({ path: evidence.path, sha256Matches: observedHash === evidence.sha256, resolutionMatches: width === expected.width && height === expected.height });
  }
  const integrityFailures = integrity.filter((item) => !item.sha256Matches || !item.resolutionMatches);
  const contactSheets = await createContactSheets(page.context(), directory);
  const expectedCombinationCount = selectedPendingOperationalSurfaces.length * 4;
  const allSelectedCombinationsPassed = matrix.length === expectedCombinationCount && matrix.every((item) => item.result === "PASS") && failures.length === 0 && integrityFailures.length === 0;
  const uncaptured = matrix.filter((item) => item.result !== "PASS");
  const onlyTeamMembersNotTested = uncaptured.length === 4 && uncaptured.every((item) => item.matrixId === "team-members-list" && item.result === "NOT_TESTED");
  const teamMembers404 = failures.length === 1
    && failures[0].matrixId === "team-members-list"
    && failures[0].stage === "sidebar-navigation"
    && (failures[0].observedReads as SafeRequest[]).some((read) => read.path === "/api/gerit/v1/team-members/paged/" && read.status === 404);
  const knownExternalBlocker = !pendingSurfaceFilter
    && selectedPendingOperationalSurfaces.some((item) => item.id === "team-members-list")
    && matrix.length === expectedCombinationCount
    && onlyTeamMembersNotTested
    && teamMembers404
    && integrityFailures.length === 0;
  const status = allSelectedCombinationsPassed ? pendingSurfaceFilter ? "FOCUSED_PASS" : "PASS" : knownExternalBlocker ? "PARTIAL" : "FAIL";
  const blockedPreferences = blockedRequests.filter((request) => request.path.includes("/user-preferences/"));
  const unexpectedWrites = blockedRequests.filter((request) => !request.path.includes("/user-preferences/"));
  const report = {
    schemaVersion: 1, status, runId, sourceCommit, sourceFingerprint, generatedAtUtc: new Date().toISOString(),
    runner: "official Playwright Test Chromium headed, maximized, configured slow motion",
    loginHttp: 200, matrixCount: matrix.length, captureCount: captureEvidence.length,
    cleanup: { businessWritesReachedQa: false, writesBlockedBeforeNetwork: blockedRequests.length - blockedPreferences.length, preferenceWritesBlockedBeforeNetwork: blockedPreferences.length, unexpectedWrites: unexpectedWrites.length },
    matrix, captures: captureEvidence, interactions, accessibility, integrity, contactSheets, failures,
  };
  await writeFile(resolve(directory, "capture-manifest.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
  await writeFile(resolve(directory, "read-only-visual-report.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
  if (completionMode && selectedPendingOperationalSurfaces.some((item) => item.id === "users-detail")) {
    const affected = accessibility.filter((item) => ["users-detail", "clients-create", "clients-detail"].includes(String(item.matrixId)));
    expect(affected.reduce((sum, item) => sum + Number(item.unnamedControls), 0), "visible, exposed controls must have an accessible name").toBe(0);
    expect(affected.reduce((sum, item) => sum + (Array.isArray(item.ignoredAriaHiddenControls) ? item.ignoredAriaHiddenControls.length : 0), 0), "the nine historic findings must be hidden adapters, not exposed unnamed controls").toBe(9);
    const samples = affected.flatMap((item) => Array.isArray(item.accessibilitySamples) ? item.accessibilitySamples as Array<{ computedAccessibleName: string | null; hiddenFromAccessibilityTree: boolean }> : []);
    expect(samples.filter((item) => !item.hiddenFromAccessibilityTree).every((item) => Boolean(item.computedAccessibleName?.trim())), "sampled HubImage and HubSelect controls must retain their computed names").toBe(true);
  }
  const statusPath = process.env.E2E_READ_ONLY_HOMOLOGATION_STATUS;
  if (statusPath) {
    await mkdir(resolve(statusPath, ".."), { recursive: true });
    await writeFile(statusPath, JSON.stringify({ status, capability: requestedCapability, screenshots: captureEvidence.length }), "utf8");
  }
  expect(unexpectedWrites, "read-only run must not reach or attempt business mutations").toEqual([]);
  expect(integrityFailures, "all original PNGs must match their manifest SHA and resolution").toEqual([]);
  expect(
    uncaptured.filter((item) => !(knownExternalBlocker && item.matrixId === "team-members-list" && item.result === "NOT_TESTED")),
    "all selected combinations must pass except the explicitly documented Team Members QA 404 blocker",
  ).toEqual([]);
  expect(failures.length === 0 || knownExternalBlocker, "only the exact Team Members QA 404 blocker may produce a partial run").toBe(true);
  expect(matrix).toHaveLength(expectedCombinationCount);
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

test(completionMode ? "complete 48 pending visual combinations read-only" : "real QA visual surface in Light and Dark at Desktop and Mobile viewports", async ({ page }) => {
  if (completionMode) { await runPendingOperationalMatrix(page); return; }
  test.setTimeout(300_000);
  const blockedRequests: BlockedRequest[] = [];
  const reads: SafeRequest[] = [];
  const sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const runId = Date.now().toString(36) + "-" + process.pid.toString(36);
  const directory = resolve(".e2e-debug/design-system-visual-refresh-2026-12-02", sourceCommit.slice(0, 12) + "-" + capability + "-" + runId);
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
    await applyCaptureTheme(page, "light", capability, blockedRequests);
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
    await applyCaptureTheme(page, theme, capability, blockedRequests);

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
      await applyCaptureTheme(page, theme, capability, blockedRequests);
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
    sourceCommit,
    runId,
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
