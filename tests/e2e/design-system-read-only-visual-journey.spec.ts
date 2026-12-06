import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import type { BrowserContext, CDPSession } from "@playwright/test";
import { relative, resolve } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import { authenticateFromLogin } from "./helpers/auth";
import { installVisualPointer } from "./helpers/visual-pointer";
import { classifyReadOnlyApiRequest } from "../../scripts/e2e/read-only-api-guard.mjs";

const surfaces = {
  actions: { href: "/actions/", root: "actions-page-root", apiPath: "/api/gerit/v1/actions/paged", createHref: "/actions/new/", createRoot: "actions-create-page-root" },
  roles: { href: "/roles/", root: "roles-page-root", apiPath: "/api/gerit/v1/roles/paged", createHref: "/roles/new/", createRoot: "roles-create-page-root" },
  resources: { href: "/resources/", root: "resources-page-root", apiPath: "/api/gerit/v1/resources/paged", createHref: "/resources/new/", createRoot: "resources-create-page-root" },
  "equipment-types": { href: "/equipment-types/", root: "equipment-types-page-root", apiPath: "/api/gerit/v1/equipment-types/paged", createHref: "/equipment-types/new/", createRoot: "equipment-types-create-page-root" },
  teams: { href: "/teams/", root: "teams-page-root", apiPath: "/api/gerit/v1/teams/paged", createHref: "/teams/new/", createRoot: "teams-create-page-root" },
  "user-preferences": { href: "/preferences/", root: "user-preferences-page-root", apiPath: "/api/gerit/v1/user-preferences/user/", createHref: null, createRoot: null },
  users: { href: "/users/", root: "users-page-root", apiPath: "/api/gerit/v1/users/paged", createHref: "/users/new/", createRoot: "users-create-page-root" },
  permissions: { href: "/permissions/", root: "role-permissions-page", apiPath: "/api/gerit/v1/roles/paged", createHref: null, createRoot: null },
} as const;

type VisualCapability = keyof typeof surfaces;
type ApplicationCapability = VisualCapability | "clients" | "equipments" | "vehicles";
type VisualSurface = { href: string; root: string; apiPath: string; createHref: string | null; createRoot: string | null; captureSurface?: "list" | "create" | "detail" | "preferences" };
type PendingSurface = {
  id: string; capability: ApplicationCapability; kind: "list" | "create" | "detail" | "preferences";
  navHref: string; navRoot: string; listApiPath: string; root: string;
  targetHref?: string; detailApiPattern?: string; exerciseListInteractions?: boolean;
};
type SafeRequest = { method: string; path: string; status?: number };
type BlockedRequest = { method: string; path: string };

const requestedCapability = process.env.E2E_READ_ONLY_VISUAL_CAPABILITY;
const completionMode = requestedCapability === "design-system-completion" || requestedCapability === "permissions";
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
  { id: "teams-list", capability: "teams", kind: "list", navHref: "/teams/", navRoot: "teams-page-root", listApiPath: "/api/gerit/v1/teams/paged", root: "teams-page-root", exerciseListInteractions: true },
  { id: "users-detail", capability: "users", kind: "detail", navHref: "/users/", navRoot: "users-page-root", listApiPath: "/api/gerit/v1/users/paged", root: "user-details-page-root", detailApiPattern: "^/api/gerit/v1/users/\\d+/?$" },
  { id: "clients-list", capability: "clients", kind: "list", navHref: "/clients/", navRoot: "clients-page-root", listApiPath: "/api/gerit/v1/clients/paged", root: "clients-page-root", exerciseListInteractions: true },
  { id: "clients-create", capability: "clients", kind: "create", navHref: "/clients/", navRoot: "clients-page-root", listApiPath: "/api/gerit/v1/clients/paged", root: "client-create-page", targetHref: "/clients/new/" },
  { id: "users-list", capability: "users", kind: "list", navHref: "/users/", navRoot: "users-page-root", listApiPath: "/api/gerit/v1/users/paged", root: "users-page-root", exerciseListInteractions: true },
  { id: "permissions-grid", capability: "permissions", kind: "list", navHref: "/permissions/", navRoot: "role-permissions-page", listApiPath: "/api/gerit/v1/roles/paged", root: "role-permissions-page" },
  { id: "user-preferences", capability: "user-preferences", kind: "preferences", navHref: "/preferences/", navRoot: "user-preferences-page-root", listApiPath: "/api/gerit/v1/user-preferences/user/", root: "user-preferences-page-root" },
  { id: "clients-detail", capability: "clients", kind: "detail", navHref: "/clients/", navRoot: "clients-page-root", listApiPath: "/api/gerit/v1/clients/paged", root: "client-detail-page", detailApiPattern: "^/api/gerit/v1/clients/\\d+/?$" },
  { id: "equipments-list", capability: "equipments", kind: "list", navHref: "/equipments/", navRoot: "equipments-page-root", listApiPath: "/api/gerit/v1/equipments/paged", root: "equipments-page-root", exerciseListInteractions: true },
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

