import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { expect, test, type Page, type Request, type TestInfo } from "@playwright/test";
import { authenticateFromLogin } from "./helpers/auth";
import { installVisualPointer } from "./helpers/visual-pointer";
import { authorizeUsersQaMutations } from "../users/users-e2e-authorization";
import { canAssignGeritProfile, canManageGeritProfile, canonicalGeritProfile } from "../../domains/operations/users/user-permissions-contract";
import {
  assertUsersInventoryIsUnused,
  cleanupUsersInventory,
  reconcileUsersInventory,
  type CleanupApi,
  type UserCleanupInventory,
  type UserInventoryEntry,
} from "../users/users-e2e-cleanup";

test.use({ trace: "off", screenshot: "off", video: "off" });

const userNameLabel = /^(name|nome|nombre)$/i;
const emailLabel = /^(email|e-mail|correo)$/i;
const passwordLabel = /^(password|senha|palavra-passe|contraseña)$/i;
const confirmPasswordLabel = /^(confirm password|confirmar senha|confirmar palavra-passe|confirmar contraseña)$/i;
const phoneLabel = /^(phone number|telefone|número de teléfono|número de telefone)$/i;
async function capturePermissionToastEvidence(page: Page, testInfo: TestInfo, action: string, theme: string, role: "status" | "alert"): Promise<void> {
  const toast = page.locator(`[role="region"][aria-label^="Notifications"] [role="${role}"]`).first();
  const originalViewport = page.viewportSize();
  const viewports = [["desktop", { width: 1440, height: 900 }], ["tablet", { width: 834, height: 1112 }], ["mobile", { width: 390, height: 844 }]] as const;
  const measurements: Array<Record<string, unknown>> = [];
  for (const [name, size] of viewports) {
    await page.setViewportSize(size);
    await expect(toast).toBeVisible();
    const measurement = await toast.evaluate((element) => {
      const node = element as HTMLElement;
      const viewport = node.closest<HTMLElement>("[role=\"region\"][aria-label^=\"Notifications\"]")?.querySelector<HTMLElement>("ol");
      const content = node.firstElementChild as HTMLElement | null;
      const title = content?.firstElementChild as HTMLElement | null;
      const description = content?.children[1] as HTMLElement | undefined;
      const parse = (color: string) => (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const composite = (foreground: number[], background: number[], alpha: number) => foreground.map((channel, index) => channel * alpha + background[index] * (1 - alpha));
      const luminance = (rgb: number[]) => rgb.map((channel) => { const value = channel / 255; return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4; }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
      const ratio = (foreground: number[], background: number[]) => { const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a); return (values[0] + 0.05) / (values[1] + 0.05); };
      const rootStyle = getComputedStyle(node);
      const background = parse(rootStyle.backgroundColor);
      const titleColor = title ? parse(getComputedStyle(title).color) : parse(rootStyle.color);
      const descriptionStyle = description ? getComputedStyle(description) : null;
      const descriptionColor = descriptionStyle ? composite(parse(descriptionStyle.color), background, Number(descriptionStyle.opacity)) : titleColor;
      const rootRect = node.getBoundingClientRect();
      const viewportRect = viewport?.getBoundingClientRect();
      return { background: rootStyle.backgroundColor, titleColor: title ? getComputedStyle(title).color : rootStyle.color, descriptionColor: descriptionStyle?.color ?? null, descriptionOpacity: descriptionStyle?.opacity ?? null, titleContrast: ratio(titleColor, background), descriptionContrast: ratio(descriptionColor, background), toastRect: { x: rootRect.x, y: rootRect.y, width: rootRect.width, height: rootRect.height }, viewportRect: viewportRect ? { x: viewportRect.x, y: viewportRect.y, width: viewportRect.width, height: viewportRect.height } : null, viewportPosition: viewport ? { left: getComputedStyle(viewport).left, right: getComputedStyle(viewport).right, bottom: getComputedStyle(viewport).bottom } : null };
    });
    expect(measurement.titleContrast).toBeGreaterThanOrEqual(4.5);
    expect(measurement.descriptionContrast).toBeGreaterThanOrEqual(4.5);
    measurements.push({ action, theme, viewport: name, ...measurement });
    const filename = `users-permissions-toast-${action}-${theme}-${name}.png`;
    const path = testInfo.outputPath("users-permissions-toast", filename);
    await mkdir(dirname(path), { recursive: true });
    await page.screenshot({ path, fullPage: true, animations: "disabled", maskColor: "#e9eef4", mask: [page.getByTestId("user-profile-menu-root")] });
    await testInfo.attach(filename, { path, contentType: "image/png" });
  }
  const measurementFilename = `users-permissions-toast-${action}-${theme}-measurements.json`;
  const measurementPath = testInfo.outputPath("users-permissions-toast", measurementFilename);
  await mkdir(dirname(measurementPath), { recursive: true });
  await writeFile(measurementPath, JSON.stringify(measurements, null, 2), "utf8");
  await testInfo.attach(measurementFilename, { path: measurementPath, contentType: "application/json" });
  if (originalViewport) await page.setViewportSize(originalViewport);
}
const administrationLabel = /^(administration|administração|administración)$/i;
const usersLabel = /^(users|utilizadores|usuários|usuarios)$/i;
const searchPlaceholder = /^(search by name or email|pesquisar por nome ou e-mail|buscar por nombre o correo)$/i;
const activeLabel = /^(active|ativo|ativa|activos|ativos|activa)$/i;
const inactiveLabel = /^(inactive|inativo|inativa|inactivos|inativos)$/i;
const allLabel = /^(show all|mostrar todos|mostrar todas)$/i;
const saveLabel = /^(save|guardar|salvar)$/i;
const deleteLabel = /^(delete|eliminar|excluir)$/i;
const backToUsersLabel = /^(back|voltar|volver)$/i;


async function applyUsersCaptureTheme(page: Page, target: "light" | "dark") {
  const applied = async () => page.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light");
  if (await applied() !== target) {
    await page.getByTestId("theme-toggle").click();
    await expect.poll(applied).toBe(target);
  }
  await page.waitForTimeout(350);
  const closeButtons = page.locator("[toast-close]");
  for (const button of await closeButtons.all()) {
    if (await button.isVisible()) await button.click();
  }
}

async function captureUsersFormMatrix(page: Page, testInfo: TestInfo, scenario: string, rootTestId: string): Promise<string[]> {
  if (process.env.E2E_VISUAL !== "true") return [];
  const captured: string[] = [];
  for (const theme of ["light", "dark"] as const) {
    await applyUsersCaptureTheme(page, theme);
    for (const [viewport, size] of [
      ["desktop", { width: 1440, height: 1100 }],
      ["mobile", { width: 390, height: 844 }],
    ] as const) {
      await page.setViewportSize(size);
      await expect(page.getByTestId(rootTestId)).toBeVisible();
      await page.mouse.move(26, 28);
      await expect(page.locator("#gerit-e2e-pointer")).toHaveClass(/visible/);
      const name = `${scenario}-${theme}-${viewport}.png`;
      const path = testInfo.outputPath("users-form-visual", name);
      await mkdir(dirname(path), { recursive: true });
      await page.screenshot({ path, fullPage: true, animations: "disabled", maskColor: "#e9eef4", mask: [page.getByTestId("user-profile-menu-root")] });
      await testInfo.attach(name, { path, contentType: "image/png" });
      captured.push(name);
    }
  }
  await page.setViewportSize({ width: 1440, height: 1100 });
  await applyUsersCaptureTheme(page, "light");
  return captured;
}

async function captureUsersCompleteFormMatrix(page: Page, testInfo: TestInfo): Promise<string[]> {
  if (process.env.E2E_VISUAL !== "true") return [];
  const captured: string[] = [];
  const languageSelect = page.getByTestId("workspace-language-select");
  const originalLocale = await page.locator("html").getAttribute("lang") ?? "pt-PT";
  const originalTheme = await page.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light");
  const languages = [
    { code: "PT", locale: "pt-PT", tab: "Utilizador" },
    { code: "BR", locale: "pt-BR", tab: "Usuário" },
    { code: "ES", locale: "es-ES", tab: "Usuario" },
    { code: "EN", locale: "en-US", tab: "User" },
  ];
  const viewports = [
    ["desktop", { width: 1440, height: 900 }],
    ["tablet", { width: 768, height: 1024 }],
    ["mobile", { width: 390, height: 844 }],
  ] as const;

  for (const language of languages) {
    await languageSelect.click();
    await page.getByRole("option", { name: language.code, exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", language.locale);
    await expect(page.getByRole("tab", { name: language.tab, exact: true })).toBeVisible();
    for (const theme of ["light", "dark"] as const) {
      await applyUsersCaptureTheme(page, theme);
      for (const [viewport, size] of viewports) {
        await page.setViewportSize(size);
        await expect(page.getByTestId("user-details-page-root")).toBeVisible();
        await expect(page.getByTestId("user-form-header").getByRole("button", { name: /delete|eliminar|excluir/i })).toHaveCount(0);
        const footer = page.getByTestId("user-form-actions");
        const footerButtons = footer.getByRole("button");
        await expect(footerButtons).toHaveCount(3);
        await expect(footerButtons.nth(0)).toHaveAccessibleName(/back|voltar|regresar|volver/i);
        await expect(footerButtons.nth(1)).toHaveAccessibleName(/delete|eliminar|excluir/i);
        await expect(footerButtons.nth(2)).toHaveAttribute("data-testid", "user-save-button");
        await page.mouse.move(26, 28);
        await expect(page.locator("#gerit-e2e-pointer")).toHaveClass(/visible/);
        const name = `user-form-${language.locale}-${theme}-${viewport}.png`;
        const path = testInfo.outputPath("users-form-complete-visual", name);
        await mkdir(dirname(path), { recursive: true });
        await page.screenshot({ path, fullPage: true, animations: "disabled", maskColor: "#e9eef4", mask: [page.getByTestId("user-profile-menu-root")] });
        await testInfo.attach(name, { path, contentType: "image/png" });
        captured.push(name);
      }
    }
  }

  const originalCode = ({ "pt-PT": "PT", "pt-BR": "BR", "es-ES": "ES", "en-US": "EN" } as Record<string, string>)[originalLocale] ?? "PT";
  await languageSelect.click();
  await page.getByRole("option", { name: originalCode, exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", originalLocale);
  await applyUsersCaptureTheme(page, originalTheme);
  await page.setViewportSize({ width: 1440, height: 900 });
  return captured;
}

async function verifyUsersHubGridLoadingLayout(page: Page, testInfo: TestInfo): Promise<string[]> {
  const evidence: string[] = [];
  let delayNextDescendingSort = false;
  await page.route("**/api/gerit/v1/users/paged**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (delayNextDescendingSort && request.method() === "GET" && url.searchParams.get("SortDirection") === "desc") {
      delayNextDescendingSort = false;
      const response = await route.fetch();
      await page.waitForTimeout(450);
      await route.fulfill({ response });
      return;
    }
    await route.continue();
  });

  for (const theme of ["light", "dark"] as const) {
    await applyUsersCaptureTheme(page, theme);
    for (const [viewport, size] of [
      ["desktop", { width: 1440, height: 900 }],
      ["tablet", { width: 768, height: 1024 }],
      ["mobile", { width: 390, height: 844 }],
    ] as const) {
      await page.setViewportSize(size);
      const table = page.getByRole("table");
      const tableBody = table.locator("tbody");
      const nameColumn = page.getByRole("columnheader", { name: /name|nome|nombre/i });
      const nameHeader = nameColumn.getByRole("button");
      await expect(table).toBeVisible();
      await expect(nameColumn).toHaveAttribute("aria-sort", "ascending");
      const before = await table.boundingBox();
      expect(before).not.toBeNull();
      const prefix = `${theme}-${viewport}`;
      const capture = async (state: "before" | "during" | "after") => {
        const name = `hubgrid-loading-${prefix}-${state}.png`;
        const path = testInfo.outputPath("hubgrid-loading", name);
        await mkdir(dirname(path), { recursive: true });
        await page.screenshot({ path, fullPage: true, animations: "disabled", maskColor: "#e9eef4", mask: [tableBody, page.getByTestId("user-profile-menu-root")] });
        await testInfo.attach(name, { path, contentType: "image/png" });
        evidence.push(name);
      };
      await capture("before");
      delayNextDescendingSort = true;
      const descendingResponsePromise = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return response.status() >= 200 && response.status() < 300 && response.request().method() === "GET" && url.pathname.includes("/users/paged") && url.searchParams.get("SortDirection") === "desc";
      });
      await nameHeader.click();
      await expect(table).toHaveAttribute("aria-busy", "true");
      await expect(page.locator('p[role="status"][aria-live="polite"].sr-only')).toHaveCount(1);
      const during = await table.boundingBox();
      expect(during).not.toBeNull();
      expect(Math.abs(during!.y - before!.y), `${theme}/${viewport}: HubGrid moved while the sorted request was loading`).toBeLessThanOrEqual(1);
      await capture("during");
      expect((await descendingResponsePromise).status()).toBe(200);
      await expect(table).toHaveAttribute("aria-busy", "false");
      await expect(nameColumn).toHaveAttribute("aria-sort", "descending");
      const after = await table.boundingBox();
      expect(after).not.toBeNull();
      expect(Math.abs(after!.y - before!.y), `${theme}/${viewport}: HubGrid moved after the sorted response`).toBeLessThanOrEqual(1);
      await capture("after");

      const ascendingResponsePromise = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return response.status() >= 200 && response.status() < 300 && response.request().method() === "GET" && url.pathname.includes("/users/paged") && url.searchParams.get("SortDirection") === "asc";
      });
      await nameHeader.click();
      expect((await ascendingResponsePromise).status()).toBe(200);
      await expect(nameColumn).toHaveAttribute("aria-sort", "ascending");

      const densityButtons = page.locator('button[aria-pressed]');
      await expect(densityButtons).toHaveCount(3);
      for (const button of await densityButtons.all()) {
        await button.click();
        await expect(button).toHaveAttribute("aria-pressed", "true");
        expect(await densityButtons.evaluateAll((buttons) => buttons.filter((candidate) => candidate.getAttribute("aria-pressed") === "true").length)).toBe(1);
      }
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await applyUsersCaptureTheme(page, "light");
  return evidence;
}
async function captureUsersPermissionsMatrix(page: Page, testInfo: TestInfo): Promise<string[]> {
  const captured: string[] = [];
  const languageSelect = page.getByTestId("workspace-language-select");
  const originalLocale = await page.locator("html").getAttribute("lang") ?? "pt-PT";
  const originalTheme = await page.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light");
  const languages = [
    { code: "PT", locale: "pt-PT" },
    { code: "BR", locale: "pt-BR" },
    { code: "ES", locale: "es-ES" },
    { code: "EN", locale: "en-US" },
  ];
  const viewports = [
    ["desktop", { width: 1440, height: 900 }],
    ["tablet", { width: 768, height: 1024 }],
    ["mobile", { width: 390, height: 844 }],
  ] as const;

  for (const language of languages) {
    await languageSelect.click();
    await page.getByRole("option", { name: language.code, exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", language.locale);
    for (const theme of ["light", "dark"] as const) {
      await applyUsersCaptureTheme(page, theme);
      for (const [viewport, size] of viewports) {
        await page.setViewportSize(size);
        await expect(page.getByTestId("user-permissions-panel")).toBeVisible();
        await expect(page.getByTestId("user-permissions-role")).toBeVisible();
        await expect(page.getByTestId("user-permissions-matrix")).toBeVisible();
        await expect(page.getByTestId("user-permissions-save-button")).toBeDisabled();
        await page.mouse.move(26, 28);
        await expect(page.locator("#gerit-e2e-pointer")).toHaveClass(/visible/);
        const name = `user-permissions-${language.locale}-${theme}-${viewport}.png`;
        const path = testInfo.outputPath("users-permissions-visual", name);
        await mkdir(dirname(path), { recursive: true });
        await page.screenshot({ path, fullPage: true, animations: "disabled", maskColor: "#e9eef4", mask: [page.getByTestId("user-profile-menu-root")] });
        await testInfo.attach(name, { path, contentType: "image/png" });
        captured.push(name);
      }
    }
  }

  const originalCode = ({ "pt-PT": "PT", "pt-BR": "BR", "es-ES": "ES", "en-US": "EN" } as Record<string, string>)[originalLocale] ?? "PT";
  await languageSelect.click();
  await page.getByRole("option", { name: originalCode, exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", originalLocale);
  await applyUsersCaptureTheme(page, originalTheme);
  await page.setViewportSize({ width: 1440, height: 900 });
  return captured;
}
async function api(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(async ({ method, path, body }) => {
    const raw = localStorage.getItem("gerit.auth.session.v1");
    const session = raw ? JSON.parse(raw) as { accessToken?: string } : {};
    const response = await fetch(path, {
      method,
      headers: {
        ...(session.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json().catch(() => null) as unknown };
  }, { method, path, body });
}

async function missingUsersGrants(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    try {
      const raw = localStorage.getItem("gerit.auth.session.v1");
      const token = raw ? (JSON.parse(raw) as { accessToken?: unknown }).accessToken : undefined;
      if (typeof token !== "string") return ["authenticated token"];
      const payload = token.split(".")[1]; if (!payload) return ["permission claims"];
      const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
      const decoded = atob(normalized.padEnd(normalized.length + ((4 - normalized.length % 4) % 4), "="));
      const claims = JSON.parse(decoded) as { role?: unknown; permissions?: Record<string, unknown> };
      const roles = Array.isArray(claims.role) ? claims.role : [claims.role];
      if (!roles.some((r) => typeof r === "string" && ["admin", "backoffice", "manager"].includes(r.trim().toLowerCase()))) return ["Admin/BackOffice/Manager role"];
      const required: Array<[string, string]> = [
        ...["getpaged", "getby", "create", "update", "activate", "deactivate", "delete", "bulkupload"].map((action) => ["Users", action] as [string, string]),
        ["UserRoles", "getby"], ["UserRoles", "create"], ["UserRoles", "update"], ["Roles", "getall"], ["RolePermissions", "getby"],
      ];
      return required.filter(([resource, action]) => {
        const entry = Object.entries(claims.permissions ?? {}).find(([key]) => key.trim().toLowerCase() === resource.toLowerCase())?.[1];
        const actions = Array.isArray(entry) ? entry.filter((value): value is string => typeof value === "string").map((value) => value.trim().toLowerCase()) : [];
        return !actions.includes(action);
      }).map(([resource, action]) => `${resource}.${action}`);
    } catch { return ["readable permission claims"]; }
  });
}

async function authenticatedActorProfiles(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const raw = localStorage.getItem("gerit.auth.session.v1");
    const token = raw ? (JSON.parse(raw) as { accessToken?: unknown }).accessToken : undefined;
    if (typeof token !== "string") return [];
    const payload = token.split(".")[1];
    if (!payload) return [];
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = atob(normalized.padEnd(normalized.length + ((4 - normalized.length % 4) % 4), "="));
    const claims = JSON.parse(decoded) as { role?: unknown };
    const values = Array.isArray(claims.role) ? claims.role : [claims.role];
    return values.filter((value): value is string => typeof value === "string");
  });
}

test("Users canonical CRUD, tenant-scoped auth, status filters, CSV, and deterministic cleanup", async ({ page, browser }, testInfo) => {
  test.setTimeout(240_000);
  if (process.env.CI === "true" || process.env.E2E_MUTATING_APPROVED !== "true") {
    throw new Error("Users mutations require the local per-run runner opt-in.");
  }
  const authorization = authorizeUsersQaMutations(
    process.env.GERIT_API_BASE_URL,
    process.env.E2E_USERS_QA_MUTATION_APPROVAL,
  );
  const unique = randomUUID();
  const prefix = `E2E Users ${unique}`;
  const primaryName = `${prefix} 00 primary`;
  const editedName = `${prefix} 00 updated`;
  const inactiveName = `${prefix} 01 inactive`;
  const csvNames = Array.from({ length: 10 }, (_, index) => `${prefix} CSV ${String(index + 1).padStart(2, "0")}`);
  const primaryEmail = `e2e-users-${unique}@example.invalid`;
  const editedEmail = `e2e-users-${unique}-updated@example.invalid`;
  const inactiveEmail = `e2e-users-${unique}-inactive@example.invalid`;
  const primaryPassword = `Aa1!${randomUUID()}z`;
  const csvPassword = `Bb2!${randomUUID()}y`;
  const queryUrls: URL[] = [];
  const missingAuth: string[] = [];
  const tenantFields: string[] = [];
  const unsafeImageUrls: string[] = [];
  const authChecks: Promise<void>[] = [];
  const imageRequestOutcomes = new Map<string, { status: number | null; failed: boolean; authorizationHeader: boolean }>();
  const formStatusPatchRequests: string[] = [];
  const hubGridStatusPatchRequests: string[] = [];
  const userRoleRequestsBeforePersistedUser: string[] = [];
  const userRoleWriteRequests: Array<{ method: string; path: string; body: unknown }> = [];
  let primaryUserId: number | null = null;
  let authenticated = false;
  const visualCaptureNames: string[] = [];
  const preferenceWriteMethods: string[] = [];
  const inventory: UserCleanupInventory = {
    schemaVersion: 1,
    runId: unique,
    target: authorization.target,
    startedAt: new Date().toISOString(),
    state: "planned",
    errors: [],
    users: [
      { key: "primary", email: primaryEmail, alternateEmails: [editedEmail], expectedNames: [primaryName, editedName], id: null, createAttempted: false, createSucceeded: false, deleted: false, deleteStatus: null, getStatus: null, roleAssignmentAttempted: false, roleId: null, roleCleanupVerified: false },
      { key: "inactive", email: inactiveEmail, expectedNames: [inactiveName], id: null, createAttempted: false, createSucceeded: false, deleted: false, deleteStatus: null, getStatus: null },
      ...csvNames.map((name, index): UserInventoryEntry => ({
        key: `csv-${String(index + 1).padStart(2, "0")}`,
        email: `e2e-users-${unique}-${index + 1}@example.invalid`,
        expectedNames: [name], id: null, createAttempted: false, createSucceeded: false,
        deleted: false, deleteStatus: null, getStatus: null,
      })),
    ],
  };
  const inventoryPath = testInfo.outputPath("users-cleanup-inventory.json");
  const persistInventory = async () => {
    await mkdir(dirname(inventoryPath), { recursive: true });
    await writeFile(inventoryPath, `${JSON.stringify(inventory, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  };
  const cleanupApi: CleanupApi = {
    list: async (search, pageNumber, pageSize) => {
      const result = await api(page, "GET", `/api/gerit/v1/users/paged?Search=${encodeURIComponent(search)}&PageNumber=${pageNumber}&PageSize=${pageSize}&SortBy=Name&SortDirection=asc`);
      return { status: result.status, body: result.body };
    },
    delete: async (id) => ({ status: (await api(page, "DELETE", `/api/gerit/v1/users/${id}`)).status }),
    get: async (id) => ({ status: (await api(page, "GET", `/api/gerit/v1/users/${id}`)).status }),
    getRoles: async (id) => { const result = await api(page, "GET", `/api/gerit/v1/user-roles/user/${id}`); return { status: result.status, body: result.body }; },
    deleteRole: async (id, roleId) => ({ status: (await api(page, "DELETE", `/api/gerit/v1/user-roles/users/${id}/roles/${roleId}`)).status }),
  };

  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.includes("/api/gerit/v1/user-roles")) {
      if (["POST", "PUT", "DELETE"].includes(request.method())) {
        let body: unknown = null;
        try { body = request.postDataJSON(); } catch { /* No JSON body. */ }
        userRoleWriteRequests.push({ method: request.method(), path: url.pathname, body });
      }
      if (primaryUserId === null) userRoleRequestsBeforePersistedUser.push(`${request.method()} ${url.pathname}`);
    }
    if (!url.pathname.includes("/api/gerit/v1/users")) return;
    const normalizedPath = url.pathname.replace(/\/+$/, "");
    if (request.method() === "PATCH" && primaryUserId !== null && normalizedPath === `/api/gerit/v1/users/${primaryUserId}`) formStatusPatchRequests.push(normalizedPath);
    if (request.method() === "PATCH" && primaryUserId !== null && ["/activate", "/deactivate"].some((suffix) => normalizedPath === `/api/gerit/v1/users/${primaryUserId}${suffix}`)) {
      const operation = normalizedPath.endsWith("/deactivate") ? "deactivate" : "activate";
      if (!hubGridStatusPatchRequests.includes(operation)) hubGridStatusPatchRequests.push(operation);
    }
    if (request.method() === "POST" || request.method() === "PUT") { try { const body = request.postDataJSON() as Record<string, unknown> | null; if (typeof body?.urlImage === "string" && /^(blob:|data:)/i.test(body.urlImage)) unsafeImageUrls.push(url.pathname); } catch { /* Multipart is checked separately. */ } }
    if (url.pathname.endsWith("/paged") || url.pathname.endsWith("/paged/")) queryUrls.push(url);
    if ([...url.searchParams.keys()].some((key) => key.toLowerCase() === "tenantid")) tenantFields.push("query");
    const contentType = request.headers()["content-type"] ?? "";
    if (contentType.includes("application/json")) {
      try {
        const body = request.postDataJSON() as Record<string, unknown> | null;
        if (body && Object.keys(body).some((key) => key.toLowerCase() === "tenantid")) tenantFields.push("body");
      } catch { /* Non-JSON request bodies are not interpreted as DTOs. */ }
    }
    const headers = request.headers();
    if (Object.keys(headers).some((key) => key.toLowerCase().replaceAll("-", "").endsWith("tenantid"))) tenantFields.push("header");
  });
  page.on("response", (response) => {
    const request = response.request();
    const url = new URL(request.url());
    if (!url.pathname.includes("/api/gerit/v1/users")) return;
    authChecks.push(request.allHeaders().then((headers) => {
      const authorizationHeader = Object.entries(headers).find(([key]) => key.toLowerCase() === "authorization")?.[1];
      if (!authorizationHeader?.startsWith("Bearer ")) missingAuth.push(url.pathname);
    }));
  });
  page.on("request", (request) => {
    if (request.resourceType() !== "image") return;
    void request.allHeaders().then((headers) => {
      const current = imageRequestOutcomes.get(request.url()) ?? { status: null, failed: false, authorizationHeader: false };
      current.authorizationHeader = Object.keys(headers).some((key) => key.toLowerCase() === "authorization");
      imageRequestOutcomes.set(request.url(), current);
    });
  });
  page.on("response", (response) => {
    if (response.request().resourceType() !== "image") return;
    const current = imageRequestOutcomes.get(response.url()) ?? { status: null, failed: false, authorizationHeader: false };
    current.status = response.status();
    imageRequestOutcomes.set(response.url(), current);
  });
  page.on("requestfailed", (request) => {
    if (request.resourceType() !== "image") return;
    const current = imageRequestOutcomes.get(request.url()) ?? { status: null, failed: false, authorizationHeader: false };
    current.failed = true;
    imageRequestOutcomes.set(request.url(), current);
  });

  let cleanupResult: { ok: boolean; errors: string[] } = { ok: true, errors: [] };
  try {
    await persistInventory();
    await installVisualPointer(page);
    await page.goto("/login/", { waitUntil: "domcontentloaded" });
    await authenticateFromLogin(page);
    authenticated = true;
    if (process.env.E2E_VISUAL === "true") await expect(page.locator("#gerit-e2e-pointer")).toHaveClass(/visible/);
    const missingGrants = await missingUsersGrants(page);
    if (missingGrants.length > 0) throw new Error("Users QA identity is missing required role/grants before mutation: " + missingGrants.join(", ") + ".");
    await assertUsersInventoryIsUnused(inventory.users, cleanupApi.list);
    const sidebar = page.getByTestId("desktop-sidebar");
    await expect(sidebar).toBeVisible();
    const administration = sidebar.getByRole("button", { name: administrationLabel });
    await expect(administration).toBeVisible();
    const expanded = await administration.getAttribute("aria-expanded");
    if (expanded === "false") await administration.click();
    else if (expanded !== "true") throw new Error("Administration menu does not expose an expansion state.");
    await expect(administration).toHaveAttribute("aria-expanded", "true");
    const usersLink = sidebar.getByRole("link", { name: usersLabel });
    await expect(usersLink).toBeVisible();
    await usersLink.click();
    await expect(page).toHaveURL(/\/users\/$/);
    await expect(page.getByTestId("users-page-root")).toBeVisible();
    await expect(page.getByRole("table")).toBeVisible();
    await expect(page.getByRole("button", { name: /add|adicionar|agregar/i })).toBeVisible();
    await expect(page.locator("#users-csv-upload")).toBeAttached();
    await expect.poll(() => queryUrls.at(-1)?.searchParams.get("PageNumber")).toBe("1");

    const hubGridEvidence = process.env.E2E_VISUAL === "true" ? await verifyUsersHubGridLoadingLayout(page, testInfo) : [];
    expect(hubGridEvidence).toHaveLength(process.env.E2E_VISUAL === "true" ? 18 : 0);
    await page.route("**/api/gerit/v1/user-preferences**", async (route) => {
      const method = route.request().method();
      if (method === "GET" || method === "HEAD") { await route.continue(); return; }
      preferenceWriteMethods.push(method);
      await route.fulfill({ status: method === "POST" ? 201 : 200, contentType: "application/json", body: JSON.stringify(method === "POST" ? { id: 2_147_483_000 } : true) });
    });
    const ownUserId = await page.evaluate(() => {
      try {
        const raw = localStorage.getItem("gerit.auth.session.v1");
        const session = raw ? JSON.parse(raw) as { userId?: unknown } : null;
        return typeof session?.userId === "number" && Number.isInteger(session.userId) && session.userId > 0 ? session.userId : null;
      } catch { return null; }
    });
    if (ownUserId === null) throw new Error("Authenticated Users session did not expose a numeric user ID.");
    const ownUserRoute = "**/api/gerit/v1/users/**";
    await page.route(ownUserRoute, async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace(/\/+$/, "");
      if (request.method() === "GET" && path === `/api/gerit/v1/users/${ownUserId}`) {
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: ownUserId, name: "E2E Own Account Fixture", email: "own-account@example.invalid", phoneNumber: null, lastAccessAt: "2026-01-02T03:04:00Z", isActive: true, urlImage: null, isDeleted: false, createdBy: ownUserId, createdAt: "2026-01-01T00:00:00Z", modifiedBy: null, modifiedAt: null }) });
        return;
      }
      await route.continue();
    });
    await page.goto(`/users/${ownUserId}/`);
    await expect(page.getByTestId("user-details-page-root")).toBeVisible();
    await expect(page.getByRole("button", { name: /change password|alterar senha|alterar palavra-passe/i })).toBeEnabled();
    const selfRoleRequestStart = userRoleRequestsBeforePersistedUser.length;
    const ownPermissionsTab = page.getByRole("tab", { name: /permissions|permissões|permisos/i });
    await expect(ownPermissionsTab).toBeEnabled();
    await ownPermissionsTab.click();
    const ownPermissionsPanel = page.getByTestId("user-permissions-panel");
    await expect(ownPermissionsPanel).toBeVisible();
    await expect(ownPermissionsPanel.getByRole("alert").filter({ hasText: /own account|própria conta|propia cuenta/i })).toBeVisible();
    await expect(ownPermissionsPanel.getByTestId("user-permissions-save-button")).toBeDisabled();
    expect(userRoleRequestsBeforePersistedUser.slice(selfRoleRequestStart).every((request) => request.startsWith("GET "))).toBe(true);
    await page.getByRole("tab", { name: /user|utilizador|usuario/i }).click();
    visualCaptureNames.push(...await captureUsersFormMatrix(page, testInfo, "own-user", "user-details-page-root"));
    const desktopFields = await Promise.all(["user-name-field", "user-status-field", "user-image-field", "user-email-field", "user-phone-field", "user-password-field", "user-last-access-field"].map((id) => page.getByTestId(id).boundingBox()));
    expect(desktopFields.every(Boolean)).toBe(true);
    expect(Math.abs(desktopFields[0]!.y - desktopFields[1]!.y)).toBeLessThan(3);
    expect(Math.abs(desktopFields[0]!.y - desktopFields[2]!.y)).toBeLessThan(3);
    expect(desktopFields[2]!.x).toBeGreaterThan(desktopFields[0]!.x);
    expect(desktopFields[3]!.y).toBeGreaterThan(desktopFields[0]!.y);
    expect(desktopFields[4]!.y).toBeGreaterThan(desktopFields[3]!.y);
    expect(Math.abs(desktopFields[5]!.y - desktopFields[6]!.y)).toBeLessThan(3);
    const languageSelect = page.getByTestId("workspace-language-select");
    const originalLocale = await page.locator("html").getAttribute("lang") ?? "pt-PT";
    for (const language of [{ code: "PT", locale: "pt-PT" }, { code: "BR", locale: "pt-BR" }, { code: "ES", locale: "es-ES" }, { code: "EN", locale: "en-US" }]) {
      await languageSelect.click();
      await page.getByRole("option", { name: language.code, exact: true }).click();
      await expect(page.locator("html")).toHaveAttribute("lang", language.locale);
      await expect(page.getByTestId("user-status-field")).toBeVisible();
      await expect(page.getByTestId("user-change-password")).toBeVisible();
      await expect(page.getByTestId("user-last-access-field")).toBeVisible();
    }
    const originalCode = ({ "pt-PT": "PT", "pt-BR": "BR", "es-ES": "ES", "en-US": "EN" } as Record<string, string>)[originalLocale] ?? "PT";
    await languageSelect.click();
    await page.getByRole("option", { name: originalCode, exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", originalLocale);
    await page.unroute(ownUserRoute);
    await page.goto("/users/");
    await expect(page.getByTestId("users-page-root")).toBeVisible();

    expect(queryUrls.at(-1)?.searchParams.has("IsActive")).toBe(false);

    const statusFilter = page.getByRole("combobox", { name: /status|estado/i }).first();
    await statusFilter.click();
    await page.getByRole("option", { name: inactiveLabel }).click();
    await expect.poll(() => queryUrls.at(-1)?.searchParams.get("IsActive")).toBe("false");
    await statusFilter.click();
    await page.getByRole("option", { name: activeLabel }).click();
    await expect.poll(() => queryUrls.at(-1)?.searchParams.get("IsActive")).toBe("true");
    await statusFilter.click();
    await page.getByRole("option", { name: allLabel }).click();
    await expect.poll(() => queryUrls.at(-1)?.searchParams.has("IsActive")).toBe(false);

    const rolesResponse = await api(page, "GET", "/api/gerit/v1/roles/");
    expect(rolesResponse.status).toBe(200);
    expect(Array.isArray(rolesResponse.body)).toBe(true);
    const activeRoles = (rolesResponse.body as Array<{ id: number; name: string; isActive: boolean }>).filter((role) => Number.isInteger(role.id) && role.id > 0 && role.isActive && typeof role.name === "string");
    const roleCandidates: Array<{ id: number; name: string; grants: Array<Record<string, unknown>> }> = [];
    for (const role of activeRoles) {
      const permissionResponse = await api(page, "GET", `/api/gerit/v1/role-permissions/role/${role.id}`);
      if (permissionResponse.status === 200 && Array.isArray(permissionResponse.body) && (permissionResponse.body as Array<{ roleId?: unknown }>).every((grant) => grant.roleId === role.id)) {
        roleCandidates.push({ id: role.id, name: role.name, grants: permissionResponse.body as Array<Record<string, unknown>> });
      }
    }
    roleCandidates.sort((left, right) => left.grants.length - right.grants.length || left.name.localeCompare(right.name));
    const actorProfiles = await authenticatedActorProfiles(page);
    const rolePair = roleCandidates.filter((initial) => initial.grants.length > 0).flatMap((initial) => roleCandidates
      .filter((replacement) => replacement.id !== initial.id)
      .filter((replacement) => canAssignGeritProfile(actorProfiles, initial.name) && canAssignGeritProfile(actorProfiles, replacement.name) && canManageGeritProfile(actorProfiles, initial.name))
      .map((replacement) => ({ initial, replacement })))[0];
    if (!rolePair) {
      const actorHierarchy = [...new Set(actorProfiles.map(canonicalGeritProfile).filter(Boolean))].sort().join(",") || "unknown";
      const candidateHierarchy = [...new Set(roleCandidates.map((role) => canonicalGeritProfile(role.name)).filter(Boolean))].sort().join(",") || "none";
      throw new Error(`No authorized distinct role pair is available (actor hierarchy: ${actorHierarchy}; candidate hierarchy: ${candidateHierarchy}; verified candidates: ${roleCandidates.length}). No QA user has been created.`);
    }
    const leastPrivilegeRole = rolePair.initial;
    const replacementRole = rolePair.replacement;
    const authorizationTestRole = roleCandidates.find((role) => canonicalGeritProfile(role.name) === "operator");
    if (!authorizationTestRole) throw new Error("No published Operator role is available for the real API authorization check. No QA user has been created.");
    const firstDataRow = page.getByRole("row").nth(1);
    await expect(firstDataRow.getByRole("button")).toHaveCount(3);
    const existingUserDetailPromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return response.request().method() === "GET" && /^\/api\/gerit\/v1\/users\/\d+$/.test(url.pathname.replace(/\/+$/, ""));
    });
    await firstDataRow.click();
    const existingUserDetailResponse = await existingUserDetailPromise;
    const existingUserDetail = await existingUserDetailResponse.json().catch(() => null) as { urlImage?: unknown } | null;
    const rawExistingImageUrl = typeof existingUserDetail?.urlImage === "string" ? existingUserDetail.urlImage.trim() : "";
    let existingImageUrl: string | null = null;
    try { if (rawExistingImageUrl) existingImageUrl = new URL(rawExistingImageUrl, page.url()).toString(); } catch { /* Sanitized diagnostic records invalid URL without exposing it. */ }
    const existingImage = existingImageUrl ? page.getByTestId("user-image-field").locator("img") : null;
    if (existingImage) {
      await expect(existingImage).toBeAttached();
      await expect.poll(() => existingImage.evaluate((image) => (image as HTMLImageElement).complete), { timeout: 10_000 }).toBe(true);
    }
    const sanitizedImageDiagnostic = existingImageUrl
      ? await (async () => {
        const parsed = new URL(existingImageUrl);
        const appOrigin = new URL(page.url()).origin;
        const browserImage = existingImage!;
        const loadResult = await browserImage.evaluate((image) => ({ loaded: (image as HTMLImageElement).naturalWidth > 0, naturalWidth: (image as HTMLImageElement).naturalWidth }));
        const requestOutcome = imageRequestOutcomes.get(existingImageUrl) ?? { status: null, failed: false, authorizationHeader: false };
        return { record: "existing-user-read-only", imageUrlPresent: true, scheme: parsed.protocol, sameOrigin: parsed.origin === appOrigin, servedThroughSameOriginApiProxy: parsed.origin === appOrigin && parsed.pathname.startsWith("/api/gerit/"), httpStatus: requestOutcome.status, requestFailed: requestOutcome.failed, requestHadAuthorizationHeader: requestOutcome.authorizationHeader, browserImageLoaded: loadResult.loaded, naturalWidth: loadResult.naturalWidth };
      })()
      : { record: "existing-user-read-only", imageUrlPresent: Boolean(rawExistingImageUrl), urlValid: false, scheme: null, sameOrigin: null, servedThroughSameOriginApiProxy: null, httpStatus: null, requestFailed: false, requestHadAuthorizationHeader: false, browserImageLoaded: null, naturalWidth: null };
    const imageDiagnosticArtifact = testInfo.outputPath("users-existing-image-diagnostic.json");
    await mkdir(dirname(imageDiagnosticArtifact), { recursive: true });
    const imageDiagnosticJson = `${JSON.stringify(sanitizedImageDiagnostic, null, 2)}\n`;
    await writeFile(imageDiagnosticArtifact, imageDiagnosticJson, "utf8");
    await testInfo.attach("users-existing-image-diagnostic.json", { path: imageDiagnosticArtifact, contentType: "application/json" });
    await page.getByTestId("user-details-page-root").getByRole("button", { name: backToUsersLabel }).click();
    await expect(page).toHaveURL(/\/users\/$/);
    await expect(page.getByTestId("users-page-root")).toBeVisible();
    userRoleRequestsBeforePersistedUser.length = 0;
    await page.getByRole("button", { name: /add|adicionar|agregar/i }).click();
    await expect(page).toHaveURL(/\/users\/new\/$/);
    await expect(page.getByTestId("users-create-page-root")).toBeVisible();
    await expect(page.getByRole("switch", { name: /status|estado/i })).toBeChecked();
    const permissionsTab = page.getByRole("tab", { name: /permissions|permissões|permisos/i });
    await expect(permissionsTab).toBeDisabled();
    await expect(page.getByRole("status").filter({ hasText: /save the user first|guarde primeiro|guarde primero/i })).toBeVisible();
    expect(userRoleRequestsBeforePersistedUser).toEqual([]);
    const newUserFooter = page.getByTestId("user-form-actions");
    const newUserFooterButtons = newUserFooter.getByRole("button");
    await expect(newUserFooterButtons).toHaveCount(2);
    await expect(newUserFooterButtons.nth(0)).toHaveAccessibleName(/back|voltar|regresar|volver/i);
    await expect(newUserFooterButtons.nth(1)).toHaveAttribute("data-testid", "user-save-button");
    visualCaptureNames.push(...await captureUsersFormMatrix(page, testInfo, "new-user", "users-create-page-root"));
    const saveButton = page.getByRole("button", { name: saveLabel });
    const imageSection = page.locator('[data-testid="user-fields-section"] section').filter({ has: page.locator('input[type="file"]') });
    await expect(page.locator('input[type="url"]')).toHaveCount(0);
    await expect(page.getByText(/no image selected|sem imagem|sin imagen/i)).toBeVisible();
    const fileInput = page.locator('input[type="file"]');
    const validPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jpS8AAAAASUVORK5CYII=", "base64");
    await fileInput.setInputFiles({ name: "valid-preview.png", mimeType: "image/png", buffer: validPng });
    await expect(imageSection.locator("img")).toBeVisible();
    await expect(imageSection.getByRole("img", { name: /preview image|pré-visualização da imagem|previsualización de la imagen/i })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: /storage|armazenamento|upload/i })).toBeVisible();
    await expect(saveButton).toBeDisabled();
    await imageSection.getByRole("button", { name: /remove image|remover imagem|eliminar imagem/i }).click();
    await expect(page.getByText(/no image selected|sem imagem|sin imagen/i)).toBeVisible();
    await expect(saveButton).toBeEnabled();
    await fileInput.setInputFiles({ name: "not-an-image.txt", mimeType: "text/plain", buffer: Buffer.from("not an image") });
    await expect(page.getByRole("alert").filter({ hasText: /invalid|inválid|invalido|formato/i })).toBeVisible();
    await fileInput.setInputFiles({ name: "too-large.png", mimeType: "image/png", buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
    await expect(page.getByRole("alert").filter({ hasText: /5\s?mb|large|grande|tamanho|tamaño/i })).toBeVisible();
    await expect(saveButton).toBeEnabled();
    await page.getByLabel(userNameLabel).fill(primaryName);
    await page.getByLabel(emailLabel).fill(primaryEmail);
    await page.getByLabel(phoneLabel).fill("+351 910 000 000");
    await page.locator("#user-password").fill(primaryPassword);
    await page.locator("#user-confirm-password").fill(primaryPassword);
    inventory.state = "mutating";
    inventory.users[0].createAttempted = true;
    await persistInventory();
    const createResponsePromise = page.waitForResponse((response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/users/"));
    await page.getByRole("button", { name: saveLabel }).click();
    const createResponse = await createResponsePromise;
    const createBody = await createResponse.json().catch(() => null) as { id?: unknown } | null;
    expect((createResponse.request().postDataJSON() as Record<string, unknown>).isActive).toBe(true);
    expect(createResponse.request().postDataJSON()).not.toHaveProperty("roleId");
    inventory.users[0].createSucceeded = createResponse.status() === 201 && Number.isInteger(createBody?.id) && Number(createBody?.id) > 0;
    if (typeof createBody?.id === "number" && Number.isInteger(createBody.id) && createBody.id > 0) inventory.users[0].id = createBody.id;
    await persistInventory();
    expect(createResponse.status()).toBe(201);
    expect(typeof createBody?.id === "number" && Number.isInteger(createBody.id) && createBody.id > 0).toBe(true);
    if (!createBody || typeof createBody.id !== "number" || !Number.isInteger(createBody.id) || createBody.id <= 0) {
      throw new Error("Create response did not include a valid user ID.");
    }
    const userId = createBody.id;
    primaryUserId = userId;
    await expect(page).toHaveURL(new RegExp(`/users/${userId}/$`));
    await expect(page.getByTestId("user-details-page-root")).toBeVisible();
    await expect(page.getByTestId("user-form-header").getByRole("button", { name: /delete|eliminar|excluir/i })).toHaveCount(0);
    const editFooterButtons = page.getByTestId("user-form-actions").getByRole("button");
    await expect(editFooterButtons).toHaveCount(3);
    await expect(editFooterButtons.nth(0)).toHaveAccessibleName(/back|voltar|regresar|volver/i);
    await expect(editFooterButtons.nth(1)).toHaveAccessibleName(/delete|eliminar|excluir/i);
    await expect(editFooterButtons.nth(2)).toHaveAttribute("data-testid", "user-save-button");
    visualCaptureNames.push(...await captureUsersFormMatrix(page, testInfo, "other-user", "user-details-page-root"));
    const completeFormVisualEvidence = await captureUsersCompleteFormMatrix(page, testInfo);
    expect(completeFormVisualEvidence).toHaveLength(process.env.E2E_VISUAL === "true" ? 24 : 0);
    const permissionsTabAfterCreate = page.getByRole("tab", { name: /permissions|permissões|permisos/i });
    await expect(permissionsTabAfterCreate).toBeEnabled();
    await permissionsTabAfterCreate.click();
    await expect(page.getByTestId("user-permissions-panel")).toBeVisible();
    await expect(page.getByTestId("user-role-empty")).toBeVisible();
    const roleSelect = page.getByTestId("user-permissions-role");
    await expect(roleSelect).toBeEnabled();
    await roleSelect.click();
    await page.getByRole("option", { name: leastPrivilegeRole.name, exact: true }).click();
    await expect(roleSelect).toContainText(leastPrivilegeRole.name);
    await expect(page.getByTestId("user-role-pending")).toBeVisible();
    await expect(page.getByTestId("user-role-permissions")).toBeVisible();
    await expect(page.getByTestId("user-permissions-save-button")).toBeEnabled();
    inventory.users[0].roleAssignmentAttempted = true;
    inventory.users[0].roleId = leastPrivilegeRole.id;
    inventory.users[0].roleIds = [...new Set([leastPrivilegeRole.id, replacementRole.id, authorizationTestRole.id])];
    await persistInventory();
    if (process.env.E2E_VISUAL === "true") await applyUsersCaptureTheme(page, "light");
    if (process.env.E2E_VISUAL === "true") await page.clock.pauseAt(new Date());
    const roleAssignmentResponsePromise = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.replace(/\/+$/, "") === "/api/gerit/v1/user-roles");
    await page.getByTestId("user-permissions-save-button").click();
    const roleAssignmentResponse = await roleAssignmentResponsePromise;
    expect(roleAssignmentResponse.status()).toBe(201);
    const assignedRoles = await api(page, "GET", `/api/gerit/v1/user-roles/user/${userId}`);
    expect(assignedRoles).toMatchObject({ status: 200, body: [{ userId, roleId: leastPrivilegeRole.id }] });
    const assignedAssociation = (assignedRoles.body as Array<{ id?: unknown; userId: number; roleId: number }>)[0];
    expect(Number.isInteger(assignedAssociation?.id) && Number(assignedAssociation?.id) > 0).toBe(true);
    const assignmentToast = page.locator('[role="region"][aria-label^="Notifications"] [role="status"]').filter({ hasText: leastPrivilegeRole.name });
    await expect(assignmentToast).toHaveCount(1);
    await expect(assignmentToast).toBeVisible();
    if (process.env.E2E_VISUAL === "true") {
      try { await capturePermissionToastEvidence(page, testInfo, "assignment-success", "light", "status"); }
      finally { await page.clock.resume(); }
    }
    await expect(page.getByTestId("user-role-save-success")).toHaveCount(0);
    await expect(roleSelect).toContainText(leastPrivilegeRole.name);
    await expect(page.getByTestId("user-role-assigned-status")).toContainText(leastPrivilegeRole.name);
    await expect(page.getByTestId("user-role-pending")).toHaveCount(0);
    await expect(page.getByTestId("user-permissions-save-button")).toBeDisabled();
    if (authorizationTestRole.id !== leastPrivilegeRole.id) {
      await roleSelect.click();
      await page.getByRole("option", { name: authorizationTestRole.name, exact: true }).click();
      await expect(page.getByTestId("user-role-replacement-pending")).toBeVisible();
      const temporaryRoleResponsePromise = page.waitForResponse((response) => response.request().method() === "PUT" && new URL(response.url()).pathname === `/api/gerit/v1/user-roles/user/${userId}/`);
      await page.getByTestId("user-permissions-save-button").click();
      expect((await temporaryRoleResponsePromise).status()).toBe(200);
      const temporaryAssociation = await api(page, "GET", `/api/gerit/v1/user-roles/user/${userId}`);
      expect(temporaryAssociation).toMatchObject({ status: 200, body: [{ userId, roleId: authorizationTestRole.id }] });
      inventory.users[0].roleId = authorizationTestRole.id;
      await persistInventory();
    }
    const authorizationContext = await browser.newContext({ baseURL: process.env.E2E_BASE_URL || "http://127.0.0.1:3100" });
    try {
      const authorizationPage = await authorizationContext.newPage();
      await authorizationPage.goto("/login/", { waitUntil: "domcontentloaded" });
      await expect(authorizationPage.getByTestId("login-screen-root")).toHaveAttribute("data-hydrated", "true");
      await authorizationPage.locator('input[type="email"]').fill(primaryEmail);
      await authorizationPage.locator('input[type="password"]').fill(primaryPassword);
      const testIdentityLogin = authorizationPage.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.replace(/\/$/, "") === "/api/auth/login" && !(response.status() >= 300 && response.status() < 400));
      await authorizationPage.getByRole("button", { name: /authenticate|autenticar|sign in|log in|entrar|iniciar sesión|iniciar sess[aã]o/i }).click();
      expect((await testIdentityLogin).status()).toBe(200);
      await expect(authorizationPage).toHaveURL((url) => url.pathname === "/");
      const deniedRolePermissionsRead = await api(authorizationPage, "GET", `/api/gerit/v1/role-permissions/role/${leastPrivilegeRole.id}`);
      expect(deniedRolePermissionsRead.status, "A real authenticated Operator QA identity must be denied by the API").toBe(403);
      await testInfo.attach("users-low-privilege-authorization.json", {
        body: JSON.stringify({ identity: "synthetic QA user", loginHttp: 200, roleName: authorizationTestRole.name, request: "GET /api/gerit/v1/role-permissions/role/{roleId}", expectedHttp: 403, actualHttp: deniedRolePermissionsRead.status }, null, 2),
        contentType: "application/json",
      });
    } finally {
      await authorizationContext.close();
    }
    if (authorizationTestRole.id !== leastPrivilegeRole.id) {
      await roleSelect.click();
      await page.getByRole("option", { name: leastPrivilegeRole.name, exact: true }).click();
      await expect(page.getByTestId("user-role-replacement-pending")).toBeVisible();
      const restoreRoleResponsePromise = page.waitForResponse((response) => response.request().method() === "PUT" && new URL(response.url()).pathname === `/api/gerit/v1/user-roles/user/${userId}/`);
      await page.getByTestId("user-permissions-save-button").click();
      expect((await restoreRoleResponsePromise).status()).toBe(200);
      expect(await api(page, "GET", `/api/gerit/v1/user-roles/user/${userId}`)).toMatchObject({ status: 200, body: [{ userId, roleId: leastPrivilegeRole.id }] });
      inventory.users[0].roleId = leastPrivilegeRole.id;
      await persistInventory();
    }
    await expect(page.getByTestId("user-role-persisted")).toHaveCount(0);
    await expect(page.getByText(/profile and permissions|perfil e permissões|perfil y permisos/i)).toHaveCount(0);
    await expect(page.getByText(/inherited permissions|permissões herdadas|permisos heredados/i)).toHaveCount(0);
    await expect(page.getByText(/atomic operation|operação atómica|operación atómica/i)).toHaveCount(0);
    await expect(page.getByText(/permissions from the persisted role|permissões do perfil persistido|permisos del perfil persistido/i)).toHaveCount(0);
    const permissionsVisualEvidence = process.env.E2E_VISUAL === "true" ? await captureUsersPermissionsMatrix(page, testInfo) : [];
    expect(permissionsVisualEvidence).toHaveLength(process.env.E2E_VISUAL === "true" ? 24 : 0);
    const permissionGrid = page.getByTestId("user-permissions-matrix");
    const permissionTable = permissionGrid.getByRole("table");
    const groupedGrants = new Map<number, { resourceName: string; actions: Map<number, string> }>();
    for (const grant of leastPrivilegeRole.grants) {
      const resourceId = Number(grant.resourceId);
      const actionId = Number(grant.actionId);
      const resource = groupedGrants.get(resourceId) ?? { resourceName: String(grant.resourceName), actions: new Map<number, string>() };
      resource.actions.set(actionId, String(grant.actionName));
      groupedGrants.set(resourceId, resource);
    }
    const expectedResourceCount = groupedGrants.size;
    await expect(permissionTable.getByRole("columnheader")).toHaveCount(2);
    await expect(permissionTable.getByRole("columnheader", { name: /resource|recurso|recurso/i })).toBeVisible();
    await expect(permissionTable.getByRole("columnheader", { name: /action|ações|acciones/i })).toBeVisible();
    await expect(permissionTable.getByRole("columnheader", { name: /status|estado/i })).toHaveCount(0);
    await expect(permissionTable.getByRole("columnheader", { name: /actions|ações|acciones/i })).toHaveCount(1);
    await expect(permissionTable.locator("tbody button")).toHaveCount(0);
    const showAllFilter = permissionGrid.getByRole("combobox", { name: /status|estado/i });
    await expect(showAllFilter).toBeDisabled();
    await expect(showAllFilter).toContainText(/mostrar todos|show all|mostrar todo/i);
    const permissionsSearch = permissionGrid.getByPlaceholder(/recurso ou ação|resource or action|recurso o acción/i);
    const searchGrant = leastPrivilegeRole.grants.find((grant) => typeof grant.actionName === "string" && String(grant.actionName).trim());
    expect(searchGrant).toBeTruthy();
    await permissionsSearch.fill(String(searchGrant!.actionName));
    const matchingRows = permissionTable.locator("tbody tr");
    const expectedMatchingResources = [...groupedGrants.entries()]
      .filter(([, resource]) => [...resource.actions.values()].some((action) => action.toLocaleLowerCase().includes(String(searchGrant!.actionName).toLocaleLowerCase())))
      .sort(([leftId, left], [rightId, right]) => left.resourceName.localeCompare(right.resourceName) || leftId - rightId);
    await expect(matchingRows).toHaveCount(Math.min(10, expectedMatchingResources.length));
    await expect(permissionGrid).toContainText(new RegExp(`(?:Itens|Ítems|Items):\\s*${expectedMatchingResources.length}`));
    const [firstMatchingResourceId, firstMatchingResource] = expectedMatchingResources[0] ?? [];
    if (firstMatchingResource && typeof firstMatchingResourceId === "number") {
      const targetRow = matchingRows.filter({ hasText: firstMatchingResource.resourceName }).first();
      await expect(targetRow).toBeVisible();
      const expectedActions = [...groupedGrants.get(firstMatchingResourceId)!.actions.values()].sort((left, right) => left.localeCompare(right));
      await expect(targetRow.getByRole("cell").nth(1)).toHaveText(expectedActions.join(", "));
    }
    await permissionsSearch.clear();
    const pageSize = permissionGrid.getByRole("combobox", { name: /por página|per page/i });
    await pageSize.click();
    await page.getByRole("option", { name: "20", exact: true }).click();
    const actualPermissionRows = await permissionTable.locator("tbody tr").count();
    expect(actualPermissionRows).toBe(Math.min(20, expectedResourceCount));
    await expect(permissionGrid).toContainText(new RegExp(`(?:Itens|Ítems|Items):\\s*${expectedResourceCount}`));
    if (expectedResourceCount > 20) {
      await permissionGrid.getByRole("button", { name: /seguinte|próximo|next/i }).click();
      await expect(permissionTable.locator("tbody tr")).toHaveCount(expectedResourceCount - 20);
      await permissionGrid.getByRole("button", { name: /anterior|previous/i }).click();
      await expect(permissionTable.locator("tbody tr")).toHaveCount(20);
    }
    for (const density of [
      /compacto|compacta|compact/i,
      /padrão|standard|estándar/i,
      /expandido|expandida|expanded/i,
    ]) {
      const densityButton = permissionGrid.getByRole("button", { name: density });
      await densityButton.click();
      await expect(densityButton).toHaveAttribute("aria-pressed", "true");
    }
    expect(actualPermissionRows).toBe(Math.min(20, expectedResourceCount));
    const alternateRole = replacementRole;
    const mutationCountBeforePreview = userRoleWriteRequests.length;
    const previewResponsePromise = page.waitForResponse((response) => response.status() === 200 && response.request().method() === "GET" && new URL(response.url()).pathname.replace(/\/+$/, "") === `/api/gerit/v1/role-permissions/role/${alternateRole!.id}`);
    await roleSelect.click();
    await page.getByRole("option", { name: alternateRole!.name, exact: true }).click();
    const previewResponse = await previewResponsePromise;
    expect(previewResponse.status()).toBe(200);
    await expect(page.getByTestId("user-role-replacement-pending")).toBeVisible();
    await expect(page.getByTestId("user-permissions-save-button")).toBeEnabled();
    expect(userRoleWriteRequests).toHaveLength(mutationCountBeforePreview);
    const selectedRoleWithStaleGuard = page.getByTestId("user-role-permissions");
    await expect(selectedRoleWithStaleGuard).toHaveAttribute("data-role-id", String(alternateRole!.id));
    let delayedRoleResponseRelease: () => void = () => undefined;
    let delayedRoleResponseFetched!: () => void;
    const delayedRoleFetched = new Promise<void>((resolve) => { delayedRoleResponseFetched = resolve; });
    let delayedRoleHandled = false;
    await page.route(`**/api/gerit/v1/role-permissions/role/${leastPrivilegeRole.id}`, async (route) => {
      if (delayedRoleHandled) { await route.continue(); return; }
      delayedRoleHandled = true;
      const response = await route.fetch();
      delayedRoleResponseFetched();
      await new Promise<void>((resolve) => { delayedRoleResponseRelease = resolve; });
      await route.fulfill({ response });
    });
    const delayedResponsePromise = page.waitForResponse((response) => response.status() === 200 && response.request().method() === "GET" && new URL(response.url()).pathname.replace(/\/+$/, "") === `/api/gerit/v1/role-permissions/role/${leastPrivilegeRole.id}`);
    await roleSelect.click();
    await page.getByRole("option", { name: leastPrivilegeRole.name, exact: true }).click();
    await delayedRoleFetched;
    const newerResponsePromise = page.waitForResponse((response) => response.status() === 200 && response.request().method() === "GET" && new URL(response.url()).pathname.replace(/\/+$/, "") === `/api/gerit/v1/role-permissions/role/${alternateRole!.id}`);
    await roleSelect.click();
    await page.getByRole("option", { name: alternateRole!.name, exact: true }).click();
    expect((await newerResponsePromise).status()).toBe(200);
    await expect.poll(() => selectedRoleWithStaleGuard.getAttribute("data-role-id")).toBe(String(alternateRole!.id));
    delayedRoleResponseRelease();
    expect((await delayedResponsePromise).status()).toBe(200);
    await page.unroute(`**/api/gerit/v1/role-permissions/role/${leastPrivilegeRole.id}`);
    await expect.poll(() => selectedRoleWithStaleGuard.getAttribute("data-role-id")).toBe(String(alternateRole!.id));
    const restoreAssignedRoleResponse = page.waitForResponse((response) => response.status() === 200 && response.request().method() === "GET" && new URL(response.url()).pathname.replace(/\/+$/, "") === `/api/gerit/v1/role-permissions/role/${leastPrivilegeRole.id}`);
    await roleSelect.click();
    await page.getByRole("option", { name: leastPrivilegeRole.name, exact: true }).click();
    expect((await restoreAssignedRoleResponse).status()).toBe(200);
    await expect.poll(() => selectedRoleWithStaleGuard.getAttribute("data-role-id")).toBe(String(leastPrivilegeRole.id));
    expect(userRoleWriteRequests).toHaveLength(mutationCountBeforePreview);
    const associationRoute = `**/api/gerit/v1/user-roles/user/${userId}`;
    await page.route(associationRoute, async (route) => {
      if (route.request().method() !== "GET") { await route.continue(); return; }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([
        { id: assignedAssociation.id, userId, roleId: leastPrivilegeRole.id, roleName: leastPrivilegeRole.name },
        { id: Number(assignedAssociation.id) + 1, userId, roleId: alternateRole.id, roleName: alternateRole.name },
      ]) });
    });
    await page.reload();
    await expect(page.getByTestId("user-details-page-root")).toBeVisible();
    await page.getByRole("tab", { name: /permissions|permissões|permisos/i }).click();
    await expect(page.getByTestId("user-role-inconsistent")).toBeVisible();
    await expect(page.getByTestId("user-permissions-role")).toHaveCount(0);
    await expect(page.getByTestId("user-permissions-save-button")).toBeDisabled();
    expect(userRoleWriteRequests).toHaveLength(mutationCountBeforePreview);
    await page.unroute(associationRoute);
    await page.reload();
    await expect(page.getByTestId("user-details-page-root")).toBeVisible();
    await page.getByRole("tab", { name: /permissions|permissões|permisos/i }).click();
    await expect(page.getByTestId("user-permissions-role")).toContainText(leastPrivilegeRole.name);
    const mutationCountBeforePut = userRoleWriteRequests.length;
    await page.getByTestId("user-permissions-role").click();
    await page.getByRole("option", { name: replacementRole.name, exact: true }).click();
    await expect(page.getByTestId("user-role-replacement-pending")).toBeVisible();
    await expect(page.getByTestId("user-permissions-save-button")).toBeEnabled();
    expect(userRoleWriteRequests).toHaveLength(mutationCountBeforePut);
    if (process.env.E2E_VISUAL === "true") {
      for (const theme of ["light", "dark"] as const) {
        await applyUsersCaptureTheme(page, theme);
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.mouse.move(26, 28);
        await expect(page.locator("#gerit-e2e-pointer")).toHaveClass(/visible/);
        const name = `user-role-replacement-pending-${theme}-desktop.png`;
        const path = testInfo.outputPath("users-permissions-visual", name);
        await mkdir(dirname(path), { recursive: true });
        await page.screenshot({ path, fullPage: true, animations: "disabled", maskColor: "#e9eef4", mask: [page.getByTestId("user-profile-menu-root")] });
        await testInfo.attach(name, { path, contentType: "image/png" });
      }
      await applyUsersCaptureTheme(page, "light");
    }
    inventory.users[0].roleIds = [leastPrivilegeRole.id, replacementRole.id];
    await persistInventory();
    if (process.env.E2E_VISUAL === "true") { await applyUsersCaptureTheme(page, "dark"); await page.clock.pauseAt(new Date()); }
    const replacementResponsePromise = page.waitForResponse((response) => response.status() === 200 && response.request().method() === "PUT" && new URL(response.url()).pathname === `/api/gerit/v1/user-roles/user/${userId}/`);
    await page.getByTestId("user-permissions-save-button").click();
    const replacementResponse = await replacementResponsePromise;
    expect(replacementResponse.status()).toBe(200);
    expect(replacementResponse.request().postDataJSON()).toEqual({ roleId: replacementRole.id });
    const replacementBody = await replacementResponse.json() as { id?: number; userId?: number; roleId?: number };
    expect(replacementBody).toMatchObject({ id: assignedAssociation.id, userId, roleId: replacementRole.id });
    expect(userRoleWriteRequests.slice(mutationCountBeforePut).map(({ method }) => method)).toEqual(["PUT"]);
    const persistedReplacement = await api(page, "GET", `/api/gerit/v1/user-roles/user/${userId}`);
    expect(persistedReplacement).toMatchObject({ status: 200, body: [{ id: assignedAssociation.id, userId, roleId: replacementRole.id }] });
    inventory.users[0].roleId = replacementRole.id;
    inventory.users[0].roleIds = [leastPrivilegeRole.id, replacementRole.id];
    await persistInventory();
    const replacementToast = page.locator('[role="region"][aria-label^="Notifications"] [role="status"]').filter({ hasText: replacementRole.name });
    await expect(replacementToast).toHaveCount(1);
    await expect(replacementToast).toBeVisible();
    if (process.env.E2E_VISUAL === "true") {
      try { await capturePermissionToastEvidence(page, testInfo, "replacement-success", "dark", "status"); }
      finally { await page.clock.resume(); }
    }
    await expect(page.getByTestId("user-role-save-success")).toHaveCount(0);
    await expect(page.getByTestId("user-role-permissions")).toHaveAttribute("data-role-id", String(replacementRole.id));
    await expect(page.getByTestId("user-permissions-save-button")).toBeDisabled();
    await page.reload();
    await expect(page.getByTestId("user-details-page-root")).toBeVisible();
    await page.getByRole("tab", { name: /permissions|permissões|permisos/i }).click();
    await expect(page.getByTestId("user-permissions-role")).toContainText(replacementRole.name);
    await expect(page.getByTestId("user-role-permissions")).toHaveAttribute("data-role-id", String(replacementRole.id));
    if (process.env.E2E_VISUAL === "true") await applyUsersCaptureTheme(page, "light");
    const simulatedErrors = [
      { status: 403, message: /authorized|autorização|autorizado/i },
      { status: 404, message: /available|disponível|disponible/i },
      { status: 409, message: /changed|alterada|cambió/i },
      { status: 410, message: /assignment|associação|asignación/i },
    ];
    const replacementRoute = `**/api/gerit/v1/user-roles/user/${userId}/`;
    for (const simulated of simulatedErrors) {
      await page.getByTestId("user-permissions-role").click();
      await page.getByRole("option", { name: leastPrivilegeRole.name, exact: true }).click();
      await expect(page.getByTestId("user-role-replacement-pending")).toBeVisible();
      await expect(page.getByTestId("user-permissions-save-button")).toBeEnabled();
      const requestStart = userRoleWriteRequests.length;
      await page.route(replacementRoute, async (route) => {
        if (route.request().method() === "PUT") {
          await route.fulfill({ status: simulated.status, contentType: "application/json", body: JSON.stringify({ title: "Synthetic error response" }) });
        } else await route.continue();
      });
      const errorTheme = simulated.status === 403 ? "light" : "dark";
      if (process.env.E2E_VISUAL === "true") { if (simulated.status === 404) await applyUsersCaptureTheme(page, "dark"); await page.clock.pauseAt(new Date()); }
      const errorResponsePromise = page.waitForResponse((response) => response.status() === simulated.status && response.request().method() === "PUT" && new URL(response.url()).pathname === `/api/gerit/v1/user-roles/user/${userId}/`);
      await page.getByTestId("user-permissions-save-button").click();
      const errorResponse = await errorResponsePromise;
      expect(errorResponse.status()).toBe(simulated.status);
      const errorToast = page.locator('[role="region"][aria-label^="Notifications"] [role="alert"]').filter({ hasText: simulated.message }).last();
      await expect(errorToast).toHaveCount(1);
      await expect(errorToast).toBeVisible();
      await expect(page.locator('[role="region"][aria-label^="Notifications"] [role="status"]').filter({ hasText: leastPrivilegeRole.name })).toHaveCount(0);
      if (process.env.E2E_VISUAL === "true" && (simulated.status === 403 || simulated.status === 404)) {
        try { await capturePermissionToastEvidence(page, testInfo, `error-${simulated.status}`, errorTheme, "alert"); }
        finally { await page.clock.resume(); }
      }
      await expect(page.getByTestId("user-role-state-unknown")).toBeVisible();
      expect(userRoleWriteRequests.slice(requestStart).map(({ method }) => method)).toEqual(["PUT"]);
      expect(userRoleWriteRequests.slice(requestStart).every(({ body }) => JSON.stringify(body) === JSON.stringify({ roleId: leastPrivilegeRole.id }))).toBe(true);
      await page.unroute(replacementRoute);
      await page.getByRole("button", { name: /reload association|recarregar associação|recargar asociación/i }).click();
      await expect(page.getByTestId("user-permissions-role")).toContainText(replacementRole.name);
      await expect(page.getByTestId("user-permissions-save-button")).toBeDisabled();
      const currentAssociation = await api(page, "GET", `/api/gerit/v1/user-roles/user/${userId}`);
      expect(currentAssociation).toMatchObject({ status: 200, body: [{ id: assignedAssociation.id, userId, roleId: replacementRole.id }] });
    }
    await page.getByTestId("user-permissions-role").click();
    await page.getByRole("option", { name: leastPrivilegeRole.name, exact: true }).click();
    const networkRequestStart = userRoleWriteRequests.length;
    await page.route(replacementRoute, async (route) => {
      if (route.request().method() === "PUT") await route.abort("failed");
      else await route.continue();
    });
    const failedNetworkRequestPromise = new Promise<void>((resolve) => {
      const onFailed = (request: Request) => {
        if (request.method() !== "PUT" || new URL(request.url()).pathname !== `/api/gerit/v1/user-roles/user/${userId}/`) return;
        page.off("requestfailed", onFailed);
        resolve();
      };
      page.on("requestfailed", onFailed);
    });
    await page.getByTestId("user-permissions-save-button").click();
    await failedNetworkRequestPromise;
    const networkErrorToast = page.locator('[role="region"][aria-label^="Notifications"] [role="alert"]').filter({ hasText: /connection failure|falha de liga|error de conexión/i }).last();
    await expect(networkErrorToast).toHaveCount(1);
    await expect(networkErrorToast).toBeVisible();
    await expect(page.locator('[role="region"][aria-label^="Notifications"] [role="status"]').filter({ hasText: leastPrivilegeRole.name })).toHaveCount(0);
    await expect(page.getByTestId("user-role-state-unknown")).toBeVisible();
    expect(userRoleWriteRequests.slice(networkRequestStart).map(({ method }) => method)).toEqual(["PUT"]);
    await page.unroute(replacementRoute);
    await page.getByRole("button", { name: /reload association|recarregar associação|recargar asociación/i }).click();
    await expect(page.getByTestId("user-permissions-role")).toContainText(replacementRole.name);
    expect(await api(page, "GET", `/api/gerit/v1/user-roles/user/${userId}`)).toMatchObject({ status: 200, body: [{ id: assignedAssociation.id, userId, roleId: replacementRole.id }] });
    await page.getByRole("tab", { name: /user|utilizador|usuário|usuario/i }).click();
    expect(await api(page, "GET", `/api/gerit/v1/users/${userId}`)).toMatchObject({ status: 200, body: { isActive: true } });
    const formStatusSwitch = page.getByRole("switch", { name: /status|estado/i });
    await expect(formStatusSwitch).toBeChecked();
    await formStatusSwitch.click();
    await expect(formStatusSwitch).not.toBeChecked();
    await expect.poll(async () => (await api(page, "GET", `/api/gerit/v1/users/${userId}`)).body).toMatchObject({ isActive: true });
    await page.getByTestId("user-details-page-root").getByRole("button", { name: backToUsersLabel }).filter({ hasText: backToUsersLabel }).click();
    await expect(page).toHaveURL(/\/users\/$/);
    await expect.poll(async () => (await api(page, "GET", `/api/gerit/v1/users/${userId}`)).body).toMatchObject({ isActive: true });
    await page.goto(`/users/${userId}/`);
    await expect(page.getByTestId("user-details-page-root")).toBeVisible();
    await expect(formStatusSwitch).toBeChecked();
    await formStatusSwitch.click();
    const deactivateFormResponsePromise = page.waitForResponse((response) => response.request().method() === "PUT" && new URL(response.url()).pathname.replace(/\/+$/, "") === `/api/gerit/v1/users/${userId}`);
    await page.getByRole("button", { name: saveLabel }).click();
    const deactivateFormResponse = await deactivateFormResponsePromise;
    expect((deactivateFormResponse.request().postDataJSON() as Record<string, unknown>).isActive).toBe(false);
    await expect.poll(async () => (await api(page, "GET", `/api/gerit/v1/users/${userId}`)).body).toMatchObject({ isActive: false });
    await page.reload();
    await expect(page.getByTestId("user-details-page-root")).toBeVisible();
    await expect(formStatusSwitch).not.toBeChecked();
    await formStatusSwitch.click();
    const activateFormResponsePromise = page.waitForResponse((response) => response.request().method() === "PUT" && new URL(response.url()).pathname.replace(/\/+$/, "") === `/api/gerit/v1/users/${userId}`);
    await page.getByRole("button", { name: saveLabel }).click();
    const activateFormResponse = await activateFormResponsePromise;
    expect((activateFormResponse.request().postDataJSON() as Record<string, unknown>).isActive).toBe(true);
    await expect.poll(async () => (await api(page, "GET", `/api/gerit/v1/users/${userId}`)).body).toMatchObject({ isActive: true });
    await expect(page.getByLabel(userNameLabel)).toHaveValue(primaryName);
    await expect(page.getByLabel(emailLabel)).toHaveValue(primaryEmail);
    await expect(page.getByLabel(phoneLabel)).toBeVisible();
    await expect(page.getByText(/no image selected|sem imagem|sin imagen/i)).toBeVisible();
    await expect(page.locator('input[type="url"]')).toHaveCount(0);
    const fixtureImageUrl = new URL("/__e2e__/missing-users-image-" + unique + ".png", page.url()).toString();
    const seedImage = await api(page, "PUT", "/api/gerit/v1/users/" + userId, { name: primaryName, email: primaryEmail, phoneNumber: "+351 910 000 000", urlImage: fixtureImageUrl });
    expect(seedImage).toMatchObject({ status: 200, body: true });
    await page.reload();
    await expect(page.getByTestId("user-details-page-root")).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: /could not load|não foi possível|no se pudo cargar/i })).toBeVisible();
    await fileInput.setInputFiles({ name: "pending-local.png", mimeType: "image/png", buffer: validPng });
    await expect(saveButton).toBeDisabled();
    await imageSection.getByRole("button", { name: /remove image|remover imagem|eliminar imagem/i }).click();
    await expect(saveButton).toBeEnabled();
    await expect(page.getByRole("status").filter({ hasText: /could not load|não foi possível|no se pudo cargar/i })).toBeVisible();
    await page.getByLabel(userNameLabel).fill(editedName);
    await page.getByLabel(emailLabel).fill(editedEmail);
    await page.getByLabel(phoneLabel).fill("+351 210 000 000");
    const updateResponsePromise = page.waitForResponse((response) =>
      response.status() === 200 && response.request().method() === "PUT" &&
      new URL(response.url()).pathname.replace(/\/+$/, "") === `/api/gerit/v1/users/${userId}`);
    await page.getByRole("button", { name: saveLabel }).click();
    const updateResponse = await updateResponsePromise;
    expect(updateResponse.status()).toBe(200);
    expect((updateResponse.request().postDataJSON() as Record<string, unknown>).isActive).toBe(true);
    expect(await updateResponse.json()).toBe(true);
    const persisted = await api(page, "GET", `/api/gerit/v1/users/${userId}`);
    expect(persisted.status).toBe(200);
    expect(persisted.body).toMatchObject({ id: userId, name: editedName, email: editedEmail, phoneNumber: "+351 210 000 000", urlImage: fixtureImageUrl });

    const preservedImage = await api(page, "GET", "/api/gerit/v1/users/" + userId);
    expect(preservedImage).toMatchObject({ status: 200, body: { urlImage: fixtureImageUrl } });
    await imageSection.getByRole("button", { name: /remove image|remover imagem|eliminar imagem/i }).click();
    const removeImageResponsePromise = page.waitForResponse((response) => response.status() === 200 && response.request().method() === "PUT" && new URL(response.url()).pathname.replace(/\/+$/, "") === "/api/gerit/v1/users/" + userId);
    await page.getByRole("button", { name: saveLabel }).click();
    const removeImageResponse = await removeImageResponsePromise;
    expect(await removeImageResponse.json()).toBe(true);
    expect(removeImageResponse.request().postDataJSON()).toMatchObject({ urlImage: null, email: editedEmail });
    expect(await api(page, "GET", "/api/gerit/v1/users/" + userId)).toMatchObject({ status: 200, body: { urlImage: null } });
    await page.reload();
    await expect(page.getByText(/no image selected|sem imagem|sin imagen/i)).toBeVisible();
    await page.getByTestId("user-details-page-root").getByRole("button", { name: backToUsersLabel }).filter({ hasText: backToUsersLabel }).click();
    await expect(page).toHaveURL(/\/users\/$/);

    const search = page.getByPlaceholder(searchPlaceholder);
    await search.fill(editedEmail);
    const primaryRow = page.getByRole("row").filter({ hasText: editedEmail });
    await expect(primaryRow).toBeVisible();
    await expect(primaryRow.getByRole("button")).toHaveCount(3);
    await primaryRow.getByRole("button", { name: /edit|editar/i }).click();
    await expect(page).toHaveURL(new RegExp(`/users/${userId}/$`));
    await expect(page.getByLabel(emailLabel)).toHaveValue(editedEmail);
    await page.getByTestId("user-details-page-root").getByRole("button", { name: backToUsersLabel }).filter({ hasText: backToUsersLabel }).click();
    await expect(page).toHaveURL(/\/users\/$/);
    await search.fill(editedEmail);

    const deactivateRow = page.getByRole("row").filter({ hasText: editedEmail });
    await deactivateRow.getByRole("button", { name: /deactivate|desativar|desactivar/i }).click();
    await expect.poll(async () => (await api(page, "GET", `/api/gerit/v1/users/${userId}`)).body).toMatchObject({ isActive: false });
    const activateRow = page.getByRole("row").filter({ hasText: editedEmail });
    await activateRow.getByRole("button", { name: /activate|ativar|activar/i }).click();
    await expect.poll(async () => (await api(page, "GET", `/api/gerit/v1/users/${userId}`)).body).toMatchObject({ isActive: true });

    const detailResponsePromise = page.waitForResponse((response) => response.status() === 200 && response.request().method() === "GET" && new URL(response.url()).pathname.replace(/\/+$/, "") === `/api/gerit/v1/users/${userId}`);
    await page.getByRole("row").filter({ hasText: editedEmail }).click();
    await detailResponsePromise;
    await expect(page).toHaveURL(new RegExp(`/users/${userId}/$`));
    await expect(page.getByLabel(userNameLabel)).toHaveValue(editedName);
    await page.getByTestId("user-details-page-root").getByRole("button", { name: backToUsersLabel }).filter({ hasText: backToUsersLabel }).click();
    await expect(page).toHaveURL(/\/users\/$/);

    await page.getByRole("button", { name: /add|adicionar|agregar/i }).click();
    await expect(page).toHaveURL(/\/users\/new\/$/);
    await expect(page.getByTestId("users-create-page-root")).toBeVisible();
    const inactiveSwitch = page.getByRole("switch", { name: /status|estado/i });
    await expect(inactiveSwitch).toBeChecked();
    await inactiveSwitch.click();
    await expect(inactiveSwitch).not.toBeChecked();
    await page.getByLabel(userNameLabel).fill(inactiveName);
    await page.getByLabel(emailLabel).fill(inactiveEmail);
    await page.getByLabel(phoneLabel).fill("+351 910 000 001");
    await page.locator("#user-password").fill(csvPassword);
    await page.locator("#user-confirm-password").fill(csvPassword);
    inventory.users[1].createAttempted = true;
    await persistInventory();
    const inactiveCreateResponsePromise = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.replace(/\/+$/, "") === "/api/gerit/v1/users");
    await page.getByRole("button", { name: saveLabel }).click();
    const inactiveCreateResponse = await inactiveCreateResponsePromise;
    const inactiveCreateBody = await inactiveCreateResponse.json().catch(() => null) as { id?: unknown } | null;
    expect((inactiveCreateResponse.request().postDataJSON() as Record<string, unknown>).isActive).toBe(false);
    inventory.users[1].createSucceeded = inactiveCreateResponse.status() === 201 && Number.isInteger(inactiveCreateBody?.id) && Number(inactiveCreateBody?.id) > 0;
    if (typeof inactiveCreateBody?.id === "number" && Number.isInteger(inactiveCreateBody.id) && inactiveCreateBody.id > 0) inventory.users[1].id = inactiveCreateBody.id;
    await persistInventory();
    expect(inactiveCreateResponse.status()).toBe(201);
    if (!inactiveCreateBody || typeof inactiveCreateBody.id !== "number" || !Number.isInteger(inactiveCreateBody.id) || inactiveCreateBody.id <= 0) throw new Error("Inactive create response did not include a valid user ID.");
    expect(await api(page, "GET", `/api/gerit/v1/users/${inactiveCreateBody.id}`)).toMatchObject({ status: 200, body: { id: inactiveCreateBody.id, isActive: false } });
    await expect(inactiveSwitch).not.toBeChecked();
    await page.getByTestId("user-details-page-root").getByRole("button", { name: backToUsersLabel }).filter({ hasText: backToUsersLabel }).click();
    await expect(page).toHaveURL(/\/users\/$/);

    const csvRows = ["Name;Email;Password;PhoneNumber", ...csvNames.map((name, index) => `${name};${inventory.users[index + 2].email};${csvPassword};+351 910 000 ${String(index + 1).padStart(4, "0")}`)];
    const csvBody = Buffer.from(`\uFEFF${csvRows.join("\n")}\n`, "utf8");
    for (const entry of inventory.users.slice(2)) entry.createAttempted = true;
    await persistInventory();
    const bulkResponsePromise = page.waitForResponse((response) =>
      response.status() === 200 && response.request().method() === "POST" &&
      new URL(response.url()).pathname.replace(/\/+$/, "") === "/api/gerit/v1/users/bulk-upload");
    await page.locator("#users-csv-upload").setInputFiles({ name: "users-e2e.csv", mimeType: "text/csv", buffer: csvBody });
    const bulkResponse = await bulkResponsePromise;
    const bulkResult = await bulkResponse.json().catch(() => null);
    const bulkSucceeded = bulkResponse.status() === 200 && bulkResult === true;
    for (const entry of inventory.users.slice(2)) entry.createSucceeded = bulkSucceeded;
    await persistInventory();
    expect(bulkResponse.status()).toBe(200);
    expect(bulkResult).toBe(true);
    const csvReconciliation = await reconcileUsersInventory(inventory.users.slice(2), cleanupApi.list, () => true);
    for (const entry of inventory.users.slice(2)) entry.id = csvReconciliation.get(entry.key)?.id ?? null;
    await persistInventory();

    await search.fill(editedEmail);
    await expect(page.getByRole("row").filter({ hasText: editedName })).toBeVisible();
    await expect.poll(() => queryUrls.at(-1)?.searchParams.get("Search")).toBe(editedEmail);
    await search.fill(prefix);
    await expect(page.getByRole("row").filter({ hasText: editedName })).toBeVisible();
    await expect.poll(() => queryUrls.at(-1)?.searchParams.get("PageSize")).toBe("10");
    await expect.poll(() => queryUrls.at(-1)?.searchParams.get("Search")).toBe(prefix);
    await statusFilter.click();
    await page.getByRole("option", { name: inactiveLabel }).click();
    await expect.poll(() => queryUrls.at(-1)?.searchParams.get("IsActive")).toBe("false");
    await expect(page.getByRole("row").filter({ hasText: inactiveName })).toBeVisible();
    await statusFilter.click();
    await page.getByRole("option", { name: activeLabel }).click();
    await expect.poll(() => queryUrls.at(-1)?.searchParams.get("IsActive")).toBe("true");
    await expect(page.getByRole("row").filter({ hasText: editedName })).toBeVisible();
    await statusFilter.click();
    await page.getByRole("option", { name: allLabel }).click();
    await expect.poll(() => queryUrls.at(-1)?.searchParams.has("IsActive")).toBe(false);
    await expect.poll(async () => {
      const response = await api(page, "GET", `/api/gerit/v1/users/paged?Search=${encodeURIComponent(prefix)}&PageNumber=1&PageSize=20&SortBy=Name&SortDirection=asc`);
      const body = response.body as { totalItems?: number } | null;
      return body?.totalItems;
    }).toBe(12);
    await expect(page.getByRole("button", { name: /next|seguinte|próximo|siguiente/i })).toBeEnabled();
    await page.getByRole("button", { name: /next|seguinte|próximo|siguiente/i }).click();
    await expect.poll(() => queryUrls.at(-1)?.searchParams.get("PageNumber")).toBe("2");
    await expect(page.getByRole("row").filter({ hasText: editedName })).toHaveCount(0);
    await page.getByRole("button", { name: /previous|anterior/i }).click();
    await expect.poll(() => queryUrls.at(-1)?.searchParams.get("PageNumber")).toBe("1");
    await search.fill(editedEmail);
    const deleteRow = page.getByRole("row").filter({ hasText: editedEmail });
    await page.goto(`/users/${userId}/`);
    await expect(page.getByTestId("user-details-page-root")).toBeVisible();
    const removalTab = page.getByRole("tab", { name: /permissions|permissões|permisos/i });
    await removalTab.click();
    const removalPanel = page.getByTestId("user-permissions-panel");
    await expect(removalPanel.getByTestId("user-role-assigned-status")).toBeVisible();
    const removeRoleButton = removalPanel.getByTestId("user-permissions-remove-button");
    await expect(removeRoleButton).toBeEnabled();
    const beforeCancelWrites = userRoleWriteRequests.length;
    await removeRoleButton.click();
    const removeDialog = page.getByRole("alertdialog");
    await expect(removeDialog).toBeVisible();
    await removeDialog.getByRole("button", { name: /cancel|cancelar/i }).click();
    await expect(removeDialog).toBeHidden();
    expect(userRoleWriteRequests).toHaveLength(beforeCancelWrites);
    expect(await api(page, "GET", `/api/gerit/v1/user-roles/user/${userId}`)).toMatchObject({ status: 200, body: [{ userId, roleId: inventory.users[0].roleId }] });
    await removeRoleButton.click();
    const removeConfirmDialog = page.getByRole("alertdialog");
    await expect(removeConfirmDialog).toBeVisible();
    const roleRemoveResponsePromise = page.waitForResponse((response) => response.status() === 200 && response.request().method() === "DELETE" && new URL(response.url()).pathname.replace(/\/+$/, "") === `/api/gerit/v1/user-roles/users/${userId}/roles/${inventory.users[0].roleId}`);
    await removeConfirmDialog.getByRole("button", { name: /remove role|remover perfil|eliminar perfil/i }).click();
    const roleRemoveResponse = await roleRemoveResponsePromise;
    expect(roleRemoveResponse.status()).toBe(200);
    await expect(removalPanel.getByTestId("user-role-empty")).toBeVisible();
    await expect(removalPanel.getByTestId("user-role-permissions")).toHaveCount(0);
    const roleCleanupVerification = await api(page, "GET", `/api/gerit/v1/user-roles/user/${userId}`);
    expect(roleCleanupVerification).toMatchObject({ status: 200, body: [] });
    await page.reload();
    await expect(page.getByTestId("user-details-page-root")).toBeVisible();
    await removalTab.click();
    await expect(page.getByTestId("user-role-empty")).toBeVisible();
    expect(await api(page, "GET", `/api/gerit/v1/user-roles/user/${userId}`)).toMatchObject({ status: 200, body: [] });
    inventory.users[0].roleCleanupVerified = true;
    await persistInventory();
    await page.goto("/users/");
    await expect(page.getByTestId("users-page-root")).toBeVisible();
    await deleteRow.getByRole("button", { name: deleteLabel }).click();
    const confirmDialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    await expect(confirmDialog).toBeVisible();
    const deleteResponsePromise = page.waitForResponse((response) => response.status() === 200 && response.request().method() === "DELETE" && new URL(response.url()).pathname.replace(/\/+$/, "") === `/api/gerit/v1/users/${userId}`);
    await confirmDialog.getByRole("button", { name: deleteLabel }).click();
    const primaryDeleteResponse = await deleteResponsePromise;
    inventory.users[0].deleteStatus = primaryDeleteResponse.status();
    expect(primaryDeleteResponse.status()).toBe(200);
    await expect.poll(async () => (await api(page, "GET", `/api/gerit/v1/users/${userId}`)).status).toBe(410);
    inventory.users[0].getStatus = 410;
    inventory.users[0].deleted = true;
    await persistInventory();
    await expect(page).toHaveURL(/\/users\/$/);
    if (process.env.E2E_VISUAL === "true") expect(visualCaptureNames).toHaveLength(12);
    expect(preferenceWriteMethods.every((method) => method === "POST" || method === "PUT")).toBe(true);

  } finally {
    if (authenticated && inventory.users.some((entry) => entry.createAttempted)) {
      cleanupResult = await cleanupUsersInventory(inventory, cleanupApi, persistInventory);
    } else if (inventory.users.some((entry) => entry.createAttempted)) {
      inventory.errors.push("Mutation was attempted but authenticated cleanup could not run.");
      inventory.state = "cleanup-failed";
      cleanupResult = { ok: false, errors: [...inventory.errors] };
      await persistInventory();
    } else {
      await persistInventory();
    }
    await testInfo.attach("users-cleanup-inventory", { path: inventoryPath, contentType: "application/json" });
  }
  await Promise.all(authChecks);
  expect(missingAuth, "Users API requests without bearer authentication").toEqual([]);
  expect(formStatusPatchRequests, "Form status changes must use PUT, not PATCH").toEqual([]);
  expect(hubGridStatusPatchRequests, "HubGrid fast status actions must retain their PATCH endpoints").toEqual(["deactivate", "activate"]);
  if (process.env.E2E_VISUAL === "true") {
    expect(visualCaptureNames).toHaveLength(12);
    expect(preferenceWriteMethods.length, "Theme changes must be intercepted before reaching QA").toBeGreaterThan(0);
  }
  expect(tenantFields, "Users request included an explicit tenant field").toEqual([]);
  expect(unsafeImageUrls, "Local blob/data URLs must never be sent to the Users API").toEqual([]);
  expect(cleanupResult.errors, "Deterministic cleanup failures").toEqual([]);
  expect(cleanupResult.ok, "Every created Users record must be reconciled and verified as soft-deleted").toBe(true);
});
