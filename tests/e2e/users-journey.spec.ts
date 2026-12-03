import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { authenticateFromLogin } from "./helpers/auth";
import { installVisualPointer } from "./helpers/visual-pointer";
import { authorizeUsersQaMutations } from "../users/users-e2e-authorization";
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
      if (!roles.some((r) => typeof r === "string" && ["admin", "backoffice"].includes(r.trim().toLowerCase()))) return ["Admin/BackOffice role"];
      const entry = Object.entries(claims.permissions ?? {}).find(([resource]) => resource.trim().toLowerCase() === "users")?.[1];
      const actions = Array.isArray(entry) ? entry.filter((a): a is string => typeof a === "string").map((a) => a.trim().toLowerCase()) : [];
      return ["getpaged", "getby", "create", "update", "activate", "deactivate", "delete", "bulkupload"].filter((a) => !actions.includes(a));
    } catch { return ["readable permission claims"]; }
  });
}

test("Users canonical CRUD, tenant-scoped auth, status filters, CSV, and deterministic cleanup", async ({ page }, testInfo) => {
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
  const formStatusPatchRequests: string[] = [];
  const hubGridStatusPatchRequests: string[] = [];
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
      { key: "primary", email: primaryEmail, alternateEmails: [editedEmail], expectedNames: [primaryName, editedName], id: null, createAttempted: false, createSucceeded: false, deleted: false, deleteStatus: null, getStatus: null },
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
  };

  page.on("request", (request) => {
    const url = new URL(request.url());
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

    const firstDataRow = page.getByRole("row").nth(1);
    await expect(firstDataRow.getByRole("button")).toHaveCount(3);
    await page.getByRole("button", { name: /add|adicionar|agregar/i }).click();
    await expect(page).toHaveURL(/\/users\/new\/$/);
    await expect(page.getByTestId("users-create-page-root")).toBeVisible();
    await expect(page.getByRole("switch", { name: /status|estado/i })).toBeChecked();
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
    visualCaptureNames.push(...await captureUsersFormMatrix(page, testInfo, "other-user", "user-details-page-root"));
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