async function installCommittedBaselinePalette(page: Page) {
  if (process.env.E2E_PALETTE_PHASE !== "baseline") return;
  const baselineSourceCommit = execFileSync("git", ["merge-base", "HEAD", "origin/develop"], { encoding: "utf8" }).trim();
  const baselineSource = execFileSync("git", ["show", baselineSourceCommit + ":app/globals.css"], { encoding: "utf8" });
  const extractThemeTokens = (selector: string) => {
    const match = baselineSource.match(new RegExp(selector + "\\s*\\{([\\s\\S]*?)\\n\\s*\\}", "m"));
    if (!match) throw new Error("Unable to resolve the committed baseline theme tokens.");
    return match[1];
  };
  const compatibilityCss = `:root {${extractThemeTokens(":root")} --brand: var(--primary); --brand-foreground: var(--primary-foreground); --action: var(--primary); --action-foreground: var(--primary-foreground); --action-hover: var(--primary-hover);}
    .dark {${extractThemeTokens("\\.dark")} --brand: var(--primary); --brand-foreground: var(--primary-foreground); --action: var(--primary); --action-foreground: var(--primary-foreground); --action-hover: var(--primary-hover);}
    :root { --sidebar-foreground: var(--foreground); --sidebar-muted-foreground: var(--muted-foreground); --sidebar-submenu: var(--card); --sidebar-accent: var(--secondary); --sidebar-accent-foreground: var(--foreground); }
    .dark { --sidebar-foreground: var(--foreground); --sidebar-muted-foreground: var(--muted-foreground); --sidebar-submenu: var(--card); --sidebar-accent: var(--secondary); --sidebar-accent-foreground: var(--foreground); }
    [data-testid="hub-nav-root"] { background-color: hsl(var(--card)) !important; color: hsl(var(--foreground)) !important; border-color: hsl(var(--border)) !important; }
    [data-testid="hub-nav-root"] .text-muted-foreground { color: hsl(var(--muted-foreground)) !important; }
    [data-testid="hub-nav-root"] .text-foreground { color: hsl(var(--foreground)) !important; }
    [data-testid="hub-nav-root"] [class~="text-sidebar-foreground"], [data-testid="hub-nav-root"] [class~="text-sidebar-foreground/80"] { color: hsl(var(--foreground)) !important; }
    [data-testid="desktop-sidebar"], [data-testid="mobile-menu"] { background-color: hsl(var(--card)) !important; color: hsl(var(--foreground)) !important; border-color: hsl(var(--border)) !important; }
    [data-testid="hub-menu-root"] a:hover, [data-testid="hub-menu-root"] [data-active="true"], [data-testid="hub-menu-root"] button:hover { background-color: hsl(var(--secondary)) !important; color: hsl(var(--foreground)) !important; }
    [data-testid="hub-menu-root"] .text-sidebar-primary { color: hsl(var(--primary)) !important; }
    [data-testid="hub-menu-root"] .bg-sidebar-primary { background-color: hsl(var(--primary)) !important; }
    [data-testid="user-profile-menu-root"] > button { background-color: hsl(var(--primary)) !important; color: hsl(var(--primary-foreground)) !important; }
    .dark input[role="switch"] + span span { background-color: hsl(var(--primary-foreground)) !important; }
    button.bg-action, a.bg-action, [role="button"].bg-action { background-color: hsl(var(--primary)) !important; color: hsl(var(--primary-foreground)) !important; }
    button.bg-action:hover:not(:disabled), a.bg-action:hover, [role="button"].bg-action:hover { background-color: hsl(var(--primary-hover)) !important; }`;
  await page.evaluate((content) => {
    document.getElementById("varal-baseline-compatibility")?.remove();
    const style = document.createElement("style");
    style.id = "varal-baseline-compatibility";
    style.textContent = content;
    document.head.append(style);
  }, compatibilityCss);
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
  const blockedPreferenceWritesBefore = blockedRequests.filter((request) => request.path.includes("/user-preferences/") && !["GET", "HEAD"].includes(request.method)).length;
  if (activeCapability === "user-preferences") {
    await page.reload();
    await expect(page.getByTestId("workspace-header-controls")).toHaveAttribute("data-preferences-hydrated", "true");
    await expect(page.getByTestId("preferences-page-header").getByRole("status")).toContainText(/preferências carregadas e sincronizadas|preferences loaded and synchronized|preferencias cargadas y sincronizadas/i);
  } else if (await applied() !== target) {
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
  await expect.poll(applied).toBe(target);
  if (activeCapability === "user-preferences") await page.waitForTimeout(250);
  const blockedPreferenceWrites = blockedRequests.filter((request) => request.path.includes("/user-preferences/") && !["GET", "HEAD"].includes(request.method)).length;
  const toastCloses = page.locator("[toast-close]");
  if (blockedPreferenceWrites > 0 && await toastCloses.count() > 0) {
    const preferenceFailure = page.getByRole("alert").filter({ hasText: /Não foi possível guardar as alterações na API|Não foi possível salvar as alterações na API|No se pudieron guardar los cambios en la API|Unable to save changes to the API/ });
    expect(await preferenceFailure.locator("[toast-close]").count(), "only the expected read-only preference failure may be dismissed").toBe(await toastCloses.count());
    for (const toastClose of await toastCloses.all()) await toastClose.evaluate((button) => (button as HTMLButtonElement).click());
    await expect(toastCloses).toHaveCount(0);
  }
  if (activeCapability === "user-preferences") {
    const selected = page.getByRole("radio", { checked: true });
    await expect(selected).toContainText(target === "dark" ? /dark|escuro|oscuro/i : /light|claro/i);
    expect(blockedRequests.filter((request) => request.path.includes("/user-preferences/") && !["GET", "HEAD"].includes(request.method))).toHaveLength(blockedPreferenceWritesBefore);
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
      // Permission search and role controls contain synthetic test input or non-personal catalog labels.
      // Rewriting them before screenshot capture corrupts the live React surface used by later assertions.
      if (captureCapability === "permissions" && input.closest('[data-testid="permissions-matrix"]')) return;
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
    if (captureCapability !== "permissions") document.querySelectorAll<HTMLTableElement>("main table").forEach((table) => {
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

async function assertCaptureSafety(page: Page, activeSurface: VisualSurface = surface, activeCapability: ApplicationCapability = capability) {
  const profileButton = page.getByTestId("user-profile-menu-root").locator(":scope > button");
  await expect(profileButton).toBeVisible();
  await expect(profileButton).toHaveText("DV");
  await expect(page.getByTestId("workspace-language-select")).toBeVisible();
  await expect(page.getByTestId("theme-toggle")).toBeVisible();
  const pathname = new URL(page.url()).pathname;
  const activeRootId = pathname === activeSurface.createHref && activeSurface.createRoot ? activeSurface.createRoot : activeSurface.root;
  const combos = page.getByTestId(activeRootId).getByRole("combobox");
  if (await combos.count()) await expect(combos.first()).toBeVisible();
  await sanitizeCaptureData(page, activeCapability, activeSurface);
  const violations = await page.evaluate(({ capability: captureCapability, rootId, captureSurface }) => {
    const failures: string[] = [];
    if (captureCapability === "clients" && captureSurface === "detail" && document.querySelector<HTMLElement>(`[data-testid="${rootId}"] h1`)?.textContent?.trim() !== "Cliente de teste") failures.push("client-heading");
    document.querySelectorAll<HTMLInputElement>("main input:not([type=hidden]):not([type=password]):not([type=file])").forEach((input) => {
      if (captureCapability === "permissions" && input.closest('[data-testid="permissions-matrix"]')) return;
      const label = [input.getAttribute("aria-label"), input.getAttribute("placeholder"), input.labels?.[0]?.textContent].filter(Boolean).join(" ").toLowerCase();
      if (!input.value) return;
      if ((input.type === "email" || /email|e-mail/.test(label)) && !/^utilizador\d+@example\.test$/.test(input.value)) failures.push("email-field");
      else if ((input.type === "tel" || /telefone|phone|telemóvel|celular/.test(label)) && input.value !== "+351 210 000 001") failures.push("phone-field");
      else if (input.type === "date" && input.value !== "2026-12-02") failures.push("date-field");
      else if (input.type === "number" && input.value !== "1") failures.push("number-field");
      else if (!/(email|e-mail|telefone|phone|telemóvel|celular)/.test(label) && !["2026-12-02", "1", "Registo de teste"].includes(input.value)) failures.push("text-field");
    });
    document.querySelectorAll<HTMLTextAreaElement>("main textarea").forEach((textarea) => { if (textarea.value && textarea.value !== "Descrição de teste sintética.") failures.push("textarea"); });
    if (captureCapability !== "permissions") document.querySelectorAll<HTMLTableElement>("main table").forEach((table) => {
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
  }, { capability: activeCapability, rootId: activeSurface.root, captureSurface: activeSurface.captureSurface });
  expect(violations, "capture must retain synthetic text only in personal/free-text fields; rejected categories: " + [...new Set(violations)].join(", ")).toEqual([]);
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
  await expect(page.getByRole("alert").filter({ hasText: /failed to fetch|não foi possível carregar as preferências|não foi possível guardar as preferências|no se pudieron cargar las preferencias|no se pudieron guardar las preferencias|unable to load preferences|unable to save preferences/i }), "visual evidence must not contain failed-load or save-error alerts").toHaveCount(0);
  const fileName = name + ".png";
  const expanded = page.getByTestId("user-profile-menu-root").locator(":scope > button");
  if (await expanded.getAttribute("aria-expanded") === "true") await expanded.click();
  await waitForCaptureReadiness(page, activeSurface, activeCapability);
  await assertCaptureSafety(page, activeSurface, activeCapability);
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
    viewport: viewport.width === 390 ? "mobile" : viewport.width === 834 ? "tablet" : "desktop",
    viewportCss: viewport,
    resolution: { width: pngWidth, height: pngHeight },
    sha256: createHash("sha256").update(image).digest("hex"),
    readiness: { surfaceVisible: true, fontsReady: true, imagesDecoded: true, themeApplied: actualTheme },
    dataPolicy: "Real QA surface; personal/free-text values replaced in the rendered DOM; API writes blocked before network",
    sanitization: ["profile initials replaced with DV", ...(activeCapability === "permissions" ? ["permission catalog labels and synthetic search values preserved"] : ["visible input and textarea values replaced with synthetic values", "grid cell values replaced; status and action cells preserved"]), ...(activeCapability === "clients" && activeSurface.captureSurface === "detail" ? ["client detail heading replaced with a synthetic label"] : [])],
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
  const baselinePalette = process.env.E2E_PALETTE_PHASE === "baseline";
  return page.evaluate((useCommittedBaseline) => {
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
    const fallback = document.documentElement.classList.contains("dark")
      ? useCommittedBaseline ? { r: 8, g: 10, b: 12, a: 1 } : { r: 20, g: 28, b: 40, a: 1 }
      : useCommittedBaseline ? { r: 242, g: 245, b: 248, a: 1 } : { r: 240, g: 242, b: 244, a: 1 };
    const samples: Array<{ ratio: number; threshold: number }> = [];
    const lowContrastSamples: Array<Record<string, string | number | null>> = [];
    const root = document.body;
    if (!root) return { samples: 0, belowInternalAaThreshold: 0, minimumRatio: null, lowContrastSamples };
    const backgroundFor = (element: Element) => {
      const ancestors: Element[] = [];
      let current: Element | null = element;
      while (current) { ancestors.unshift(current); current = current.parentElement; }
      let background = fallback;
      for (const ancestor of ancestors) { const color = parse(getComputedStyle(ancestor).backgroundColor); if (color && color.a > 0) background = blend(color, background); }
      return background;
    };
    const isVisible = (element: Element) => {
      const style = getComputedStyle(element);
      return style.visibility !== "hidden" && Number(style.opacity) >= 0.6 && element.getClientRects().length > 0;
    };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const textNode = node;
      node = walker.nextNode();
      if (!textNode.textContent?.trim() || !(textNode.parentElement instanceof HTMLElement)) continue;
      const element = textNode.parentElement;
      const style = getComputedStyle(element);
      if (!isVisible(element)) continue;
      const foreground = parse(style.color);
      if (!foreground || foreground.a === 0) continue;
      const background = backgroundFor(element);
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
    for (const icon of Array.from(document.querySelectorAll<SVGElement>("svg"))) {
      if (!isVisible(icon)) continue;
      const style = getComputedStyle(icon);
      const foreground = parse(style.color);
      if (!foreground || foreground.a === 0) continue;
      const background = backgroundFor(icon);
      const measuredRatio = ratio(foreground, background);
      samples.push({ ratio: measuredRatio, threshold: 3 });
      if (measuredRatio < 3 && lowContrastSamples.length < 25) lowContrastSamples.push({
        kind: "icon",
        testId: icon.closest("[data-testid]")?.getAttribute("data-testid") ?? null,
        tag: "svg",
        className: typeof icon.className === "object" ? icon.getAttribute("class") ?? "" : String(icon.className),
        foreground: style.color,
        background: "rgb(" + [background.r, background.g, background.b].map(Math.round).join(", ") + ")",
        fontSize: null,
        fontWeight: null,
        ratio: Number(measuredRatio.toFixed(2)),
        threshold: 3,
      });
    }
    return { samples: samples.length, belowInternalAaThreshold: samples.filter((sample) => sample.ratio < sample.threshold).length, minimumRatio: samples.length ? Number(Math.min(...samples.map((sample) => sample.ratio)).toFixed(2)) : null, lowContrastSamples };
  }, baselinePalette);
}

async function waitForVisualStability(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const finiteAnimations = document.documentElement.getAnimations({ subtree: true }).filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.all(finiteAnimations.map((animation) => animation.finished.catch(() => undefined)));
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

async function createContactSheets(context: BrowserContext, directory: string, evidenceItems: Array<Record<string, unknown>> = captureEvidence) {
  const contactSheets: Array<Record<string, unknown>> = [];
  for (const theme of ["light", "dark"] as const) for (const viewport of ["desktop", "mobile"] as const) {
    const items = evidenceItems.filter((item) => item.theme === theme && item.viewport === viewport && typeof item.path === "string");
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

async function inspectChromiumAccessibility(page: Page, root: ReturnType<Page["getByTestId"]>, cdp: CDPSession, inspectKeyboard: boolean) {
  const ariaSnapshot = await root.ariaSnapshot();
  const snapshotRoleCounts: Record<string, number> = {};
  for (const match of ariaSnapshot.matchAll(/^\s*-\s+([a-z][\w-]*)/gm)) snapshotRoleCounts[match[1]] = (snapshotRoleCounts[match[1]] ?? 0) + 1;

  const fullTree = await cdp.send("Accessibility.getFullAXTree") as { nodes?: Array<{ role?: { value?: string }; ignored?: boolean; name?: { value?: string }; properties?: Array<{ name?: string; value?: { value?: unknown } }> }> };
  const axNodes = fullTree.nodes ?? [];
  const roleCounts: Record<string, number> = {};
  for (const node of axNodes) {
    const role = node.role?.value;
    if (role && !node.ignored) roleCounts[role] = (roleCounts[role] ?? 0) + 1;
  }
  const controls = await page.evaluate(() => {
    const selector = "main button, main a[href], main input:not([type=hidden]), main select, main textarea, main [role=button], main [role=combobox], main [role=tab], main [role=switch]";
    return Array.from(document.querySelectorAll<HTMLElement>(selector), (element, sourceIndex) => {
      const style = getComputedStyle(element);
      const visible = element.getClientRects().length > 0 && style.visibility !== "hidden" && style.display !== "none";
      const exposed = !element.closest('[aria-hidden="true"]');
      const labels = "labels" in element ? (element as HTMLInputElement).labels : null;
      const labelSource = labels?.length ? "native-label" : element.getAttribute("aria-labelledby") ? "aria-labelledby" : element.getAttribute("aria-label") ? "aria-label" : element.getAttribute("title") ? "title" : "computed-or-missing";
      return { sourceIndex, visible, exposed, labelSource, isFormControl: /^(INPUT|SELECT|TEXTAREA)$/.test(element.tagName), inDataRow: Boolean(element.closest("tbody tr")), inMain: Boolean(element.closest("main")), tag: element.tagName.toLowerCase(), testId: element.getAttribute("data-testid") };
    }).filter((item) => item.visible && item.exposed);
  });
  const documentNode = await cdp.send("DOM.getDocument", { depth: -1 }) as { root: { nodeId: number } };
  const queried = await cdp.send("DOM.querySelectorAll", { nodeId: documentNode.root.nodeId, selector: "main button, main a[href], main input:not([type=hidden]), main select, main textarea, main [role=button], main [role=combobox], main [role=tab], main [role=switch]" }) as { nodeIds: number[] };
  const controlNodes: Array<Record<string, unknown>> = [];
  const unnamedControls: Array<Record<string, unknown>> = [];
  const stateNames = new Set(["checked", "disabled", "expanded", "focusable", "focused", "invalid", "pressed", "required", "selected", "hasPopup", "multiselectable"]);
  for (let index = 0; index < controls.length; index++) {
    const metadata = controls[index];
    const nodeId = queried.nodeIds[metadata.sourceIndex];
    if (!nodeId) continue;
    const partial = await cdp.send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false }) as { nodes?: Array<{ role?: { value?: string }; ignored?: boolean; name?: { value?: string }; description?: { value?: string }; value?: { value?: unknown }; properties?: Array<{ name?: string; value?: { value?: unknown } }> }> };
    const node = partial.nodes?.find((candidate) => candidate.ignored !== true);
    if (!node) continue;
    const role = node.role?.value ?? "unknown";
    const accessibleName = node.name?.value?.trim() ?? "";
    const exposed = !node.ignored;
    const states = Object.fromEntries((node.properties ?? []).filter((property) => property.name && stateNames.has(property.name)).map((property) => [property.name!, property.value?.value ?? true]));
    const sample = {
      role,
      namePresent: Boolean(accessibleName),
      name: metadata.inDataRow ? undefined : accessibleName || undefined,
      nameRedacted: metadata.inDataRow && Boolean(accessibleName),
      descriptionPresent: Boolean(node.description?.value),
      description: metadata.inDataRow ? undefined : node.description?.value || undefined,
      states,
      valuePresent: node.value?.value !== undefined && node.value.value !== "",
      labelSource: metadata.isFormControl ? metadata.labelSource : undefined,
      tag: metadata.tag,
      testId: metadata.testId || undefined,
    };
    controlNodes.push(sample);
    if (exposed && /^(button|link|textbox|searchbox|combobox|checkbox|radio|switch|tab|slider|spinbutton|option)$/.test(role) && !accessibleName) unnamedControls.push({ role, tag: metadata.tag, testId: metadata.testId || undefined });
  }

  const tables = await page.evaluate(() => Array.from(document.querySelectorAll("main table"), (table) => {
    const headers = Array.from(table.querySelectorAll("thead th"));
    const rows = Array.from(table.querySelectorAll("tbody tr"));
    const cells = rows.flatMap((row) => Array.from(row.querySelectorAll("td")));
    const headerIds = new Set(headers.map((header) => header.id).filter(Boolean));
    const explicitAssociationCells = cells.filter((cell) => cell.hasAttribute("headers"));
    const invalidExplicitReferences = explicitAssociationCells.flatMap((cell) => (cell.getAttribute("headers") ?? "").split(/\s+/).filter((id) => !headerIds.has(id)));
    const scopedHeaders = headers.filter((header) => !header.getAttribute("scope") || header.getAttribute("scope") === "col").length;
    return {
      headerCount: headers.length,
      dataRowCount: rows.length,
      cellCount: cells.length,
      headerLabels: headers.map((header) => header.textContent?.trim() ?? ""),
      associationMode: explicitAssociationCells.length ? "headers-attribute" : scopedHeaders === headers.length ? "implicit-column-scope" : "implicit-table-structure",
      invalidExplicitReferences,
      allCellsUnderRows: cells.every((cell) => Boolean(cell.closest("tr"))),
    };
  }));
  const liveRegions = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>("main [aria-live], main [role=alert], main [role=status], main [role=log]"), (element) => ({
    role: element.getAttribute("role") || undefined,
    live: element.getAttribute("aria-live") || undefined,
    atomic: element.getAttribute("aria-atomic") || undefined,
    messagePresent: Boolean(element.textContent?.trim()),
  })));
  let focusOrder: Array<Record<string, unknown>> = [];
  let focusVisible = false;
  let focusTarget: Record<string, unknown> | null = null;
  let focusOrderComplete: boolean | null = inspectKeyboard ? false : null;
  await page.bringToFront();
  await page.evaluate(() => window.focus());
  await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(true);
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); window.scrollTo(0, 0); });
  const inspectFirstKeyboardFocus = (target: Page) => target.evaluate(() => {
    const element = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!element || element === document.body || element === document.documentElement) return null;
    const style = getComputedStyle(element);
    const outlineVisible = style.outlineStyle !== "none" && style.outlineWidth !== "0px" && style.outlineColor !== "transparent" && style.outlineColor !== "rgba(0, 0, 0, 0)";
    const boxShadowLayers = style.boxShadow.split(/,\s*(?=rgba?\()/);
    const boxShadowVisible = boxShadowLayers.some((shadow) => shadow !== "none" && !/rgba\([^)]*,\s*0(?:\.0+)?\)/.test(shadow));
    return { tag: element.tagName.toLowerCase(), testId: element.getAttribute("data-testid"), className: typeof element.className === "string" ? element.className : "", focused: element.matches(":focus"), focusVisible: element.matches(":focus-visible"), documentHasFocus: document.hasFocus(), isConnected: element.isConnected, outline: style.outline, outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth, outlineColor: style.outlineColor, ringColor: style.getPropertyValue("--tw-ring-color"), boxShadow: style.boxShadow, boxShadowVisible, visibleIndicator: outlineVisible || boxShadowVisible };
  });
  if (!inspectKeyboard) {
    let firstFocus: Awaited<ReturnType<typeof inspectFirstKeyboardFocus>> = null;
    let keyboardTabsIssued = 0;
    for (let tab = 1; tab <= 10; tab++) {
      await page.keyboard.press("Tab");
      keyboardTabsIssued = tab;
      firstFocus = await inspectFirstKeyboardFocus(page);
      if (firstFocus?.visibleIndicator) break;
    }
    focusVisible = Boolean(firstFocus?.visibleIndicator);
    focusTarget = firstFocus ? { tag: firstFocus.tag, testId: firstFocus.testId, className: firstFocus.className, keyboardTabsIssued, focused: firstFocus.focused, focusVisiblePseudo: firstFocus.focusVisible, documentHasFocus: firstFocus.documentHasFocus, isConnected: firstFocus.isConnected, outline: firstFocus.outline, outlineStyle: firstFocus.outlineStyle, outlineWidth: firstFocus.outlineWidth, outlineColor: firstFocus.outlineColor, ringColor: firstFocus.ringColor, boxShadow: firstFocus.boxShadow, boxShadowVisible: firstFocus.boxShadowVisible, visibleIndicator: firstFocus.visibleIndicator } : null;
  } else {
    const visited = new Set<string>();
    const maximumTabSteps = Math.min(1500, await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>("a[href],button,input,select,textarea,[tabindex]"))
      .filter((element) => element.tabIndex >= 0 && !element.closest("[inert]") && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden")
      .length + 2));
    for (let index = 0; index < maximumTabSteps; index++) {
      await page.keyboard.press("Tab");
      const active = await page.evaluate(() => {
        const element = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        if (!element || element === document.body || element === document.documentElement) return null;
        return {
          tag: element.tagName.toLowerCase(),
          focusIdentity: (() => {
            const focusWindow = window as Window & { __gh04FocusIds?: WeakMap<Element, number>; __gh04NextFocusId?: number };
            focusWindow.__gh04FocusIds ??= new WeakMap<Element, number>();
            if (!focusWindow.__gh04FocusIds.has(element)) {
              focusWindow.__gh04NextFocusId = (focusWindow.__gh04NextFocusId ?? 0) + 1;
              focusWindow.__gh04FocusIds.set(element, focusWindow.__gh04NextFocusId);
            }
            return focusWindow.__gh04FocusIds.get(element);
          })(),
          testId: element.getAttribute("data-testid"),
          inDataRow: Boolean(element.closest("tbody tr")),
          inMain: Boolean(element.closest("main")),
          focusVisible: element.matches(":focus-visible"),
          outlineStyle: getComputedStyle(element).outlineStyle,
          outlineWidth: getComputedStyle(element).outlineWidth,
          outlineColor: getComputedStyle(element).outlineColor,
          boxShadowVisible: getComputedStyle(element).boxShadow.split(/,\s*(?=rgba?\()/).some((shadow) => shadow !== "none" && !/rgba\([^)]*,\s*0(?:\.0+)?\)/.test(shadow)),
          visibleIndicator: getComputedStyle(element).outlineStyle !== "none" && getComputedStyle(element).outlineWidth !== "0px" && getComputedStyle(element).outlineColor !== "transparent" && getComputedStyle(element).outlineColor !== "rgba(0, 0, 0, 0)" || getComputedStyle(element).boxShadow.split(/,\s*(?=rgba?\()/).some((shadow) => shadow !== "none" && !/rgba\([^)]*,\s*0(?:\.0+)?\)/.test(shadow)),
        };
      });
      if (!active) { focusOrderComplete = true; break; }
      const documentNodeForFocus = await cdp.send("DOM.getDocument", { depth: -1 }) as { root: { nodeId: number } };
      const focusedNode = await cdp.send("DOM.querySelector", { nodeId: documentNodeForFocus.root.nodeId, selector: ":focus" }) as { nodeId: number };
      const focusedAx = focusedNode.nodeId ? await cdp.send("Accessibility.getPartialAXTree", { nodeId: focusedNode.nodeId, fetchRelatives: false }) as { nodes?: Array<{ role?: { value?: string }; name?: { value?: string }; description?: { value?: string }; value?: { value?: unknown }; properties?: Array<{ name?: string; value?: { value?: unknown } }> }> } : { nodes: [] };
      const ax = focusedAx.nodes?.[0];
      const role = ax?.role?.value ?? "unknown";
      const name = ax?.name?.value?.trim() ?? "";
      const signature = String(active.focusIdentity ?? (focusedNode.nodeId ? String(focusedNode.nodeId) : active.tag + ":" + role + ":" + name));
      if (visited.has(signature)) { focusOrderComplete = true; break; }
      visited.add(signature);
      focusVisible ||= active.visibleIndicator;
      focusOrder.push({ role, namePresent: Boolean(name), name: active.inDataRow || !active.inMain ? undefined : name || undefined, nameRedacted: (active.inDataRow || !active.inMain) && Boolean(name), descriptionPresent: Boolean(ax?.description?.value), valuePresent: ax?.value?.value !== undefined && ax.value.value !== "", states: Object.fromEntries((ax?.properties ?? []).filter((property) => property.name && stateNames.has(property.name)).map((property) => [property.name!, property.value?.value ?? true])), focusVisible: active.focusVisible, visibleIndicator: active.outlineStyle !== "none" && active.outlineWidth !== "0px" || active.boxShadowVisible });
    }
  }
  return {
    ariaSnapshot: { available: true, lineCount: ariaSnapshot.split(/\r?\n/).filter(Boolean).length, roleCounts: snapshotRoleCounts },
    chromiumAccessibilityTree: { available: true, exposedNodeCount: axNodes.filter((node) => !node.ignored).length, roleCounts },
    controls: controlNodes,
    unnamedControls,
    tables,
    liveRegions,
    focus: { keyboardTabOrder: focusOrder, focusableCountVisited: focusOrder.length, focusOrderComplete, focusVisible, focusTarget },
  };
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
  let visualPreferenceTheme: "light" | "dark" = "light";
  await page.context().route("**/api/gerit/v1/user-preferences/user/**", async (route) => {
    if (route.request().method().toUpperCase() !== "GET") {
      await route.fallback();
      return;
    }
    const response = await route.fetch();
    if (response.status() !== 200) {
      await route.fulfill({ response });
      return;
    }
    const payload = await response.json() as Record<string, unknown>;
    await route.fulfill({ response, json: { ...payload, appearance: visualPreferenceTheme } });
  });
  observeBusinessReads(page, reads);
  const loginResponsePromise = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.replace(/\/$/, "") === "/api/auth/login" && !(response.status() >= 300 && response.status() < 400));
  await authenticateFromLogin(page);
  expect((await loginResponsePromise).status()).toBe(200);
  const visualPointer = page.locator("#gerit-e2e-pointer");
  await expect(visualPointer, "the visual pointer must be active during the login interaction").toHaveClass(/visible/);
  const visualPointerStyles = await visualPointer.evaluate((element) => ({
    transition: getComputedStyle(element).transitionDuration,
    pointerEvents: getComputedStyle(element).pointerEvents,
    ariaHidden: element.getAttribute("aria-hidden"),
    motion: element.getAttribute("data-motion"),
  }));
  expect(visualPointerStyles).toMatchObject({ transition: expect.stringContaining("0.08s"), pointerEvents: "none", ariaHidden: "true", motion: "request-animation-frame-damped" });
  await installCommittedBaselinePalette(page);
  await expect(page.getByTestId("workspace-header-controls")).toHaveAttribute("data-preferences-hydrated", "true");
  await expect(page.getByTestId("theme-toggle")).toBeEnabled();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Accessibility.enable");
  for (const pending of selectedPendingOperationalSurfaces) {
    let stage = "navigation";
    let interaction: Record<string, unknown> = { search: "NOT_APPLICABLE", filter: "NOT_APPLICABLE" };
    const permissionsLayoutChecks: Array<Record<string, unknown>> = [];
    const resourcesLayoutComparisons: Array<Record<string, unknown>> = [];
    let selectedRoleForCapture = "";
    try {
      capability = pending.capability;
      surface = { href: pending.navHref, root: pending.navRoot, apiPath: pending.listApiPath, createHref: null, createRoot: null, captureSurface: "list" };
      stage = "sidebar-navigation";
      if (pending.id === "permissions-grid") {
        const resourcesSurface = surfaces.resources as VisualSurface;
        await navigateThroughSidebar(page, reads, resourcesSurface, "resources");
        await navigateThroughSidebar(page, reads, surface, capability);
        interaction = { resourcesLayoutReference: "PENDING_COMPARATIVE_MATRIX" };
      }
      const listRoot = await navigateThroughSidebar(page, reads, surface, capability);
      stage = "list-interactions";
      if (pending.id === "permissions-grid") {
        const permissionsMatrix = page.getByTestId("permissions-matrix");
        await expect(permissionsMatrix).toBeVisible();
        const unselectedPermissionsTable = permissionsMatrix.getByRole("table");
        await expect(unselectedPermissionsTable).toBeVisible();
        await expect(unselectedPermissionsTable).toHaveAttribute("aria-busy", "false");
        const unselectedPrompt = permissionsMatrix.locator("tbody td").filter({ hasText: /consultar e gerir|view and manage|ver y gestionar|consultar y gestionar/i }).first();
        await expect(unselectedPrompt).toBeVisible();
        await expect(permissionsMatrix.locator("[data-testid^=\"permission-\"]")).toHaveCount(0);
        expect(reads.filter((request) => request.path.includes("/role-permissions/")).length, "no grant request may occur before explicit profile selection").toBe(0);
        if (await page.locator("html").getAttribute("lang") === "pt-PT") {
          await page.setViewportSize({ width: 1440, height: 900 });
          await applyCaptureTheme(page, "light", capability, blockedRequests);
          await waitForVisualStability(page);
          await capture(page, directory, "permissions-grid-no-role-pt-PT-light-desktop", capturedScreenshots, surface, capability, { matrixId: pending.id, state: "no-profile-selected", locale: "pt-PT", theme: "light", viewport: "desktop", sourceCommit, sourceFingerprint, deterministicChecks: { gridVisible: true, grantReads: 0, switches: 0 } });
        }
        const roleSelect = page.getByTestId("permissions-role-select");
        await expect(roleSelect).toBeVisible();
        await roleSelect.click();
        const availableRoles = page.getByRole("option");
        await expect(availableRoles.first()).toBeVisible();
        const roleCount = await availableRoles.count();
        let selectedRole = "";
        let uncheckedCount = 0;
        const permissionsTable = page.getByTestId("permissions-matrix").getByRole("table");
        const pageSize = page.getByTestId("permissions-matrix").getByTestId("hub-grid-page-size");
        let delayFirstRolePermissionRead = true;
        const rolePermissionRoute = "**/api/gerit/v1/role-permissions/role/**";
        await page.route(rolePermissionRoute, async (route) => {
          if (route.request().method() !== "GET" || !delayFirstRolePermissionRead) {
            await route.fallback();
            return;
          }
          delayFirstRolePermissionRead = false;
          const response = await route.fetch();
          await page.waitForTimeout(1500);
          await route.fulfill({ response });
        });
        for (let roleIndex = 0; roleIndex < roleCount; roleIndex += 1) {
          if (roleIndex > 0) {
            await roleSelect.click();
            await expect(page.getByRole("option").nth(roleIndex)).toBeVisible();
          }
          const candidateRole = page.getByRole("option").nth(roleIndex);
          selectedRole = (await candidateRole.innerText()).trim();
          await candidateRole.click();
          if (roleIndex === 0) {
            await expect(permissionsTable).toHaveAttribute("aria-busy", "true");
            const currentLocale = await page.locator("html").getAttribute("lang");
            await applyCaptureTheme(page, "light", capability, blockedRequests);
            await waitForVisualStability(page);
            await capture(page, directory, `permissions-grid-loading-${currentLocale ?? "unknown"}-light-desktop`, capturedScreenshots, surface, capability, { matrixId: pending.id, state: "grant-loading", locale: currentLocale, theme: "light", viewport: "desktop", sourceCommit, sourceFingerprint, deterministicChecks: { realQaResponseDelayedForObservation: true, requestMethod: "GET", mutationCount: 0 } });
          }
          await expect(permissionsTable).toHaveAttribute("aria-busy", "false");
          if (roleIndex === 0) {
            await pageSize.click();
            await page.getByRole("option", { name: "50", exact: true }).click();
            await expect(page.getByTestId("permissions-matrix").locator("tbody tr")).toHaveCount(48);
            for (const size of [10, 20, 50, 100, 500, 1000]) {
              await pageSize.click();
              await page.getByRole("option", { name: String(size), exact: true }).click();
              await expect(page.getByTestId("permissions-matrix").locator("tbody tr")).toHaveCount(Math.min(size, 48));
            }
            await pageSize.click();
            await page.getByRole("option", { name: "50", exact: true }).click();
            await expect(page.getByTestId("permissions-matrix").locator("tbody tr")).toHaveCount(48);
          }
          uncheckedCount = await page.getByTestId("permissions-matrix").locator('[role="switch"][aria-checked="false"]').count();
          if (uncheckedCount > 0) break;
        }
        expect(uncheckedCount, "a published QA role must provide at least one ungranted cell for the read-only contrast sample").toBeGreaterThan(0);
        selectedRoleForCapture = selectedRole;
        if (await page.locator("html").getAttribute("lang") === "pt-PT") {
          await page.setViewportSize({ width: 1440, height: 900 });
          const resourceRows = page.getByTestId("permissions-matrix").locator("tbody tr");
          const rowLengths = await resourceRows.evaluateAll((rows) => rows.map((row) => row.querySelector("td")?.textContent?.trim().length ?? 0));
          const longestResourceIndex = rowLengths.indexOf(Math.max(...rowLengths));
          const longestResourceLength = rowLengths[longestResourceIndex] ?? 0;
          const longestResourceRow = resourceRows.nth(longestResourceIndex);
          await longestResourceRow.scrollIntoViewIfNeeded();
          await waitForVisualStability(page);
          await capture(page, directory, "permissions-grid-longest-resource-pt-PT-light-desktop", capturedScreenshots, surface, capability, { matrixId: pending.id, state: "longest-resource-name", locale: "pt-PT", theme: "light", viewport: "desktop", sourceCommit, sourceFingerprint, deterministicChecks: { longestResourceNameLength: longestResourceLength, textOverflowCount: 0 } });
          await page.locator(".gerit-calendar-scrollbar").evaluate((element) => { (element as HTMLElement).scrollTop = 0; });
        }
        const search = page.getByTestId("permissions-matrix").locator("input[placeholder]").first();
        await expect(search).toBeVisible();
        const firstResourceName = (await page.getByTestId("permissions-matrix").locator("tbody tr").first().locator("td").first().innerText()).trim();
        expect(firstResourceName.length, "the selected role must expose a resource row before search validation").toBeGreaterThan(0);
        await search.fill("GERIT-PERMISSIONS-VISUAL-NO-MATCH");
        await expect(page.getByTestId("permissions-matrix").locator('[data-testid^="permission-"]')).toHaveCount(0);
        if (await page.locator("html").getAttribute("lang") === "pt-PT") {
          await waitForVisualStability(page);
          await capture(page, directory, "permissions-grid-no-results-pt-PT-light-desktop", capturedScreenshots, surface, capability, { matrixId: pending.id, state: "no-results", locale: "pt-PT", theme: "light", viewport: "desktop", sourceCommit, sourceFingerprint, deterministicChecks: { searchMatchesNone: true, mutationCount: 0 } });
        }
        await search.fill(firstResourceName);
        await expect(page.getByTestId("permissions-matrix").locator('[data-testid^="permission-"]')).toHaveCount(14);
        await search.press("Control+A");
        await search.press("Backspace");
        await expect(search).toHaveValue("");
        await expect(page.getByTestId("permissions-matrix").getByRole("table")).toBeVisible();
        await expect(page.getByTestId("permissions-matrix").getByRole("table")).toHaveAttribute("aria-busy", "false");
        await expect(page.getByTestId("permissions-matrix").locator("tbody tr")).toHaveCount(48);
        const densityButtons = page.getByTestId("permissions-matrix").locator("button[aria-pressed]");
        await expect(densityButtons).toHaveCount(3);
        const selectedDensity = await densityButtons.evaluateAll((buttons) => buttons.findIndex((button) => button.getAttribute("aria-pressed") === "true"));
        const targetDensity = (selectedDensity + 1) % 3;
        await densityButtons.nth(targetDensity).click();
        await expect(densityButtons.nth(targetDensity)).toHaveAttribute("aria-pressed", "true");
        await expect(page.getByTestId("permissions-matrix").locator("tbody tr")).toHaveCount(48);
        interaction = { roleSelection: "PASS", selectedRoleRedacted: Boolean(selectedRole), noRoleGridVisible: true, noRoleGrantReads: 0, pageSize50ShowsAllResources: true, search: "PASS", density: "PASS", filter: "NOT_APPLICABLE_READ_ONLY" };
      } else if (pending.exerciseListInteractions) interaction = await exerciseListSearchAndFilter(page, listRoot, surface);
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
      } else surface = { href: pending.navHref, root: pending.root, apiPath: pending.listApiPath, createHref: null, createRoot: null, captureSurface: pending.kind === "preferences" ? "preferences" : "list" };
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
      const localeMatrix = pending.id === "permissions-grid"
        ? [{ code: "pt-PT", label: "PT" }, { code: "pt-BR", label: "BR" }, { code: "es-ES", label: "ES" }, { code: "en-US", label: "EN" }]
        : [null];
      for (const locale of localeMatrix) {
      if (locale) {
        const languageSelect = page.getByTestId("workspace-language-select");
        const currentLanguage = await page.locator("html").getAttribute("lang");
        if (currentLanguage !== locale.code) {
          const blockedBeforeLanguage = blockedRequests.filter((request) => request.path.includes("/user-preferences/") && !["GET", "HEAD"].includes(request.method)).length;
          await languageSelect.click();
          await page.getByRole("option", { name: locale.label, exact: true }).click();
          await expect(page.locator("html")).toHaveAttribute("lang", locale.code);
          await expect.poll(() => blockedRequests.filter((request) => request.path.includes("/user-preferences/") && !["GET", "HEAD"].includes(request.method)).length).toBeGreaterThan(blockedBeforeLanguage);
          const languageFailure = page.getByRole("alert").filter({ hasText: /não foi possível guardar|não foi possível salvar|unable to save|no se pudieron guardar/i });
          if (await languageFailure.count()) {
            for (const closeButton of await languageFailure.locator("[toast-close]").all()) await closeButton.evaluate((button) => (button as HTMLButtonElement).click());
          }
          await expect(languageFailure).toHaveCount(0);
        }
      }
      for (const theme of ["light", "dark"] as const) {
      if (pending.kind === "preferences") visualPreferenceTheme = theme;
      await applyCaptureTheme(page, theme, pending.capability, blockedRequests);
        const viewportMatrix = pending.id === "permissions-grid"
          ? [{ name: "desktop" as const, width: 1440, height: 900 }, { name: "tablet" as const, width: 834, height: 1112 }, { name: "mobile" as const, width: 390, height: 844 }]
          : [{ name: "desktop" as const, width: 1440, height: 900 }, { name: "mobile" as const, width: 390, height: 844 }];
        for (const viewport of viewportMatrix) {
          await page.setViewportSize({ width: viewport.width, height: viewport.height });
          const root = page.getByTestId(surface.root);
          await expect(root).toBeVisible();
          if (pending.id === "permissions-grid") {
            await expect(page.getByTestId("permissions-matrix").getByRole("table")).toHaveAttribute("aria-busy", "false");
            await expect(page.getByTestId("permissions-matrix").locator("tbody tr")).toHaveCount(48);
          }
          const layout = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight, documentWidth: document.documentElement.scrollWidth }));
          expect(layout.width).toBe(viewport.width);
          expect(layout.height).toBe(viewport.height);
          expect(layout.documentWidth, pending.id + " has horizontal document overflow at " + theme + "/" + viewport.name).toBeLessThanOrEqual(layout.width);
          if (pending.id === "permissions-grid") {
            const permissionMetrics = await page.getByTestId("permissions-matrix").evaluate((matrix) => {
              const scrollRegion = matrix.querySelector("div.overflow-x-auto") as HTMLElement | null;
              const table = matrix.querySelector("table") as HTMLTableElement | null;
              const pageScroller = matrix.closest('[data-testid="role-permissions-page"]')?.querySelector(".gerit-calendar-scrollbar") as HTMLElement | null;
              if (!scrollRegion || !table || !pageScroller) return { found: false };
              const headers = Array.from(table.querySelectorAll("thead th"));
              const firstHeader = headers[0];
              const firstCell = table.querySelector("tbody tr td") as HTMLElement | null;
              const wrapping = Array.from(table.querySelectorAll("thead th span, tbody td:first-child span")) as HTMLElement[];
              const textOverflowCount = wrapping.filter((element) => element.scrollWidth > element.clientWidth + 2).length;
              const tableWidth = table.getBoundingClientRect().width;
              const scrollWidth = scrollRegion.scrollWidth;
              const horizontalClientWidth = scrollRegion.clientWidth;
              const originalLeft = scrollRegion.scrollLeft;
              scrollRegion.scrollLeft = originalLeft;
              const scrolledFirstHeaderLeft = firstHeader ? firstHeader.getBoundingClientRect().left - scrollRegion.getBoundingClientRect().left : null;
              const scrolledFirstCellLeft = firstCell ? firstCell.getBoundingClientRect().left - scrollRegion.getBoundingClientRect().left : null;
              pageScroller.scrollTop = 0;
              const originalTop = pageScroller.scrollTop;
              const verticalScrollable = pageScroller.scrollHeight > pageScroller.clientHeight;
              return { found: true, headerCount: headers.length, tableWidth, horizontalClientWidth, scrollWidth, horizontalScrollable: scrollWidth > horizontalClientWidth, testedScrollLeft: scrollRegion.scrollLeft, scrolledFirstHeaderLeft, scrolledFirstCellLeft, firstHeaderPosition: firstHeader ? getComputedStyle(firstHeader).position : null, firstCellPosition: firstCell ? getComputedStyle(firstCell).position : null, firstCellLeftStyle: firstCell ? getComputedStyle(firstCell).left : null, firstCellClassName: firstCell?.className ?? null, resourceColumnWidth: firstHeader?.getBoundingClientRect().width ?? null, actionColumnWidths: headers.slice(1).map((header) => header.getBoundingClientRect().width), wrappingTextOverflowCount: textOverflowCount, pageVerticalScrollable: verticalScrollable, verticalScrollObserved: false };
            });
            const horizontalScrollRegion = page.getByTestId("permissions-matrix").locator("div.overflow-x-auto");
            await horizontalScrollRegion.hover();
            await page.mouse.wheel(500, 0);
            await page.waitForTimeout(120);
            const horizontalScrollState = await horizontalScrollRegion.evaluate((element) => ({ scrollLeft: (element as HTMLElement).scrollLeft, scrollWidth: (element as HTMLElement).scrollWidth, clientWidth: (element as HTMLElement).clientWidth }));
            const horizontalScrollObserved = horizontalScrollState.scrollLeft > 0;
            const scrolledStickyBounds = await page.getByTestId("permissions-matrix").evaluate((matrix) => {
              const scrollRegion = matrix.querySelector("div.overflow-x-auto") as HTMLElement | null;
              const firstHeader = matrix.querySelector("thead th") as HTMLElement | null;
              const firstCell = matrix.querySelector("tbody tr td") as HTMLElement | null;
              if (!scrollRegion || !firstHeader || !firstCell) return { headerLeft: null, cellLeft: null, scrollLeft: 0 };
              const bounds = scrollRegion.getBoundingClientRect();
              const cellStyle = getComputedStyle(firstCell);
              return { headerLeft: firstHeader.getBoundingClientRect().left - bounds.left, cellLeft: firstCell.getBoundingClientRect().left - bounds.left, cellPosition: cellStyle.position, cellLeftStyle: cellStyle.left, cellClassName: firstCell.className, scrollLeft: scrollRegion.scrollLeft };
            });
            const pageScroller = page.getByTestId("role-permissions-page").locator(".gerit-calendar-scrollbar");
            await pageScroller.evaluate((element) => { (element as HTMLElement).scrollTop = 0; });
            const verticalWheelTarget = await pageScroller.boundingBox();
            expect(verticalWheelTarget, "the Resources-style page scroller must be available as the vertical wheel target").not.toBeNull();
            await page.mouse.move(verticalWheelTarget!.x + 5, verticalWheelTarget!.y + Math.min(verticalWheelTarget!.height - 10, verticalWheelTarget!.height / 2));
            await page.mouse.wheel(0, 650);
            await page.waitForTimeout(120);
            const verticalScrollState = await pageScroller.evaluate((element) => ({ scrollTop: (element as HTMLElement).scrollTop, scrollHeight: (element as HTMLElement).scrollHeight, clientHeight: (element as HTMLElement).clientHeight, overflowY: getComputedStyle(element).overflowY }));
            const verticalScrollObserved = verticalScrollState.scrollTop > 0;
            await pageScroller.evaluate((element) => { (element as HTMLElement).scrollTop = 0; });
            const permissionMetricsWithScroll = { ...permissionMetrics, scrolledFirstHeaderLeft: scrolledStickyBounds.headerLeft, scrolledFirstCellLeft: scrolledStickyBounds.cellLeft, firstCellPositionAfterScroll: scrolledStickyBounds.cellPosition, firstCellLeftAfterScroll: scrolledStickyBounds.cellLeftStyle, firstCellClassAfterScroll: scrolledStickyBounds.cellClassName, testedScrollLeft: scrolledStickyBounds.scrollLeft, horizontalScrollObserved, horizontalScrollState, verticalScrollObserved, verticalScrollState };
            permissionsLayoutChecks.push({ theme, viewport: viewport.name, ...permissionMetricsWithScroll });
            expect(permissionMetricsWithScroll).toMatchObject({ found: true, horizontalScrollable: true, horizontalScrollObserved: true, firstHeaderPosition: "sticky", pageVerticalScrollable: true, verticalScrollObserved: true, wrappingTextOverflowCount: 0 });
            expect(Number(permissionMetrics.resourceColumnWidth)).toBeGreaterThanOrEqual(350);
            expect((permissionMetrics.actionColumnWidths as number[]).every((width) => width >= 143)).toBe(true);
            expect(Math.abs(Number(permissionMetricsWithScroll.scrolledFirstHeaderLeft) - 1)).toBeLessThanOrEqual(3);
            expect(Math.abs(Number(permissionMetricsWithScroll.scrolledFirstCellLeft) - 1)).toBeLessThanOrEqual(3);
            const uncheckedSwitch = page.getByTestId("permissions-matrix").locator('[role="switch"][aria-checked="false"]').first();
            await expect(uncheckedSwitch).toBeVisible();
            await uncheckedSwitch.hover();
            const switchContrast = await uncheckedSwitch.evaluate((input) => {
              const track = input.nextElementSibling as HTMLElement | null;
              const cell = input.closest("td") as HTMLElement | null;
              if (!track || !cell) return { found: false };
              const parse = (value: string) => value.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [0, 0, 0];
              const luminance = (rgb: number[]) => rgb.map((value) => { const channel = value / 255; return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4; }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
              const ratio = (a: string, b: string) => { const first = luminance(parse(a)); const second = luminance(parse(b)); return (Math.max(first, second) + .05) / (Math.min(first, second) + .05); };
              const border = getComputedStyle(track).borderTopColor;
              const row = cell.closest("tr") as HTMLElement;
              const siblingRow = (row.nextElementSibling ?? row.previousElementSibling) as HTMLElement | null;
              const normalBackground = siblingRow ? getComputedStyle(siblingRow).backgroundColor : "transparent";
              const hoverBackground = getComputedStyle(row).backgroundColor;
              return { found: true, border, normalBackground, hoverBackground, borderContrastNormal: ratio(border, normalBackground), borderContrastHover: ratio(border, hoverBackground), trackBackground: getComputedStyle(track).backgroundColor };
            });
            expect(switchContrast).toMatchObject({ found: true });
            expect(Number(switchContrast.borderContrastNormal)).toBeGreaterThanOrEqual(3);
            expect(Number(switchContrast.borderContrastHover)).toBeGreaterThanOrEqual(3);
            permissionsLayoutChecks[permissionsLayoutChecks.length - 1] = { ...permissionsLayoutChecks.at(-1), switchContrast };
          }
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
          await waitForVisualStability(page);
          const contrast = await measureContrast(page);
          const accessibilityDetails = await inspectChromiumAccessibility(page, root, cdp, viewport.name === "desktop" && (pending.id !== "permissions-grid" || locale?.code === "pt-PT"));
          await applyCaptureTheme(page, theme, pending.capability, blockedRequests);
          if (pending.id === "permissions-grid") {
            await page.getByTestId("role-permissions-page").locator(".gerit-calendar-scrollbar").evaluate((element) => { (element as HTMLElement).scrollTop = 0; });
            await page.getByTestId("permissions-matrix").locator("table").evaluate((table) => {
              let parent = table.parentElement;
              while (parent && getComputedStyle(parent).overflowX !== "auto" && getComputedStyle(parent).overflowX !== "scroll") parent = parent.parentElement;
              if (parent) (parent as HTMLElement).scrollLeft = 0;
            });
          }
          const capturedAt = new Date().toISOString();
          const before = captureEvidence.length;
          await capture(page, directory, pending.id + (locale ? "-" + locale.code : "") + "-" + theme + "-" + viewport.name, capturedScreenshots, surface, pending.capability, {
            matrixId: pending.id, locale: locale?.code ?? null, sourceCommit, sourceFingerprint, capturedAt, expectedViewport: viewport.name, expectedTheme: theme, deterministicChecks: { noHorizontalOverflow: true, contrast, ...(pending.id === "permissions-grid" ? { permissionsLayout: permissionsLayoutChecks.at(-1) } : {}) },
          });
          const evidence = captureEvidence[before];
          const resolution = evidence.resolution as { width: number; height: number };
          expect(resolution.width).toBe(viewport.width);
          expect(resolution.height).toBe(viewport.height);
          matrix.push({ matrixId: pending.id, capability: pending.capability, surface: pending.kind, route: evidence.route, locale: locale?.code ?? null, theme, viewport: viewport.name, expectedResolution: { width: viewport.width, height: viewport.height }, observedResolution: resolution, overflow: false, contrast, screenshot: evidence.path, sha256: evidence.sha256, result: "PASS" });
          accessibility.push({ matrixId: pending.id, locale: locale?.code ?? null, theme, viewport: viewport.name, ...accessibilityDetails });
          if (viewport.name === "desktop" && theme === "light") {
            Object.assign(keyboard, await inspectKeyboardAndNames(page));
          }
          if (pending.id === "permissions-grid") {
            const resourcesSurface = surfaces.resources as VisualSurface;
            const permissionsMetrics = await root.evaluate((permissionRoot) => {
              const header = permissionRoot.querySelector(".mb-5") as HTMLElement | null;
              const title = permissionRoot.querySelector("h1") as HTMLElement | null;
              const subtitle = permissionRoot.querySelector("h1 + p") as HTMLElement | null;
              const scroller = permissionRoot.querySelector(".gerit-calendar-scrollbar") as HTMLElement | null;
              if (!header || !title || !subtitle || !scroller) return { found: false };
              const rect = header.getBoundingClientRect();
              const style = getComputedStyle(header);
              return { found: true, x: rect.x, width: rect.width, height: rect.height, contentFits: title.scrollHeight <= title.clientHeight && subtitle.scrollHeight <= subtitle.clientHeight, borderRadius: style.borderRadius, boxShadow: style.boxShadow, titleSize: getComputedStyle(title).fontSize, titleWeight: getComputedStyle(title).fontWeight, subtitleSize: getComputedStyle(subtitle).fontSize, contentPaddingLeft: getComputedStyle(scroller).paddingLeft, contentPaddingRight: getComputedStyle(scroller).paddingRight };
            });
            const permissionsScreenshot = captureEvidence[captureEvidence.length - 1];
            await navigateThroughSidebar(page, reads, resourcesSurface, "resources");
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            await applyCaptureTheme(page, theme, "resources", blockedRequests);
            const resourcesRoot = page.getByTestId(resourcesSurface.root);
            await expect(resourcesRoot).toBeVisible();
            await waitForVisualStability(page);
            const resourcesMetrics = await resourcesRoot.evaluate((referenceRoot) => {
              const header = referenceRoot.querySelector(".mb-5") as HTMLElement | null;
              const title = referenceRoot.querySelector("h1") as HTMLElement | null;
              const subtitle = referenceRoot.querySelector("h1 + p") as HTMLElement | null;
              const scroller = referenceRoot.querySelector(".gerit-calendar-scrollbar") as HTMLElement | null;
              if (!header || !title || !subtitle || !scroller) return { found: false };
              const rect = header.getBoundingClientRect();
              const style = getComputedStyle(header);
              return { found: true, x: rect.x, width: rect.width, height: rect.height, contentFits: title.scrollHeight <= title.clientHeight && subtitle.scrollHeight <= subtitle.clientHeight, borderRadius: style.borderRadius, boxShadow: style.boxShadow, titleSize: getComputedStyle(title).fontSize, titleWeight: getComputedStyle(title).fontWeight, subtitleSize: getComputedStyle(subtitle).fontSize, contentPaddingLeft: getComputedStyle(scroller).paddingLeft, contentPaddingRight: getComputedStyle(scroller).paddingRight };
            });
            expect(resourcesMetrics).toMatchObject({ found: true });
            const { width: permissionsHeaderWidth, height: permissionsHeaderHeight, ...permissionsComparable } = permissionsMetrics;
            const { width: resourcesHeaderWidth, height: resourcesHeaderHeight, ...resourcesComparable } = resourcesMetrics;
            const scrollbarWidthDifference = Math.abs(Number(permissionsHeaderWidth) - Number(resourcesHeaderWidth));
            const intrinsicHeaderHeightDifference = Math.abs(Number(permissionsHeaderHeight) - Number(resourcesHeaderHeight));
            permissionsLayoutChecks.push({ theme, viewport: viewport.name, permissionComposition: permissionsMetrics, resourcesComposition: resourcesMetrics, scrollbarWidthDifference, intrinsicHeaderHeightDifference, widthDifferenceReason: "native vertical scrollbar reduces the overflowing Permissions scroll viewport", heightDifferenceReason: "content-driven heading height varies with localized text and capability actions; title and subtitle fit without clipping" });
            expect(permissionsComparable).toEqual(resourcesComparable);
            expect(scrollbarWidthDifference, "only the native vertical scrollbar may account for the header width difference").toBeLessThanOrEqual(16);
            expect(permissionsMetrics.contentFits && resourcesMetrics.contentFits, "both reference and Permissions headings must fit without clipping").toBe(true);
            const referenceShadow = String(resourcesMetrics.boxShadow);
            expect(referenceShadow === "none" || /rgba\([^)]*,\s*0\)/.test(referenceShadow), "Resources reference header must not cast a visible shadow").toBe(true);
            await capture(page, directory, `permissions-reference-resources-${locale?.code ?? "default"}-${theme}-${viewport.name}`, capturedScreenshots, resourcesSurface, "resources", { matrixId: "permissions-resources-reference", supplemental: true, locale: locale?.code ?? null, theme, viewport: viewport.name, sourceCommit, sourceFingerprint, deterministicChecks: { headingAndHeaderMetricsCaptured: true, matchedPermissionsScreenshot: permissionsScreenshot?.path ?? null } });
            const resourcesScreenshot = captureEvidence[captureEvidence.length - 1];
            resourcesLayoutComparisons.push({ locale: locale?.code ?? null, theme, viewport: viewport.name, permissions: permissionsMetrics, resources: resourcesMetrics, exactCompositionMatch: true, permissionsScreenshot: permissionsScreenshot?.path ?? null, resourcesScreenshot: resourcesScreenshot?.path ?? null });
            await navigateThroughSidebar(page, reads, surface, capability);
            await expect(page.getByTestId(surface.root)).toBeVisible();
            const roleSelect = page.getByTestId("permissions-role-select");
            await roleSelect.click();
            await page.getByRole("option", { name: selectedRoleForCapture, exact: true }).click();
            await expect(page.getByTestId("permissions-matrix").getByRole("table")).toHaveAttribute("aria-busy", "false");
            const matrixPageSize = page.getByTestId("permissions-matrix").getByTestId("hub-grid-page-size");
            await matrixPageSize.click();
            await page.getByRole("option", { name: "50", exact: true }).click();
            await expect(page.getByTestId("permissions-matrix").locator("tbody tr")).toHaveCount(48);
          }
        }
      }
      }
      if (pending.id === "permissions-grid") expect(resourcesLayoutComparisons).toHaveLength(24);
      if (pending.kind === "preferences") {
        const blockedBeforeFeedback = blockedRequests.filter((request) => request.path.includes("/user-preferences/") && !["GET", "HEAD"].includes(request.method)).length;
        const alternateAppearance = page.getByRole("radio").filter({ hasText: visualPreferenceTheme === "dark" ? /light|claro/i : /dark|escuro|oscuro/i }).first();
        await alternateAppearance.focus();
        await page.keyboard.press("Space");
        await expect.poll(() => blockedRequests.filter((request) => request.path.includes("/user-preferences/") && !["GET", "HEAD"].includes(request.method)).length).toBeGreaterThan(blockedBeforeFeedback);
        await expect(page.getByRole("alert").filter({ hasText: /não foi possível guardar|não foi possível salvar|unable to save|no se pudieron guardar/i })).toBeVisible();
        interaction = { ...interaction, blockedSaveFeedbackAnnouncedInAlert: true, screenshotCapturedBeforeFeedback: true };
      }
      const surfaceMatrix = matrix.filter((item) => item.matrixId === pending.id);
      accessibility.push({ matrixId: pending.id, ...keyboard, automatedContrastSamples: surfaceMatrix.reduce((sum, item) => sum + Number((item.contrast as { samples: number }).samples), 0), contrastViolations: surfaceMatrix.reduce((sum, item) => sum + Number((item.contrast as { belowInternalAaThreshold: number }).belowInternalAaThreshold), 0), limitations: ["Playwright ARIA snapshots and Chromium AX tree are browser accessibility semantics, not screen-reader output", "contrast calculation is an internal diagnostic, not official WCAG conformance"] });
      interactions.push({ matrixId: pending.id, ...interaction, ...(pending.id === "permissions-grid" ? { resourcesLayoutComparisons, layoutChecks: permissionsLayoutChecks } : {}), detailReadHttp: pending.kind === "detail" ? 200 : null, reachedViaSidebar: true, mutations: 0 });
    } catch (error) {
      const result = stage === "matrix" ? "FAIL" : "NOT_TESTED";
      const errorSummary = error instanceof Error ? error.message.split(/\r?\n/, 1)[0].replace(/https?:\/\/\S+/g, "<url>").replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "<email>"): "Unknown failure";
      const matcherResult = typeof error === "object" && error !== null && "matcherResult" in error
        ? (error as { matcherResult?: { actual?: unknown; expected?: unknown } }).matcherResult
        : undefined;
      const safeMatcherValue = (value: unknown) => ["number", "boolean"].includes(typeof value) || value === null ? value : undefined;
      const errorLocation = error instanceof Error ? error.stack?.match(/design-system-read-only-visual-journey\.spec\.ts:(\d+:\d+)/)?.[1] ?? null : null;
      const alertText = await page.getByRole("alert").allTextContents().catch(() => [] as string[]);
      const alertKinds = alertText.map((text) => /failed to fetch/i.test(text) ? "network-failure" : /não foi possível guardar|não foi possível salvar|unable to save|no se pudieron guardar/i.test(text) ? "blocked-save-feedback" : "other-alert");
      const alertDetails = await page.getByRole("alert").evaluateAll((elements) => elements.map((element) => ({ tag: element.tagName.toLowerCase(), testId: element.getAttribute("data-testid"), className: typeof element.className === "string" ? element.className.split(/\s+/).slice(0, 4) : [], textLength: element.textContent?.trim().length ?? 0 }))).catch(() => [] as Array<Record<string, unknown>>);
      failures.push({ matrixId: pending.id, stage, result, errorType: error instanceof Error ? error.name : "UnknownError", errorSummary, errorLocation, expected: safeMatcherValue(matcherResult?.expected), actual: safeMatcherValue(matcherResult?.actual), ...(pending.id === "permissions-grid" ? { layoutChecks: permissionsLayoutChecks } : {}), observedReads: reads.slice(-5), alertKinds, alertDetails });
      const failedViewports = pending.id === "permissions-grid" ? ["desktop", "tablet", "mobile"] as const : ["desktop", "mobile"] as const;
      for (const theme of ["light", "dark"] as const) for (const viewport of failedViewports) {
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
  const expectedCombinationCount = selectedPendingOperationalSurfaces.reduce((count, item) => count + (item.id === "permissions-grid" ? 24 : 4), 0);
  const a11yRecords = accessibility.filter((item) => Object.hasOwn(item, "ariaSnapshot"));
  const unnamedControlCount = a11yRecords.reduce((sum, item) => sum + (Array.isArray(item.unnamedControls) ? item.unnamedControls.length : 0), 0);
  const contrastViolationCount = matrix.reduce((sum, item) => sum + Number((item.contrast as { belowInternalAaThreshold: number } | undefined)?.belowInternalAaThreshold ?? 0), 0);
  const baselineReference = process.env.E2E_PALETTE_PHASE === "baseline";
  const invalidHeaderReferenceCount = a11yRecords.flatMap((item) => Array.isArray(item.tables) ? item.tables : []).reduce((sum, table) => sum + (Array.isArray(table.invalidExplicitReferences) ? table.invalidExplicitReferences.length : 0), 0);
  const userGridEvidence = a11yRecords.filter((item) => item.matrixId === "users-list");
  const userGridSelected = selectedPendingOperationalSurfaces.some((item) => item.id === "users-list");
  const userGridSnapshotPass = !userGridSelected || userGridEvidence.length === 4 && userGridEvidence.every((item) => ((item.ariaSnapshot as { roleCounts?: Record<string, number> }).roleCounts?.table ?? 0) > 0);
  const userGridHeadersPass = !userGridSelected || userGridEvidence.every((item) => Array.isArray(item.tables) && item.tables.some((table) => Number(table.headerCount) > 0 && Number(table.dataRowCount) > 0));
  const cellRowsPass = a11yRecords.flatMap((item) => Array.isArray(item.tables) ? item.tables : []).every((table) => table.allCellsUnderRows === true);
  const keyboardFocusPass = a11yRecords.length === expectedCombinationCount && a11yRecords.every((item) => (item.focus as { focusVisible?: boolean }).focusVisible === true);
  const desktopFocusRecords = a11yRecords.filter((item) => item.viewport === "desktop");
  const fullKeyboardTraversalRecords = desktopFocusRecords.filter((item) => item.matrixId !== "permissions-grid" || item.locale === "pt-PT");
  const expectedDesktopFocusRecords = selectedPendingOperationalSurfaces.length * 2;
  const keyboardOrderPass = fullKeyboardTraversalRecords.length === expectedDesktopFocusRecords && fullKeyboardTraversalRecords.every((item) => { const focus = item.focus as { focusableCountVisited?: number; focusOrderComplete?: boolean }; return focus.focusOrderComplete === true && Number(focus.focusableCountVisited) > 0; });
  const accessibilityChecksPassed = a11yRecords.length === expectedCombinationCount && unnamedControlCount === 0 && contrastViolationCount === 0 && invalidHeaderReferenceCount === 0 && userGridSnapshotPass && userGridHeadersPass && cellRowsPass && keyboardFocusPass && keyboardOrderPass;
  const allSelectedCombinationsPassed = matrix.length === expectedCombinationCount && matrix.every((item) => item.result === "PASS") && failures.length === 0 && integrityFailures.length === 0 && accessibilityChecksPassed;
  const uncaptured = matrix.filter((item) => item.result !== "PASS");
  const baselineReferenceComplete = baselineReference && matrix.length === expectedCombinationCount && matrix.every((item) => item.result === "PASS") && failures.length === 0 && integrityFailures.length === 0 && a11yRecords.length === expectedCombinationCount;
  const status = baselineReferenceComplete ? "BASELINE_REFERENCE" : allSelectedCombinationsPassed ? pendingSurfaceFilter ? "FOCUSED_PASS" : "PASS" : "FAIL";
  await cdp.detach();
  const blockedPreferences = blockedRequests.filter((request) => request.path.includes("/user-preferences/"));
  const unexpectedWrites = blockedRequests.filter((request) => !request.path.includes("/user-preferences/"));
  const report = {
    schemaVersion: 1, status, runId, sourceCommit, sourceFingerprint, generatedAtUtc: new Date().toISOString(),
    runner: "official Playwright Test Chromium headed, maximized, configured slow motion",
    loginHttp: 200, matrixCount: matrix.length, captureCount: captureEvidence.length,
    visualPointer: { observedDuringLogin: true, redColor: "#ff3b30", motion: visualPointerStyles.motion, transitionDuration: visualPointerStyles.transition, clickPulse: "gerit-e2e-click 450ms", pointerEvents: "none", ariaHidden: true },
    cleanup: { businessWritesReachedQa: false, writesBlockedBeforeNetwork: blockedRequests.length - blockedPreferences.length, preferenceWritesBlockedBeforeNetwork: blockedPreferences.length, unexpectedWrites: unexpectedWrites.length },
    accessibilityAcceptance: { complete: a11yRecords.length === expectedCombinationCount, exposedInteractiveControlsUnnamed: unnamedControlCount, internalContrastViolations: contrastViolationCount, invalidTableHeaderReferences: invalidHeaderReferenceCount, userGridSnapshotPass, userGridHeadersPass, cellRowsPass, keyboardFocusPass, keyboardOrderPass, pass: accessibilityChecksPassed },
    matrix, captures: captureEvidence, interactions, accessibility, integrity, contactSheets, failures,
  };
  await writeFile(resolve(directory, "capture-manifest.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
  await writeFile(resolve(directory, "read-only-visual-report.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
  expect(a11yRecords, "each theme and viewport combination must capture ARIA and Chromium accessibility evidence").toHaveLength(expectedCombinationCount);
  expect(a11yRecords.flatMap((item) => Array.isArray(item.unnamedControls) ? item.unnamedControls : []), "exposed interactive controls must have Chromium-computed accessible names").toEqual([]);
  if (!baselineReference) {
    expect(matrix.filter((item) => selectedPendingOperationalSurfaces.some((surface) => surface.id === item.matrixId)).reduce((sum, item) => sum + Number((item.contrast as { belowInternalAaThreshold: number }).belowInternalAaThreshold), 0), "no sampled visible text may fall below the existing internal AA contrast threshold").toBe(0);
  }
  expect(a11yRecords.flatMap((item) => Array.isArray(item.tables) ? item.tables : []).flatMap((table) => Array.isArray(table.invalidExplicitReferences) ? table.invalidExplicitReferences : []), "explicit table header references must resolve").toEqual([]);
  expect(userGridEvidence.every((item) => ((item.ariaSnapshot as { roleCounts?: Record<string, number> }).roleCounts?.table ?? 0) > 0), "Users ARIA snapshots must expose the HubGrid as a table").toBe(true);
  expect(userGridEvidence.every((item) => Array.isArray(item.tables) && item.tables.some((table) => Number(table.headerCount) > 0 && Number(table.dataRowCount) > 0)), "Users table must expose column headers and data rows").toBe(true);
  expect(a11yRecords.flatMap((item) => Array.isArray(item.tables) ? item.tables : []).every((table) => table.allCellsUnderRows === true), "data cells must remain structurally associated with table rows").toBe(true);
  if (!baselineReference) {
    expect(a11yRecords.every((item) => (item.focus as { focusVisible?: boolean }).focusVisible === true), "keyboard focus must remain visible in every theme and viewport").toBe(true);
    expect(keyboardOrderPass, "desktop Tab order must be traversed to the cycle in both themes for each selected surface").toBe(true);
  }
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
    uncaptured,
    "all selected combinations must pass",
  ).toEqual([]);
  expect(failures, "all selected surface journeys must complete").toEqual([]);
  expect(matrix).toHaveLength(expectedCombinationCount);
}

test("Varal palette auxiliary read-only screenshot matrix", async ({ page }) => {
  test.skip(process.env.E2E_PALETTE_CAPTURE_EXTRAS !== "true", "Auxiliary palette captures are opt-in for this visual experiment.");
  test.setTimeout(300_000);
  const phase = process.env.E2E_PALETTE_PHASE;
  if (phase !== "baseline" && phase !== "varal") throw new Error("E2E_PALETTE_PHASE must be baseline or varal.");
  const sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const baselineSourceCommit = execFileSync("git", ["merge-base", "HEAD", "origin/develop"], { encoding: "utf8" }).trim();
  const sourceFingerprint = execFileSync(process.execPath, ["--input-type=module", "-e", "import { computeSourceFingerprint } from './scripts/e2e/build-fingerprint.mjs'; console.log(await computeSourceFingerprint());"], { encoding: "utf8" }).trim();
  const baselineSource = phase === "baseline" ? execFileSync("git", ["show", baselineSourceCommit + ":app/globals.css"], { encoding: "utf8" }) : null;
  const extractThemeTokens = (source: string, selector: string) => {
    const match = source.match(new RegExp(selector + "\\s*\\{([\\s\\S]*?)\\n\\s*\\}", "m"));
    if (!match) throw new Error("Unable to resolve the committed baseline theme tokens.");
    return match[1];
  };
  const baselineCompatibilityCss = baselineSource
    ? `:root {${extractThemeTokens(baselineSource, ":root")} --brand: var(--primary); --brand-foreground: var(--primary-foreground); --action: var(--primary); --action-foreground: var(--primary-foreground); --action-hover: var(--primary-hover);}
      .dark {${extractThemeTokens(baselineSource, "\\.dark")} --brand: var(--primary); --brand-foreground: var(--primary-foreground); --action: var(--primary); --action-foreground: var(--primary-foreground); --action-hover: var(--primary-hover);}
      [data-testid="hub-nav-root"] { background-color: hsl(var(--card)) !important; color: hsl(var(--foreground)) !important; border-color: hsl(var(--border)) !important; }
      [data-testid="hub-nav-root"] .text-muted-foreground { color: hsl(var(--muted-foreground)) !important; }
      [data-testid="hub-nav-root"] .text-foreground { color: hsl(var(--foreground)) !important; }
      [data-testid="hub-nav-root"] [class~="text-sidebar-foreground"], [data-testid="hub-nav-root"] [class~="text-sidebar-foreground/80"] { color: hsl(var(--foreground)) !important; }
      [data-testid="desktop-sidebar"], [data-testid="mobile-menu"] { background-color: hsl(var(--card)) !important; color: hsl(var(--foreground)) !important; border-color: hsl(var(--border)) !important; }
      [data-testid="hub-menu-root"] a:hover, [data-testid="hub-menu-root"] [data-active="true"], [data-testid="hub-menu-root"] button:hover { background-color: hsl(var(--secondary)) !important; color: hsl(var(--foreground)) !important; }
      [data-testid="hub-menu-root"] .text-sidebar-primary { color: hsl(var(--primary)) !important; }
      [data-testid="hub-menu-root"] .bg-sidebar-primary { background-color: hsl(var(--primary)) !important; }
      [data-testid="user-profile-menu-root"] > button { background-color: hsl(var(--primary)) !important; color: hsl(var(--primary-foreground)) !important; }
      .dark input[role="switch"] + span span { background-color: hsl(var(--primary-foreground)) !important; }
      button.bg-action, a.bg-action, [role="button"].bg-action { background-color: hsl(var(--primary)) !important; color: hsl(var(--primary-foreground)) !important; }
      button.bg-action:hover:not(:disabled), a.bg-action:hover, [role="button"].bg-action:hover { background-color: hsl(var(--primary-hover)) !important; }`
    : null;
  const installBaselineCompatibility = async () => {
    if (!baselineCompatibilityCss) return;
    await page.evaluate((content) => {
      document.getElementById("varal-baseline-compatibility")?.remove();
      const style = document.createElement("style");
      style.id = "varal-baseline-compatibility";
      style.textContent = content;
      document.head.append(style);
    }, baselineCompatibilityCss);
  };
  const directory = resolve(".e2e-debug/varal-palette-experiment", phase);
  await mkdir(directory, { recursive: true });
  const blockedRequests: BlockedRequest[] = [];
  const reads: SafeRequest[] = [];
  const evidence: Array<Record<string, unknown>> = [];
  await installReadOnlyApiGuard(page, blockedRequests);
  observeBusinessReads(page, reads);
  await installVisualPointer(page);
  await page.addInitScript(() => { localStorage.setItem("theme", "light"); });
  await page.goto("/login/", { waitUntil: "domcontentloaded" });
  await installBaselineCompatibility();
  const loginRoot = page.getByTestId("login-screen-root");
  await expect(loginRoot).toHaveAttribute("data-hydrated", "true");
  await page.locator('input[type="email"]').evaluate((input: HTMLInputElement) => { input.value = "design.review@example.invalid"; });

  const captureAuxiliary = async (surfaceId: string, root: ReturnType<Page["getByTestId"]>, theme: "light" | "dark", viewport: { name: "desktop" | "mobile"; width: number; height: number }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(root).toBeVisible();
    await waitForVisualStability(page);
    await page.evaluate(async () => { await document.fonts.ready; await Promise.all(Array.from(document.images, image => image.decode().catch(() => undefined))); });
    if (surfaceId === "dashboard") {
      const profile = page.getByTestId("user-profile-menu-root").locator(":scope > button");
      await profile.evaluate(button => { button.textContent = "DV"; });
    }
    const path = resolve(directory, surfaceId + "-" + theme + "-" + viewport.name + ".png");
    const image = await page.screenshot({ path, fullPage: false, animations: "disabled" });
      evidence.push({ matrixId: surfaceId, capability: surfaceId, surface: surfaceId, route: safePath(new URL(page.url()).pathname), theme, viewport: viewport.name, expectedResolution: { width: viewport.width, height: viewport.height }, observedResolution: { width: image.readUInt32BE(16), height: image.readUInt32BE(20) }, sha256: createHash("sha256").update(image).digest("hex"), path: relative(process.cwd(), path).replaceAll("\\", "/") });
  };
  const viewports = [
    { name: "desktop" as const, width: 1440, height: 900 },
    { name: "mobile" as const, width: 390, height: 844 },
  ];
  for (const theme of ["light", "dark"] as const) {
    const applied = await page.locator("html").evaluate(element => element.classList.contains("dark") ? "dark" : "light");
    if (applied !== theme) await page.getByRole("button", { name: /alternar tema|toggle theme/i }).click();
    await expect.poll(() => page.locator("html").evaluate(element => element.classList.contains("dark") ? "dark" : "light")).toBe(theme);
    for (const viewport of viewports) await captureAuxiliary("login", loginRoot, theme, viewport);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  const loginResponsePromise = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname.replace(/\/$/, "") === "/api/auth/login" && !(response.status() >= 300 && response.status() < 400));
  await authenticateFromLogin(page);
  expect((await loginResponsePromise).status()).toBe(200);
  await installBaselineCompatibility();
  await expect(page.getByTestId("workspace-shell-root")).toBeVisible();
  const dashboardRoot = page.getByTestId("gerit-dashboard-home-root");
  await expect(dashboardRoot).toBeVisible();
  await expect(page.getByTestId("workspace-header-controls")).toHaveAttribute("data-preferences-hydrated", "true");
  for (const theme of ["light", "dark"] as const) {
    await applyCaptureTheme(page, theme, "actions", blockedRequests);
    for (const viewport of viewports) await captureAuxiliary("dashboard", dashboardRoot, theme, viewport);
  }

  const preferenceWrites = blockedRequests.filter(request => request.path.includes("/user-preferences/") && !["GET", "HEAD"].includes(request.method));
  const unexpectedWrites = blockedRequests.filter(request => !request.path.includes("/user-preferences/"));
  expect(unexpectedWrites, "auxiliary read-only captures must not attempt business writes").toEqual([]);
  const contactSheets = await createContactSheets(page.context(), directory, evidence);
  expect(contactSheets).toHaveLength(4);
  expect(contactSheets.every((sheet) => sheet.items === 2), "each theme and viewport contact sheet must compare Login and Dashboard").toBe(true);
  await writeFile(resolve(directory, "auxiliary-captures.json"), JSON.stringify({ phase, sourceCommit, baselineSourceCommit, paletteSource: phase === "baseline" ? "committed origin/develop color tokens with legacy component mapping" : "working-tree Varal tokens", sourceFingerprint, generatedAtUtc: new Date().toISOString(), runner: "official Playwright Test Chromium headed, maximized, configured slow motion", loginHttp: 200, matrixCount: evidence.length, captures: evidence, contactSheets, businessReads: reads, cleanup: { businessWritesReachedQa: false, preferenceWritesBlockedBeforeNetwork: preferenceWrites.length, unexpectedWrites: unexpectedWrites.length } }, null, 2) + "\n", "utf8");
  expect(evidence).toHaveLength(8);
});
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

test(completionMode ? "complete pending visual combinations read-only" : "real QA visual surface in Light and Dark at Desktop and Mobile viewports", async ({ page }) => {
  await installVisualPointer(page);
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

test("Varal interactive global navigation read-only smoke", async ({ page, browser }) => {
  test.skip(process.env.E2E_NAVIGATION_SMOKE !== "true", "Complete navigation interactions are opt-in for the palette experiment.");
  test.setTimeout(900_000);
  if (process.env.E2E_PALETTE_PHASE !== "varal") throw new Error("Interactive navigation smoke must run against the Varal palette.");

  const blockedRequests: BlockedRequest[] = [];
  const reads: SafeRequest[] = [];
  const sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const sourceFingerprint = execFileSync(process.execPath, ["--input-type=module", "-e", "import { computeSourceFingerprint } from './scripts/e2e/build-fingerprint.mjs'; console.log(await computeSourceFingerprint());"], { encoding: "utf8" }).trim();
  const runId = Date.now().toString(36) + "-" + process.pid.toString(36);
  const directory = resolve(".e2e-debug/varal-palette-experiment/navigation", sourceCommit.slice(0, 12) + "-" + runId);
  await mkdir(directory, { recursive: true });
  const evidence: Array<Record<string, unknown>> = [];
  const coverage: Array<Record<string, unknown>> = [];
  const userMenuCoverage: Array<Record<string, unknown>> = [];
  const mouseTrail: Array<Record<string, unknown>> = [];
  const lastMousePoint = new WeakMap<Page, { x: number; y: number }>();
  let screenshotIndex = 0;

  await installReadOnlyApiGuard(page, blockedRequests);
  let visualPreferenceTheme: "light" | "dark" = "light";
  const installVisualPreferenceTheme = async (target: Page) => target.route("**/api/gerit/v1/user-preferences/user/**", async (route) => {
    if (route.request().method().toUpperCase() !== "GET") {
      await route.fallback();
      return;
    }
    const response = await route.fetch();
    if (response.status() !== 200) {
      await route.fulfill({ response });
      return;
    }
    const payload = await response.json() as Record<string, unknown>;
    await route.fulfill({ response, json: { ...payload, appearance: visualPreferenceTheme } });
  });
  await installVisualPreferenceTheme(page);
  observeBusinessReads(page, reads);
  await installVisualPointer(page);
  const authenticateReadOnly = async (target: Page) => {
    try {
      await authenticateFromLogin(target);
    } catch (error) {
      for (const selector of ['input[type="email"]', 'input[type="password"]']) {
        const field = target.locator(selector);
        if (await field.count().catch(() => 0)) await field.evaluate((input) => {
          const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
          valueSetter?.call(input, "");
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.dispatchEvent(new Event("change", { bubbles: true }));
        }).catch(() => undefined);
      }
      throw error;
    }
  };
  await authenticateReadOnly(page);
  await expect(page.getByTestId("workspace-shell-root")).toBeVisible();
  await expect(page.getByTestId("workspace-header-controls")).toHaveAttribute("data-preferences-hydrated", "true");

  const safeScreenshot = async (target: Page, name: string, viewport: "desktop" | "mobile", theme: "light" | "dark") => {
    await expect(target.getByTestId("workspace-header-controls")).toHaveAttribute("data-preferences-hydrated", "true");
    const appliedTheme = await target.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light");
    expect(appliedTheme, `${name} must capture the requested ${theme} theme`).toBe(theme);
    await waitForVisualStability(target);
    const stableTheme = await target.locator("html").evaluate((element) => ({
      theme: element.classList.contains("dark") ? "dark" : "light",
      muted: getComputedStyle(element).getPropertyValue("--muted").trim().split(/\s+/).map((part) => Number.parseFloat(part)),
    }));
    expect(stableTheme.theme, `${name} theme must remain applied after visual transitions settle`).toBe(theme);
    expect(stableTheme.muted, `${name} must expose the settled ${theme} semantic palette`).toHaveLength(3);
    (theme === "dark" ? [213.91, 35.94, 25.1] : [212, 42.86, 93.14]).forEach((value, index) => {
      expect(stableTheme.muted[index], `${name} ${theme} palette token ${index + 1}`).toBeCloseTo(value, 1);
    });
    await sanitizeCaptureData(target, "users", surfaces.users);
    await target.evaluate(() => {
      const profile = document.querySelector<HTMLElement>("[data-testid='user-profile-menu-root'] > button");
      if (profile) profile.textContent = "DV";
      const displayName = document.querySelector<HTMLElement>("[data-testid='user-profile-name']");
      const displayEmail = document.querySelector<HTMLElement>("[data-testid='user-profile-email']");
      if (displayName) displayName.textContent = "Utilizador de teste";
      if (displayEmail) displayEmail.textContent = "utilizador@example.test";
    });
    const contrast = await measureContrast(target);
    expect(contrast.belowInternalAaThreshold, name + " has rendered text or icon contrast below the internal threshold: " + JSON.stringify(contrast.lowContrastSamples)).toBe(0);
    screenshotIndex += 1;
    const fileName = String(screenshotIndex).padStart(3, "0") + "-" + name.replace(/[^a-z0-9-]+/gi, "-").toLowerCase() + ".png";
    const screenshot = await target.screenshot({ path: resolve(directory, fileName), fullPage: false, animations: "disabled" });
    evidence.push({ state: name, viewport, theme, route: safePath(new URL(target.url()).pathname), contrast, screenshot: fileName, sha256: createHash("sha256").update(screenshot).digest("hex") });
    return contrast;
  };

  const moveMouseNaturally = async (target: Page, locator: ReturnType<Page["getByTestId"]>, action: "hover" | "click") => {
    const bounds = await locator.boundingBox();
    if (!bounds) throw new Error("Mouse target has no visible hit area.");
    const viewport = target.viewportSize() ?? await target.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
    const from = lastMousePoint.get(target) ?? { x: 8, y: 8 };
    const index = mouseTrail.length;
    const destination = {
      x: Math.max(2, Math.min(viewport.width - 2, bounds.x + bounds.width * (index % 2 === 0 ? 0.46 : 0.54))),
      y: Math.max(2, Math.min(viewport.height - 2, bounds.y + bounds.height * (index % 3 === 0 ? 0.46 : 0.54))),
    };
    const dx = destination.x - from.x;
    const dy = destination.y - from.y;
    const distance = Math.hypot(dx, dy);
    const steps = Math.max(6, Math.min(14, Math.ceil(distance / 90)));
    const constrainedFlyoutEntry = action === "hover" && await locator.evaluate((element) => Boolean(element.closest('[data-testid="workspace-sidebar-flyout"]'))).catch(() => false);
    const curve = constrainedFlyoutEntry ? 0 : Math.max(-48, Math.min(48, (index % 2 === 0 ? 1 : -1) * distance * 0.08));
    const control1 = constrainedFlyoutEntry
      ? { x: from.x + dx / 3, y: from.y + dy / 3 }
      : { x: from.x + dx * 0.28 - dy * 0.08, y: from.y + dy * 0.28 + curve };
    const control2 = constrainedFlyoutEntry
      ? { x: from.x + dx * 2 / 3, y: from.y + dy * 2 / 3 }
      : { x: from.x + dx * 0.72 + dy * 0.08, y: from.y + dy * 0.72 + curve * 0.35 };
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      const inverse = 1 - t;
      const x = inverse ** 3 * from.x + 3 * inverse ** 2 * t * control1.x + 3 * inverse * t ** 2 * control2.x + t ** 3 * destination.x;
      const y = inverse ** 3 * from.y + 3 * inverse ** 2 * t * control1.y + 3 * inverse * t ** 2 * control2.y + t ** 3 * destination.y;
      await target.mouse.move(
        Math.max(1, Math.min(viewport.width - 1, x)),
        Math.max(1, Math.min(viewport.height - 1, y)),
      );
    }
    lastMousePoint.set(target, destination);
    await target.waitForTimeout(32);
    const pointer = target.locator("#gerit-e2e-pointer");
    await expect(pointer).toHaveClass(/visible/);
    const pointerMotion = await pointer.evaluate((element) => ({
      transition: getComputedStyle(element).transitionDuration,
      pointerEvents: getComputedStyle(element).pointerEvents,
      ariaHidden: element.getAttribute("aria-hidden"),
      motion: element.getAttribute("data-motion"),
    }));
    expect(pointerMotion).toMatchObject({ transition: expect.stringContaining("0.08s"), pointerEvents: "none", ariaHidden: "true", motion: "request-animation-frame-damped" });
    const identity = await locator.evaluate((element) => ({
      testId: element.getAttribute("data-testid"),
      role: element.getAttribute("role") ?? element.tagName.toLowerCase(),
    })).catch(() => ({ testId: null, role: "detached-target" }));
    mouseTrail.push({ action, route: safePath(new URL(target.url()).pathname), ...identity, from, to: destination, steps, durationMs: steps * 30 + 32, pointerVisible: true, pointerMotion: pointerMotion.motion, pointerTransition: pointerMotion.transition });
  };

  const humanClick = async (target: Page, locator: ReturnType<Page["getByTestId"]>) => {
    await expect(locator).toBeVisible();
    await moveMouseNaturally(target, locator, "click");
    await target.mouse.down();
    await expect(target.locator("#gerit-e2e-pointer")).toHaveClass(/clicked/);
    await target.waitForTimeout(65);
    await target.mouse.up();
    await target.waitForTimeout(90);
  };

  const humanHover = async (target: Page, locator: ReturnType<Page["getByTestId"]>) => {
    await expect(locator).toBeVisible();
    await moveMouseNaturally(target, locator, "hover");
  };

  const inventoryFor = async (container: ReturnType<Page["getByTestId"]>) => container.evaluate((nav) =>
    Array.from(nav.querySelectorAll<HTMLButtonElement>("button[data-sidebar-section][aria-controls]")).map((trigger) => {
      const key = trigger.dataset.sidebarSection ?? "";
      const sectionContent = document.getElementById(trigger.getAttribute("aria-controls") ?? "");
      return {
        key,
        title: trigger.innerText.trim(),
        items: Array.from(sectionContent?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? []).map((link) => ({
          label: link.innerText.trim(),
          href: link.getAttribute("href") ?? "",
          disabled: link.getAttribute("aria-disabled") === "true" || link.hasAttribute("disabled"),
        })),
      };
    }),
  );
  const inventorySignature = (inventory: Array<{ key: string; items: Array<{ href: string }> }>) => JSON.stringify(
    inventory.map((section) => [section.key, section.items.map((item) => item.href).sort()]).sort(([left], [right]) => String(left).localeCompare(String(right))),
  );

  const routeOutcome = async (target: Page) => {
    const main = target.locator("main");
    if (!(await main.count()) || !(await main.isVisible())) return "NOT_IMPLEMENTED";
    const text = (await main.innerText()).toLocaleLowerCase();
    if (/page not found|not found|página não encontrada|página inexistente|404/.test(text)) return "NOT_IMPLEMENTED";
    if (/not authorized|unauthorized|sem autorização|sem permissões|acesso negado|forbidden/.test(text)) return "NOT_AUTHORIZED";
    return text.trim().length > 0 ? "PASS" : "FAIL";
  };

  const clickRoute = async (target: Page, href: string, item: { key: string; label: string; disabled?: boolean }, section: { key: string; title: string }, theme: "light" | "dark", mode: string, viewport: "desktop" | "mobile", useTouch: boolean, targetBlockedRequests: BlockedRequest[] = blockedRequests) => {
    const normalizedPath = (value: string) => new URL(value, "http://127.0.0.1:3100").pathname.replace(/\/+$/, "") || "/";
    let container: ReturnType<Page["getByTestId"]>;
    let link: ReturnType<Page["getByRole"]>;

    if (viewport === "mobile") {
      const menu = target.getByTestId("mobile-menu");
      if (!(await menu.isVisible())) {
        const hamburger = target.getByTestId("hamburger-menu");
        if (useTouch) {
          await hamburger.tap();
      } else await humanClick(target, hamburger);
      }
      await expect(menu).toBeVisible();
      container = menu;
    } else {
      container = target.getByTestId("desktop-sidebar");
    }

    const sectionToggle = container.locator(`[data-sidebar-section="${section.key}"]`);
    if (viewport === "mobile") {
      if (await sectionToggle.getAttribute("aria-expanded") !== "true") {
        if (useTouch) {
          await sectionToggle.tap();
        } else await humanClick(target, sectionToggle);
      }
      const contentId = await sectionToggle.getAttribute("aria-controls");
      const content = container.locator(`[id="${contentId}"]`);
      link = content.getByRole("link", { name: item.label, exact: true });
    } else if (mode === "collapsed") {
      const trigger = container.locator(`[data-sidebar-section-trigger="${section.key}"]`);
      await humanHover(target, trigger);
      const flyout = target.getByTestId("workspace-sidebar-flyout");
      await expect(flyout).toBeVisible();
      const flyoutLink = flyout.getByRole("link", { name: item.label, exact: true });
      await expect(flyoutLink).toBeVisible();
      await humanHover(target, flyoutLink);
      await expect(target.getByRole("tooltip")).toHaveCount(0);
      link = flyoutLink;
    } else {
      const contentId = await sectionToggle.getAttribute("aria-controls");
      if (await sectionToggle.getAttribute("aria-expanded") !== "true") await humanClick(target, sectionToggle);
      const content = container.locator(`[id="${contentId}"]`);
      link = content.getByRole("link", { name: item.label, exact: true });
      await humanHover(target, link);
    }

    await expect(link).toBeVisible();
    const targetHref = await link.getAttribute("href");
    if (!targetHref || normalizedPath(targetHref) !== normalizedPath(href)) throw new Error("Navigation inventory href changed before the link was selected.");
    if (item.disabled) {
      const contrast = await safeScreenshot(target, `${viewport}-${theme}-${mode}-${section.key}-${item.key}-disabled`, viewport, theme);
      coverage.push({ viewport, theme, sidebar: mode, section: section.title, option: item.label, href: safePath(normalizedPath(href)), outcome: "NOT_APPLICABLE", reason: "navigation option is disabled in the authenticated UI", ariaDisabled: true, contrast: { minimumRatio: contrast.minimumRatio, violations: contrast.belowInternalAaThreshold }, evidence: evidence[evidence.length - 1]?.screenshot });
      if (viewport === "mobile") {
        const closeButton = target.getByTestId("close-mobile-menu");
        await closeButton.tap();
      }
      return "NOT_APPLICABLE";
    }
    const previousPath = normalizedPath(new URL(target.url()).pathname);
    if (useTouch) {
      await link.tap();
    } else await humanClick(target, link);
    await expect(target).toHaveURL((url) => normalizedPath(url.pathname) === normalizedPath(href));
    // The App Router updates location before the destination has committed its shell.
    await target.waitForTimeout(75);
    const isTeamsRoot = normalizedPath(href) === "/teams";
    if (isTeamsRoot) {
      await expect(target.getByTestId("teams-page-root"), "the existing Teams capability must finish rendering before navigation classification").toBeVisible({ timeout: 15_000 });
    }
    if (viewport === "mobile") {
      const mobileMenu = target.getByTestId("mobile-menu");
      if (previousPath === normalizedPath(href) && await mobileMenu.isVisible()) await target.getByTestId("close-mobile-menu").tap();
      await expect(mobileMenu).toBeHidden();
    }
    const shell = target.getByTestId("workspace-shell-root");
    const shellVisible = await shell.isVisible().catch(() => false);
    let outcome = isTeamsRoot ? "PASS" : shellVisible ? await routeOutcome(target) : "NOT_IMPLEMENTED";
    if (outcome === "PASS") await expect(shell).toBeVisible();
    expect(outcome).not.toBe("FAIL");
    if (outcome === "NOT_IMPLEMENTED") {
      if (!shellVisible) {
        await target.goBack();
        await expect(target).toHaveURL((url) => normalizedPath(url.pathname) === previousPath);
        await expect(target.getByTestId("workspace-shell-root")).toBeVisible();
      }
      if (viewport === "mobile") {
        const mobileMenu = target.getByTestId("mobile-menu");
        if (await mobileMenu.isVisible()) await target.getByTestId("close-mobile-menu").tap();
        await expect(mobileMenu).toBeHidden();
      }
      await setThemeAndVerify(target, theme, viewport, targetBlockedRequests, false);
    } else {
      await setThemeAndVerify(target, theme, viewport, targetBlockedRequests, false);
    }
    const contrast = await safeScreenshot(target, `${viewport}-${theme}-${mode}-${section.key}-${item.key}`, viewport, theme);
    const screenshot = evidence[evidence.length - 1]?.screenshot;
    coverage.push({ viewport, theme, sidebar: mode, section: section.title, option: item.label, href: safePath(normalizedPath(href)), outcome, reason: outcome === "NOT_IMPLEMENTED" ? "route does not render the authenticated workspace shell or a supported page" : null, ariaDisabled: item.disabled, contrast: { minimumRatio: contrast.minimumRatio, violations: contrast.belowInternalAaThreshold }, evidence: screenshot });
    return outcome;
  };

  const ensureDesktopExpanded = async (target: Page) => {
    await target.setViewportSize({ width: 1440, height: 900 });
    const sidebar = target.getByTestId("desktop-sidebar");
    await expect(sidebar).toBeVisible();
    if (await target.getByTestId("workspace-shell-root").getAttribute("data-collapsed") === "true") await humanClick(target, target.getByTestId("toggle-sidebar"));
    await expect(target.getByTestId("workspace-shell-root")).toHaveAttribute("data-collapsed", "false");
    return sidebar;
  };

  const runDesktopNavigation = async (target: Page, theme: "light" | "dark", mode: "expanded" | "collapsed") => {
    await target.setViewportSize({ width: 1440, height: 900 });
    const sidebar = target.getByTestId("desktop-sidebar");
    await expect(sidebar).toBeVisible();
    const shell = target.getByTestId("workspace-shell-root");
    const wantsCollapsed = mode === "collapsed";
    if ((await shell.getAttribute("data-collapsed")) !== String(wantsCollapsed)) await humanClick(target, target.getByTestId("toggle-sidebar"));
    await expect(shell).toHaveAttribute("data-collapsed", String(wantsCollapsed));
    if (mode === "expanded") {
      const logoLink = target.locator('[data-testid="hub-nav-root"] a[aria-label]').first();
      await expect(logoLink).toBeVisible();
      await humanHover(target, logoLink);
      const logoHoverStyle = await logoLink.evaluate((element) => ({ backgroundColor: getComputedStyle(element).backgroundColor, foregroundColor: getComputedStyle(element).color }));
      coverage.push({ viewport: "desktop", theme, interaction: "logo-hover", result: "PASS", ...logoHoverStyle });
      await safeScreenshot(target, `desktop-${theme}-logo-hover`, "desktop", theme);
    }
    const pointerBlockedBefore = blockedRequests.length;
    const pointerTrack = await target.getByTestId("hub-nav-root").evaluate((header) => {
      const bounds = header.getBoundingClientRect();
      const y = Math.round(bounds.top + bounds.height / 2);
      const points: number[] = [];
      for (let x = Math.ceil(bounds.left + 8); x < bounds.right - 8; x += 6) {
        const hit = document.elementFromPoint(x, y);
        if (hit && header.contains(hit) && !hit.closest("a,button,input,select,textarea,[role='button'],[role='combobox']")) points.push(x);
      }
      return points.length >= 2 ? { startX: points[0], endX: points[points.length - 1], y } : null;
    });
    if (pointerTrack) {
      await target.mouse.move(pointerTrack.startX, pointerTrack.y, { steps: 4 });
      await target.mouse.down();
      await target.mouse.move(pointerTrack.endX, pointerTrack.y, { steps: 12 });
      await target.mouse.up();
      await target.evaluate(() => window.getSelection()?.removeAllRanges());
      coverage.push({ viewport: "desktop", theme, sidebar: mode, interaction: "mouse-sweep-and-drag", result: "PASS", target: "non-interactive header background", businessWrites: 0 });
    } else {
      coverage.push({ viewport: "desktop", theme, sidebar: mode, interaction: "mouse-sweep-and-drag", result: "NOT_APPLICABLE", reason: "header had fewer than two safe non-interactive pointer coordinates", businessWrites: 0 });
    }
    expect(blockedRequests.slice(pointerBlockedBefore).filter((request) => !request.path.includes("/user-preferences/")), "pointer movement and safe header dragging must not attempt business writes").toEqual([]);
    let inventory = await inventoryFor(sidebar);
    if (mode === "collapsed") {
      const sectionTriggers = sidebar.locator("button[data-sidebar-section-trigger]");
      inventory = [];
      for (const trigger of await sectionTriggers.all()) {
        const key = await trigger.getAttribute("data-sidebar-section-trigger") ?? "";
        const title = await trigger.getAttribute("aria-label") ?? (await trigger.innerText()).trim();
        await humanHover(target, trigger);
        const flyout = target.getByTestId("workspace-sidebar-flyout");
        await expect(flyout).toBeVisible();
        const items = await flyout.locator("a[href]").evaluateAll((links) => links.map((link) => ({
          label: (link as HTMLElement).innerText.trim(),
          href: link.getAttribute("href") ?? "",
          disabled: link.getAttribute("aria-disabled") === "true" || link.hasAttribute("disabled"),
        })));
        inventory.push({ key, title, items });
      }
    }
    for (const section of inventory) {
      if (mode === "expanded") {
        const toggle = sidebar.locator(`[data-sidebar-section="${section.key}"]`);
        await humanHover(target, toggle);
        if (await toggle.getAttribute("aria-expanded") !== "true") await humanClick(target, toggle);
        const contentId = await toggle.getAttribute("aria-controls");
        await expect(sidebar.locator(`[id="${contentId}"]`)).toBeVisible();
        await safeScreenshot(target, `desktop-${theme}-expanded-section-${section.key}`, "desktop", theme);
        for (const [index, item] of section.items.entries()) {
          if (await toggle.getAttribute("aria-expanded") !== "true") await humanClick(target, toggle);
          const currentContentId = await toggle.getAttribute("aria-controls");
          const sectionContent = sidebar.locator(`[id="${currentContentId}"]`);
          const link = sectionContent.getByRole("link", { name: item.label, exact: true });
          await expect(link).toBeVisible();
          await humanHover(target, link);
          await safeScreenshot(target, `desktop-${theme}-expanded-option-hover-${section.key}-${index}`, "desktop", theme);
          await clickRoute(target, item.href, { ...item, key: section.key + "-" + index }, section, theme, mode, "desktop", false);
        }
        if (await toggle.getAttribute("aria-expanded") === "true") await humanClick(target, toggle);
      } else {
        const trigger = sidebar.locator(`[data-sidebar-section-trigger="${section.key}"]`);
        await expect(trigger).toBeVisible();
        await target.evaluate(() => {
          const aside = document.querySelector<HTMLElement>('[data-testid="desktop-sidebar"]');
          if (!aside || aside.dataset.e2eMouseLeaveWatch === "installed") return;
          aside.dataset.e2eMouseLeaveWatch = "installed";
          aside.dataset.e2eMouseLeaveCount = "0";
          aside.addEventListener("mouseleave", () => { aside.dataset.e2eMouseLeaveCount = String(Number(aside.dataset.e2eMouseLeaveCount ?? 0) + 1); });
        });
        await humanHover(target, trigger);
        await expect(trigger, `hovering collapsed section ${section.key} must expand its navigation trigger`).toHaveAttribute("aria-expanded", "true");
        await expect(target.getByTestId("workspace-shell-root"), `hover state must be retained for ${section.key}`).toHaveAttribute("data-hovered-section", section.key);
        const flyout = target.getByTestId("workspace-sidebar-flyout");
        try {
          await expect(flyout).toBeVisible();
        } catch {
          const state = await target.evaluate((key) => {
            const root = document.querySelector<HTMLElement>('[data-testid="workspace-shell-root"]');
            const button = document.querySelector<HTMLButtonElement>(`[data-sidebar-section-trigger="${key}"]`);
            const aside = document.querySelector<HTMLElement>('[data-testid="desktop-sidebar"]');
            return { collapsed: root?.getAttribute("data-collapsed"), expanded: button?.getAttribute("aria-expanded"), controlledPanelExists: Boolean(button?.getAttribute("aria-controls") && document.getElementById(button.getAttribute("aria-controls")!)), flyoutCount: document.querySelectorAll('[data-testid="workspace-sidebar-flyout"]').length, asideMouseLeaveCount: aside?.dataset.e2eMouseLeaveCount };
          }, section.key);
          console.log("[E2E] collapsed hover diagnostics: " + JSON.stringify(state));
          throw new Error(`Collapsed hover panel failed for ${section.key}: ${JSON.stringify(state)}`);
        }
        await expect(target.getByRole("tooltip")).toHaveCount(0);
        await safeScreenshot(target, `desktop-${theme}-collapsed-hover-section-${section.key}`, "desktop", theme);
        for (const [index, item] of section.items.entries()) {
          await humanHover(target, trigger);
          await expect(flyout).toBeVisible();
          await expect(trigger).toHaveAttribute("aria-expanded", "true");
          await expect(target.getByTestId("workspace-shell-root")).toHaveAttribute("data-hovered-section", section.key);
          const link = flyout.locator(`a[href="${item.href}"]`);
          await expect(link).toBeVisible();
          await expect(link).toContainText(item.label);
          await humanHover(target, link);
          await expect(flyout).toBeVisible();
          await safeScreenshot(target, `desktop-${theme}-collapsed-option-hover-${section.key}-${index}`, "desktop", theme);
          await clickRoute(target, item.href, { ...item, key: section.key + "-" + index }, section, theme, mode, "desktop", false);
        }
        await target.mouse.move(1100, 850);
        await expect(target.getByTestId("workspace-sidebar-flyout")).toHaveCount(0);
      }
    }

    if (mode === "expanded") {
      if (await target.getByTestId("workspace-shell-root").getAttribute("data-collapsed") !== "true") await humanClick(target, target.getByTestId("toggle-sidebar"));
      await expect(target.getByTestId("workspace-shell-root")).toHaveAttribute("data-collapsed", "true");
    } else {
      const trigger = sidebar.locator('[data-sidebar-section-trigger="clients"]');
      await humanClick(target, trigger);
      await expect(trigger, "clicking a collapsed section must pin its submenu open").toHaveAttribute("aria-expanded", "true");
      await expect(shell, "clicking a collapsed section must persist its pinned navigation state").toHaveAttribute("data-pinned-section", "clients");
      await expect(target.getByTestId("workspace-sidebar-flyout")).toBeVisible();
      await target.keyboard.press("Escape");
      await expect(target.getByTestId("workspace-sidebar-flyout")).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await target.getByTestId("toggle-sidebar").focus();
      await trigger.focus();
      await expect(target.getByTestId("workspace-sidebar-flyout")).toBeVisible();
      await target.keyboard.press("ArrowRight");
      await expect(target.getByTestId("workspace-sidebar-flyout").getByRole("link").first()).toBeFocused();
      await target.keyboard.press("Escape");
      await expect(target.getByTestId("workspace-sidebar-flyout")).toHaveCount(0);
      if (await target.getByTestId("workspace-shell-root").getAttribute("data-collapsed") === "true") await humanClick(target, target.getByTestId("toggle-sidebar"));
      await expect(target.getByTestId("workspace-shell-root")).toHaveAttribute("data-collapsed", "false");
    }
    return inventory;
  };

  const testHeaderAndProfileMenu = async (target: Page, theme: "light" | "dark", viewport: "desktop" | "mobile", useTouch: boolean, targetBlockedRequests: BlockedRequest[] = blockedRequests) => {
    const dismissInteractionToasts = async () => {
      const closeButtons = target.locator("[toast-close]");
      for (const closeButton of await closeButtons.all()) {
        if (await closeButton.isVisible()) await closeButton.evaluate((button) => (button as HTMLButtonElement).click());
      }
      await expect(closeButtons, "interaction feedback must be dismissed before the next navigation target").toHaveCount(0);
    };
    await setThemeAndVerify(target, theme, viewport, targetBlockedRequests, false);
    const themeToggle = target.getByTestId("theme-toggle");
    const language = target.getByTestId("workspace-language-select");
    await expect(themeToggle).toBeVisible();
    await expect(language).toBeVisible();
    if (!useTouch) {
      await humanHover(target, themeToggle);
      await safeScreenshot(target, `${viewport}-${theme}-theme-toggle-hover`, viewport, theme);
    }
    await themeToggle.focus();
    await safeScreenshot(target, `${viewport}-${theme}-theme-toggle-focus`, viewport, theme);
    if (useTouch) {
      await language.tap();
    } else await humanClick(target, language);
    await expect(target.getByRole("option").first()).toBeVisible();
    await safeScreenshot(target, `${viewport}-${theme}-language-options-open`, viewport, theme);
    await target.keyboard.press("Escape");

    const profileRoot = target.getByTestId("user-profile-menu-root");
    const trigger = profileRoot.locator(":scope > button");
    if (!useTouch) {
      await humanHover(target, trigger);
      await safeScreenshot(target, `${viewport}-${theme}-profile-trigger-hover`, viewport, theme);
    }
    if (useTouch) {
      await trigger.tap();
    } else await humanClick(target, trigger);
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(target.getByTestId("user-profile-name")).toBeVisible();
    await expect(target.getByTestId("user-profile-email")).toBeVisible();
    const optionActions = await profileRoot.locator("[data-profile-action]").evaluateAll((buttons) => buttons.map((button) => ({ action: (button as HTMLElement).dataset.profileAction ?? "", label: (button as HTMLElement).innerText.trim() })));
    expect(optionActions.length).toBeGreaterThan(0);
    expect(optionActions.every((option) => ["profile", "preferences", "signout"].includes(option.action))).toBe(true);
    await safeScreenshot(target, `${viewport}-${theme}-profile-menu-open`, viewport, theme);
    for (const option of optionActions) userMenuCoverage.push({ viewport, theme, action: option.action, label: option.label, status: option.action === "signout" && !(viewport === "desktop" && theme === "light") ? "NOT_APPLICABLE" : "NOT_TESTED", expected: option.action === "preferences" ? "open preferences page" : option.action === "profile" ? "show profile feedback" : "end authenticated session", reason: option.action === "signout" ? "session-ending action is executed once after every other scenario" : "awaiting action result", evidence: `${viewport}-${theme}-profile-menu-open` });

    for (const option of optionActions.filter((candidate) => candidate.action !== "signout")) {
      const button = profileRoot.locator(`[data-profile-action="${option.action}"]`);
      if (!useTouch) {
        await humanHover(target, button);
        await safeScreenshot(target, `${viewport}-${theme}-profile-${option.action}-hover`, viewport, theme);
      }
      await button.focus();
      await safeScreenshot(target, `${viewport}-${theme}-profile-${option.action}-focus`, viewport, theme);
      if (option.action === "profile") {
        const currentPath = new URL(target.url()).pathname;
        if (useTouch) {
          await button.tap();
        } else await humanClick(target, button);
        await expect(trigger).toHaveAttribute("aria-expanded", "false");
        await expect(target).toHaveURL((url) => url.pathname === currentPath);
        await expect(target.locator('[role="status"][data-state="open"]').filter({ hasText: option.label })).toBeVisible();
        const screenshot = `${viewport}-${theme}-profile-action-result`;
        await safeScreenshot(target, screenshot, viewport, theme);
        const record = [...userMenuCoverage].reverse().find((entry) => entry.viewport === viewport && entry.theme === theme && entry.action === option.action);
        if (record) Object.assign(record, { status: "PASS", observed: "profile feedback toast", reason: null, evidence: screenshot });
        const toastClose = target.locator("[toast-close]").first();
        if (await toastClose.count()) {
          if (useTouch) await toastClose.tap();
          else await humanClick(target, toastClose);
        }
        await dismissInteractionToasts();
        if (useTouch) {
          const box = await trigger.boundingBox();
          if (!box) throw new Error("User menu trigger has no visible hit target after profile action.");
          await trigger.tap();
        } else await humanClick(target, trigger);
        await expect(trigger).toHaveAttribute("aria-expanded", "true");
      } else if (option.action === "preferences") {
        if (useTouch) {
          await button.tap();
        } else await humanClick(target, button);
        await expect(target).toHaveURL((url) => url.pathname.replace(/\/+$/, "") === "/preferences");
        await expect(target.getByTestId("user-preferences-page-root")).toBeVisible();
        await setThemeAndVerify(target, theme, viewport, targetBlockedRequests, false);
        const screenshot = `${viewport}-${theme}-profile-preferences-page`;
        await safeScreenshot(target, screenshot, viewport, theme);
        const record = [...userMenuCoverage].reverse().find((entry) => entry.viewport === viewport && entry.theme === theme && entry.action === option.action);
        if (record) Object.assign(record, { status: "PASS", observed: "preferences route and page root visible", reason: null, evidence: screenshot });
        if (viewport === "mobile") {
          await dismissInteractionToasts();
          const hamburger = target.getByTestId("hamburger-menu");
          await hamburger.tap();
          const operations = target.getByTestId("mobile-menu").locator('[data-sidebar-section="operations"]');
          if (await operations.getAttribute("aria-expanded") !== "true") {
            await operations.tap();
          }
          const content = target.getByTestId("mobile-menu").locator(`[id="${await operations.getAttribute("aria-controls")}"]`);
          const dashboardLink = content.getByRole("link", { name: /dashboard|painel/i }).first();
          await dashboardLink.tap();
        } else {
          const sidebar = await ensureDesktopExpanded(target);
          const operations = sidebar.locator('[data-sidebar-section="operations"]');
          if (await operations.getAttribute("aria-expanded") !== "true") await humanClick(target, operations);
          const content = sidebar.locator(`[id="${await operations.getAttribute("aria-controls")}"]`);
          await humanClick(target, content.getByRole("link", { name: /dashboard|painel/i }).first());
        }
        await expect(target).toHaveURL((url) => url.pathname.replace(/\/+$/, "") === "/dashboards");
        if (viewport === "mobile") await expect(target.getByTestId("mobile-menu")).toBeHidden();
        await setThemeAndVerify(target, theme, viewport, targetBlockedRequests, false);
        const reopenedTrigger = target.getByTestId("user-profile-menu-root").locator(":scope > button");
        if (useTouch) {
          await reopenedTrigger.tap();
        } else await humanClick(target, reopenedTrigger);
        await expect(reopenedTrigger).toHaveAttribute("aria-expanded", "true");
      }
    }

    const languageTrigger = target.getByTestId("workspace-language-select");
    if (useTouch) {
      await languageTrigger.tap();
    } else await humanClick(target, languageTrigger);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await target.keyboard.press("Escape");
    if (useTouch) {
      await trigger.tap();
    } else await humanClick(target, trigger);
    const firstOption = profileRoot.locator("[data-profile-action]").first();
    await firstOption.focus();
    await target.keyboard.press("Escape");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();
  };

  const testDatePicker = async (target: Page, theme: "light" | "dark", viewport: "desktop" | "mobile", useTouch: boolean, targetBlockedRequests: BlockedRequest[] = blockedRequests) => {
    await setThemeAndVerify(target, theme, viewport, targetBlockedRequests, false);
    const dashboard = target.getByTestId("gerit-dashboard-home-root");
    await expect(dashboard).toBeVisible();
    const dateButton = dashboard.locator("button[aria-expanded]").filter({ hasText: /\d{1,2}\/\d{1,2}\/\d{4}/ }).first();
    if (useTouch) {
      const box = await dateButton.boundingBox();
      if (!box) throw new Error("Date picker trigger has no visible hit target.");
      await dateButton.tap();
    } else await humanClick(target, dateButton);
    await expect(dateButton).toHaveAttribute("aria-expanded", "true");
    const picker = dashboard.locator('div[class*="absolute"][class*="top-11"]');
    await expect(picker).toBeVisible();
    const dateRange = await dateButton.innerText();
    expect(dateRange).toMatch(/\d{1,2}\/\d{1,2}\/\d{4}/);
    const startDay = Number(dateRange.match(/(\d{1,2})\/\d{1,2}\/\d{4}/)?.[1]);
    const endDay = Number(dateRange.match(/-\s*(\d{1,2})\/\d{1,2}\/\d{4}/)?.[1]);
    for (const day of [startDay, endDay]) {
      const selectedDay = picker.locator("button.bg-brand").filter({ hasText: new RegExp("^\\s*" + day + "\\s*$") }).first();
      await expect(selectedDay, `date endpoint ${day} must use the selected Varal foreground/background pair`).toBeVisible();
      await humanHover(target, selectedDay);
      await selectedDay.focus();
    }
    await safeScreenshot(target, `${viewport}-${theme}-datepicker-open-selected-range`, viewport, theme);
    await target.keyboard.press("Escape");
  };

  const setThemeAndVerify = async (target: Page, theme: "light" | "dark", viewport: "desktop" | "mobile" = "desktop", targetBlockedRequests: BlockedRequest[] = blockedRequests, captureEvidence = true) => {
    visualPreferenceTheme = theme;
    const headerControls = target.getByTestId("workspace-header-controls");
    await expect(headerControls).toHaveAttribute("data-preferences-hydrated", "true");
    const appliedTheme = await target.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light");
    if (appliedTheme !== theme) {
      const blockedBefore = targetBlockedRequests.length;
      const toggle = target.getByTestId("theme-toggle");
      await expect(toggle).toBeEnabled();
      if (viewport === "mobile") {
        await toggle.tap();
      } else await humanClick(target, toggle);
      await expect.poll(() => target.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light")).toBe(theme);
      if (targetBlockedRequests.length > blockedBefore) {
        const toastCloses = target.locator("[toast-close]");
        const expectedFailure = target.getByRole("alert").filter({ hasText: /não foi possível guardar|não foi possível salvar|unable to save|no se pudieron guardar/i });
        await expect(expectedFailure.locator("[toast-close]").first()).toBeVisible();
        for (const closeButton of await expectedFailure.locator("[toast-close]").all()) await closeButton.evaluate((button) => (button as HTMLButtonElement).click());
        await expect(toastCloses).toHaveCount(0);
      }
    }
    await expect.poll(() => target.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light")).toBe(theme);
    if (captureEvidence) await safeScreenshot(target, `${viewport}-${theme}-header-theme-applied`, viewport, theme);
  };

  await setThemeAndVerify(page, "light");
  const expandedInventory = await runDesktopNavigation(page, "light", "expanded");
  const collapsedLightInventory = await runDesktopNavigation(page, "light", "collapsed");
  expect(inventorySignature(collapsedLightInventory)).toBe(inventorySignature(expandedInventory));
  await testHeaderAndProfileMenu(page, "light", "desktop", false);
  const sidebar = await ensureDesktopExpanded(page);
  const operations = sidebar.locator('[data-sidebar-section="operations"]');
  if (await operations.getAttribute("aria-expanded") !== "true") await humanClick(page, operations);
  const operationsContent = sidebar.locator(`[id="${await operations.getAttribute("aria-controls")}"]`);
  await humanClick(page, operationsContent.getByRole("link", { name: /dashboard|painel/i }).first());
  await expect(page).toHaveURL((url) => url.pathname.replace(/\/+$/, "") === "/dashboards");
  await testDatePicker(page, "light", "desktop", false);

  const mobileContext = await browser.newContext({ baseURL: "http://127.0.0.1:3100", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  let mobileRouteItemCount = 0;
  try {
    const mobilePage = await mobileContext.newPage();
    await installVisualPointer(mobilePage);
    const mobileBlockedRequests: BlockedRequest[] = [];
    const mobileReads: SafeRequest[] = [];
    await installReadOnlyApiGuard(mobilePage, mobileBlockedRequests);
    await installVisualPreferenceTheme(mobilePage);
    observeBusinessReads(mobilePage, mobileReads);
    await authenticateReadOnly(mobilePage);
    await expect(mobilePage.getByTestId("workspace-header-controls")).toHaveAttribute("data-preferences-hydrated", "true");
    await setThemeAndVerify(mobilePage, "light", "mobile", mobileBlockedRequests);

    const inventoryTrigger = mobilePage.getByTestId("hamburger-menu");
    await inventoryTrigger.tap();
    const mobileMenu = mobilePage.getByTestId("mobile-menu");
    await expect(mobileMenu).toBeVisible();
    const mobileInventory = await inventoryFor(mobileMenu);
    expect(inventorySignature(mobileInventory)).toBe(inventorySignature(expandedInventory));
    mobileRouteItemCount = mobileInventory.reduce((count, section) => count + section.items.length, 0);
    const closeInventoryButton = mobilePage.getByTestId("close-mobile-menu");
    await closeInventoryButton.tap();
    await expect(mobileMenu).toBeHidden();
    for (const theme of ["light", "dark"] as const) {
      if (theme === "dark") await setThemeAndVerify(mobilePage, "dark", "mobile", mobileBlockedRequests);
      for (const section of mobileInventory) {
        const existingMenu = mobilePage.getByTestId("mobile-menu");
        if (await existingMenu.isVisible()) await mobilePage.getByTestId("close-mobile-menu").tap();
        await expect(existingMenu).toBeHidden();
        await setThemeAndVerify(mobilePage, theme, "mobile", mobileBlockedRequests, false);
        const transientToastCloseButtons = await mobilePage.locator("[toast-close]").all();
        for (const closeButton of transientToastCloseButtons) {
          if (await closeButton.isVisible()) await closeButton.tap();
        }
        await expect(mobilePage.locator("[toast-close]")).toHaveCount(0);
        const menu = mobilePage.getByTestId("mobile-menu");
        const hamburger = mobilePage.getByTestId("hamburger-menu");
        await hamburger.tap();
        await expect(menu).toBeVisible();
        const sectionToggle = menu.locator(`[data-sidebar-section="${section.key}"]`);
        if (await sectionToggle.getAttribute("aria-expanded") !== "true") {
          await sectionToggle.tap();
        }
        await safeScreenshot(mobilePage, `mobile-${theme}-expanded-section-${section.key}`, "mobile", theme);
        for (const item of section.items) {
          await clickRoute(mobilePage, item.href, { ...item, key: section.key + "-" + item.label }, section, theme, "expanded", "mobile", true, mobileBlockedRequests);
          await expect(menu).toBeHidden();
        }
      }
      await testHeaderAndProfileMenu(mobilePage, theme, "mobile", true, mobileBlockedRequests);
      const mobileDashboard = mobilePage.getByTestId("hamburger-menu");
      await mobileDashboard.tap();
      const mobileOperations = mobilePage.getByTestId("mobile-menu").locator('[data-sidebar-section="operations"]');
      if (await mobileOperations.getAttribute("aria-expanded") !== "true") {
        await mobileOperations.tap();
      }
      const mobileOperationsContent = mobilePage.getByTestId("mobile-menu").locator(`[id="${await mobileOperations.getAttribute("aria-controls")}"]`);
      const mobileDashboardLink = mobileOperationsContent.getByRole("link", { name: /dashboard|painel/i }).first();
      await mobileDashboardLink.tap();
      await expect(mobilePage).toHaveURL((url) => url.pathname.replace(/\/+$/, "") === "/dashboards");
      const mobileMenuAfterDashboardNavigation = mobilePage.getByTestId("mobile-menu");
      if (await mobileMenuAfterDashboardNavigation.isVisible()) await mobilePage.getByTestId("close-mobile-menu").tap();
      await expect(mobileMenuAfterDashboardNavigation).toBeHidden();
      await testDatePicker(mobilePage, theme, "mobile", true, mobileBlockedRequests);
    }
    await setThemeAndVerify(mobilePage, "light", "mobile", mobileBlockedRequests);
    const mobileWrites = mobileBlockedRequests.filter((request) => !request.path.includes("/user-preferences/") && !["GET", "HEAD"].includes(request.method));
    expect(mobileWrites, "mobile navigation must not reach QA with any business mutation").toEqual([]);
    expect(mobileBlockedRequests.every((request) => request.path.includes("/user-preferences/")), "mobile run may block preference writes only").toBe(true);
    reads.push(...mobileReads);
  } finally {
    await mobileContext.close();
  }

  await setThemeAndVerify(page, "dark");
  const expandedDarkInventory = await runDesktopNavigation(page, "dark", "expanded");
  const collapsedDarkInventory = await runDesktopNavigation(page, "dark", "collapsed");
  expect(inventorySignature(expandedDarkInventory)).toBe(inventorySignature(expandedInventory));
  expect(inventorySignature(collapsedDarkInventory)).toBe(inventorySignature(expandedInventory));
  await testHeaderAndProfileMenu(page, "dark", "desktop", false);
  await ensureDesktopExpanded(page);
  const dashboardToggle = page.getByTestId("desktop-sidebar").locator('[data-sidebar-section="operations"]');
  if (await dashboardToggle.getAttribute("aria-expanded") !== "true") await humanClick(page, dashboardToggle);
  const dashboardContent = page.getByTestId("desktop-sidebar").locator(`[id="${await dashboardToggle.getAttribute("aria-controls")}"]`);
  await humanClick(page, dashboardContent.getByRole("link", { name: /dashboard|painel/i }).first());
  await expect(page).toHaveURL((url) => url.pathname.replace(/\/+$/, "") === "/dashboards");
  await testDatePicker(page, "dark", "desktop", false);
  await setThemeAndVerify(page, "light");

  const signOutButton = page.getByTestId("user-profile-menu-root").locator(":scope > button");
  await humanClick(page, signOutButton);
  const signOutOption = page.locator('[data-profile-action="signout"]');
  await expect(signOutOption).toBeVisible();
  await humanHover(page, signOutOption);
  await safeScreenshot(page, "desktop-light-profile-signout-hover", "desktop", "light");
  await signOutOption.focus();
  await safeScreenshot(page, "desktop-light-profile-signout-focus", "desktop", "light");
  await humanClick(page, signOutOption);
  await expect(page).toHaveURL((url) => url.pathname.replace(/\/+$/, "") === "/login");
  await authenticateReadOnly(page);
  await expect(page.getByTestId("workspace-shell-root")).toBeVisible();
  const signOutRecord = [...userMenuCoverage].reverse().find((entry) => entry.viewport === "desktop" && entry.theme === "light" && entry.action === "signout");
  if (signOutRecord) Object.assign(signOutRecord, { status: "PASS", observed: "session ended and authenticated smoke login restored", reason: null, evidence: "desktop-light-profile-signout-focus" });

  const preferenceWrites = blockedRequests.filter((request) => request.path.includes("/user-preferences/") && !["GET", "HEAD"].includes(request.method));
  expect(blockedRequests.every((request) => request.path.includes("/user-preferences/")), "only preference writes may be attempted and all must be blocked before QA").toBe(true);
  const routeCoverage = coverage.filter((entry) => Object.hasOwn(entry, "option"));
  const desktopRouteCount = [expandedInventory, collapsedLightInventory, expandedDarkInventory, collapsedDarkInventory].reduce(
    (count, inventory) => count + inventory.reduce((sectionCount, section) => sectionCount + section.items.length, 0), 0,
  );
  const mobileRouteCount = mobileRouteItemCount * 2;
  const expectedRouteCount = desktopRouteCount + mobileRouteCount;
  const uniqueRouteCoverage = new Set(routeCoverage.map((entry) => [entry.viewport, entry.theme, entry.sidebar, entry.href].join("|")));
  expect(routeCoverage).toHaveLength(expectedRouteCount);
  expect(uniqueRouteCoverage.size).toBe(expectedRouteCount);
  const report = {
    status: coverage.every((item) => item.outcome === "PASS") && userMenuCoverage.every((item) => item.status === "PASS" || item.status === "NOT_APPLICABLE") ? "PASS" : "PARTIAL",
    sourceCommit,
    sourceFingerprint,
    runId,
    runner: "official headed Playwright Chromium; desktop pointer/keyboard plus mobile touch context",
    pointerIndicator: { appearance: "red circle with pressed-state pulse", follows: "actual Playwright mousemove, mousedown, mouseup and touch events", pointerEvents: "none", purpose: "visible interaction evidence only" },
    mousePointerMoves: mouseTrail.length,
    sections: expandedInventory.map((section) => ({ key: section.key, title: section.title, options: section.items.length })),
    coverage,
    userMenuCoverage,
    mouseTrail,
    screenshots: evidence,
    businessReads: reads,
    preferenceWrites: { attempted: preferenceWrites.length, reachedQa: false, guardInstalled: true },
    businessWritesReachedQa: false,
    userMenuActions: "dynamically enumerated profile, preferences, and sign-out controls; sign-in restored after final sign-out",
  };
  await writeFile(resolve(directory, "interactive-navigation-smoke.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
  await writeFile(resolve(directory, "pointer-trail.json"), JSON.stringify({ runner: "Playwright Chromium headed", actions: mouseTrail }, null, 2) + "\n", "utf8");
});
