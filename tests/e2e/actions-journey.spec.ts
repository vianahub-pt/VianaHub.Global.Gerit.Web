import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";
import {
  beginActionsConflict, beginActionsCreate, cleanupOwnedActions, confirmActionsDelete,
  markActionsDeleteAttempted, readActionsCleanupManifest, reconcileActionsConflict,
  reconcileActionsCreate, registerOwnedAction, resolveActionsConflict,
} from "../../scripts/e2e/actions-cleanup.mjs";
import { authenticateFromLogin } from "./helpers/auth";

const reportDirectory = resolve(".e2e-debug/actions-journey");
const manifestPath = resolve(reportDirectory, "cleanup-manifest.json");
const menuSectionLabel = /^(administration|administração|administración)$/i;
const actionsLabel = /^(actions|ações|acciones)$/i;
const nameLabel = /^(name|nome|nombre)$/i;
const descriptionLabel = /^(description|descrição|descripción|descripcion)$/i;
const searchLabel = /^(search by name or description|pesquisar por nome ou descrição|buscar por nome ou descrição|buscar por nombre o descripción)$/i;
const allowedApiOrigin = "https://gerit-api.vianahub.pt";

interface ApiResult { status: number; body: any }
interface Owner {
  userId: number; tenantId: number; refreshToken: string;
  identityMatches: boolean; roles: string[]; grants: string[];
}

async function capture(page: Page, testInfo: TestInfo, file: string) {
  const image = await page.screenshot({ fullPage: true, animations: "disabled" });
  await testInfo.attach(file, { body: image, contentType: "image/png" });
  await mkdir(resolve(reportDirectory, "screenshots"), { recursive: true });
  await writeFile(resolve(reportDirectory, "screenshots", file), image);
}

async function identityFromSession(page: Page, email: string): Promise<Owner | null> {
  return page.evaluate((configuredEmail) => {
    try {
      const session = JSON.parse(localStorage.getItem("gerit.auth.session.v1") ?? "null") as {
        userId?: unknown; tenantId?: unknown; email?: unknown; accessToken?: unknown; refreshToken?: unknown;
      } | null;
      if (!session || !Number.isSafeInteger(session.userId) || !Number.isSafeInteger(session.tenantId) ||
        typeof session.email !== "string" || typeof session.accessToken !== "string" ||
        typeof session.refreshToken !== "string") return null;
      const encoded = session.accessToken.split(".")[1];
      if (!encoded) return null;
      const claims = JSON.parse(atob(encoded.replace(/-/g, "+").replace(/_/g, "/"))) as {
        sub?: unknown; tenant_id?: unknown; email?: unknown; role?: unknown; permissions?: Record<string, unknown>;
      };
      const configured = configuredEmail.trim().toLowerCase();
      const roles = (Array.isArray(claims.role) ? claims.role : [claims.role])
        .map((item) => String(item).trim().toLowerCase());
      const actionPermission = Object.entries(claims.permissions ?? {}).find(([resource]) =>
        resource.trim().toLowerCase().replace(/[\s_-]/g, "") === "actions");
      const grants = Array.isArray(actionPermission?.[1])
        ? actionPermission[1].map((grant) => String(grant).trim().toLowerCase().replace(/[\s_-]/g, ""))
        : [];
      return {
        userId: session.userId as number, tenantId: session.tenantId as number,
        refreshToken: session.refreshToken,
        identityMatches: session.email.trim().toLowerCase() === configured &&
          (typeof claims.email !== "string" || claims.email.trim().toLowerCase() === configured) &&
          Number(claims.sub) === session.userId && Number(claims.tenant_id) === session.tenantId,
        roles, grants,
      };
    } catch { return null; }
  }, email);
}

function assertMutationAuthority(owner: Owner | null): asserts owner is Owner {
  const required = ["getpaged", "getby", "create", "update", "activate", "deactivate", "delete"];
  if (!owner?.identityMatches || !["admin", "backoffice"].some((role) => owner.roles.includes(role)) ||
    required.some((grant) => !owner.grants.includes(grant))) {
    throw new Error("Actions QA identity, tenant, authorized role or required grants were not verified before mutation.");
  }
}

async function refresh(request: APIRequestContext, owner: Owner) {
  const response = await request.post("/api/auth/refresh/", {
    data: { tenantId: owner.tenantId, refreshToken: owner.refreshToken },
    headers: { "Content-Type": "application/json" },
  });
  const body = await response.json().catch(() => null) as {
    accessToken?: unknown; refreshToken?: unknown; userId?: unknown; tenantId?: unknown;
  } | null;
  if (response.status() !== 200 || typeof body?.accessToken !== "string" ||
    typeof body.refreshToken !== "string" || body.userId !== owner.userId || body.tenantId !== owner.tenantId) {
    throw new Error("Actions session refresh failed to preserve the verified identity and tenant.");
  }
  owner.refreshToken = body.refreshToken;
  return { accessToken: body.accessToken };
}

async function apiViaUi(page: Page, method: string, path: string, body?: unknown): Promise<ApiResult> {
  return page.evaluate(async ({ method, path, body }) => {
    const session = JSON.parse(localStorage.getItem("gerit.auth.session.v1") ?? "null") as { accessToken?: string } | null;
    const response = await fetch(path, {
      method,
      headers: {
        ...(session?.accessToken ? { Authorization: "Bearer " + session.accessToken } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, { method, path, body });
}

async function listExact(request: APIRequestContext, token: string, name: string): Promise<ApiResult> {
  const query = "/api/gerit/v1/actions/paged?Search=" + encodeURIComponent(name) +
    "&PageSize=100&SortBy=Name&SortDirection=asc";
  const first = await request.get(query + "&PageNumber=1", { headers: { Authorization: "Bearer " + token } });
  const firstBody = await first.json().catch(() => null) as {
    items?: Array<{ id: number; name: string }>; totalPages?: number;
  } | null;
  if (first.status() !== 200 || !Array.isArray(firstBody?.items) ||
    !Number.isSafeInteger(firstBody.totalPages) || firstBody.totalPages! < 0 || firstBody.totalPages! > 100) {
    return { status: first.status(), body: firstBody };
  }
  const items = [...firstBody.items];
  for (let pageNumber = 2; pageNumber <= firstBody.totalPages!; pageNumber += 1) {
    const response = await request.get(query + "&PageNumber=" + pageNumber, { headers: { Authorization: "Bearer " + token } });
    const body = await response.json().catch(() => null) as { items?: Array<{ id: number; name: string }> } | null;
    if (response.status() !== 200 || !Array.isArray(body?.items)) return { status: response.status(), body };
    items.push(...body.items);
  }
  return { status: 200, body: { ...firstBody, items } };
}

async function listExactViaUi(page: Page, name: string): Promise<ApiResult> {
  const query = "/api/gerit/v1/actions/paged?Search=" + encodeURIComponent(name) +
    "&PageSize=100&SortBy=Name&SortDirection=asc";
  const first = await apiViaUi(page, "GET", query + "&PageNumber=1") as ApiResult & {
    body: { items?: Array<{ id: number; name: string }>; totalPages?: number } | null;
  };
  if (first.status !== 200 || !Array.isArray(first.body?.items) ||
    !Number.isSafeInteger(first.body.totalPages) || first.body.totalPages! < 0 || first.body.totalPages! > 100) return first;
  const items = [...first.body.items];
  for (let pageNumber = 2; pageNumber <= first.body.totalPages!; pageNumber += 1) {
    const response = await apiViaUi(page, "GET", query + "&PageNumber=" + pageNumber) as ApiResult & {
      body: { items?: Array<{ id: number; name: string }> } | null;
    };
    if (response.status !== 200 || !Array.isArray(response.body?.items)) return response;
    items.push(...response.body.items);
  }
  return { status: 200, body: { ...first.body, items } };
}

async function detail(request: APIRequestContext, token: string, id: number): Promise<ApiResult> {
  const response = await request.get("/api/gerit/v1/actions/" + id + "/", {
    headers: { Authorization: "Bearer " + token },
  });
  return { status: response.status(), body: await response.json().catch(() => null) };
}

test("Actions real QA CRUD, lifecycle, conflict and persistent cleanup", async ({ page, request }, testInfo) => {
  test.skip(process.env.CI === "true", "Actions real QA mutations are restricted to an explicitly approved local Windows-host run.");
  test.setTimeout(240_000);
  if (process.env.CI === "true" || process.env.E2E_MUTATING_APPROVED !== "true" ||
    process.env.E2E_ACTIONS_QA_MUTATION_APPROVAL !== "true") {
    throw new Error("Actions QA mutations require both explicit local per-run approvals; CI remains nonmutating.");
  }
  if (process.env.E2E_BASE_URL !== "http://127.0.0.1:3100" ||
    new URL(process.env.GERIT_API_BASE_URL ?? "").origin !== allowedApiOrigin) {
    throw new Error("Actions QA journey requires the authorized local Web proxy and QA API destination.");
  }
  const previous = await readActionsCleanupManifest(manifestPath);
  if (previous.status !== "clear") throw new Error("Pending or invalid Actions cleanup blocks this run before authentication or mutation.");

  const executionId = randomUUID();
  const marker = "E2E-ACTION-" + executionId;
  const description = marker + " description";
  const updatedDescription = marker + " updated";
  const evidence: Record<string, unknown> = {};
  const mutations: Array<{ method: string; path: string }> = [];
  let owner: Owner | null = null;
  let actionId: number | null = null;
  let deletionVerified = false;

  try {
    await authenticateFromLogin(page);
    evidence.loginHttp = 200;
    owner = await identityFromSession(page, process.env.E2E_USER_EMAIL ?? "");
    assertMutationAuthority(owner);

    const markerCheck = await listExactViaUi(page, marker);
    evidence.markerPrecheck = markerCheck.status;
    if (markerCheck.status !== 200 || markerCheck.body?.items?.some((item: { name: string }) => item.name === marker)) {
      throw new Error("Unique Actions marker precheck failed or marker already exists; no mutation started.");
    }

    page.on("request", (event) => {
      const url = new URL(event.url());
      if (["POST", "PUT", "PATCH", "DELETE"].includes(event.method()) &&
        url.pathname.startsWith("/api/gerit/v1/actions")) {
        mutations.push({ method: event.method(), path: url.pathname });
      }
    });

    const sidebar = page.getByTestId("desktop-sidebar");
    await expect(sidebar).toBeVisible();
    const section = sidebar.getByRole("button", { name: menuSectionLabel });
    if (await section.getAttribute("aria-expanded") === "false") await section.click();
    await expect(section).toHaveAttribute("aria-expanded", "true");
    const groupId = await section.getAttribute("aria-controls");
    if (!groupId) throw new Error("Administration menu group has no controlled section.");
    const actionsLink = sidebar.locator('[id="' + groupId + '"]').getByRole("link", { name: actionsLabel });
    await expect(actionsLink).toHaveAttribute("href", /\/actions\/?$/);
    await actionsLink.click();
    await expect(page).toHaveURL(/\/actions\/$/);
    await expect(page.getByTestId("actions-page-root")).toBeVisible();
    await expect(page.getByRole("table")).toBeVisible();

    const search = page.getByPlaceholder(searchLabel);
    const listResponse = await apiViaUi(page, "GET",
      "/api/gerit/v1/actions/paged?Search=&IsActive=true&PageNumber=1&PageSize=100&SortBy=Name&SortDirection=asc");
    evidence.searchAndActiveFilter = listResponse.status;
    expect(listResponse.status).toBe(200);
    expect(Array.isArray(listResponse.body?.items)).toBe(true);
    expect(listResponse.body.items.every((item: { isActive: boolean }) => item.isActive)).toBe(true);
    expect(listResponse.body).toMatchObject({ pageNumber: 1, pageSize: 100 });

    await page.getByRole("button", { name: /add|adicionar|agregar/i }).click();
    await expect(page).toHaveURL(/\/actions\/new\/$/);
    await expect(page.getByTestId("action-fields-section")).toBeVisible();
    const state = page.getByTestId("action-is-active-switch");
    await expect(state).toBeChecked();

    await capture(page, testInfo, "actions-create-light.png");
    const wasDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await capture(page, testInfo, "actions-create-dark.png");
    await page.evaluate((restoreDark) => document.documentElement.classList.toggle("dark", restoreDark), wasDark);
    const desktopSize = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    await page.setViewportSize({ width: 390, height: 844 });
    await capture(page, testInfo, "actions-create-mobile.png");
    await page.setViewportSize(desktopSize);
    await page.getByLabel(nameLabel).fill(marker);
    await page.getByLabel(descriptionLabel).fill(description);

    await beginActionsCreate(manifestPath, {
      name: marker, userId: owner.userId, tenantId: owner.tenantId, executionId,
    });
    const postPromise = page.waitForResponse((response) =>
      response.request().method() === "POST" && response.status() === 201 &&
      new URL(response.url()).pathname.replace(/\/$/, "") === "/api/gerit/v1/actions");
    await page.getByRole("button", { name: /save|guardar|salvar/i }).click();
    const created = await postPromise;
    evidence.createHttp = created.status();
    const createBody = await created.json() as { id?: unknown };
    if (!Number.isSafeInteger(createBody.id)) throw new Error("Actions POST 201 did not return a numeric ID.");
    actionId = createBody.id as number;
    await registerOwnedAction(manifestPath, {
      id: actionId, name: marker, userId: owner.userId, tenantId: owner.tenantId, executionId, createHttp: 201,
    });
    expect(created.request().postDataJSON()).toEqual({ name: marker, description, isActive: true });
    expect(created.request().postData() ?? "").not.toMatch(/tenantid/i);
    await expect(page).toHaveURL(/\/actions\/$/);
    await expect(page.getByRole("status").filter({
      hasText: /action created successfully|ação criada com sucesso|acción creada correctamente/i,
    }).first()).toBeVisible();

    let read = await apiViaUi(page, "GET", "/api/gerit/v1/actions/" + actionId + "/");
    evidence.createReadHttp = read.status;
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({
      id: actionId, name: marker, description, isActive: true, createdBy: owner.userId,
    });

    await search.fill(marker);
    const row = page.getByRole("row").filter({ hasText: marker });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: /edit|editar/i }).click();
    const nameInput = page.getByTestId("action-name-value");
    await expect(nameInput).toHaveValue(marker);
    await expect(nameInput).toBeEnabled();
    await expect(nameInput).toHaveAttribute("readonly", "");
    await nameInput.selectText();
    await expect.poll(() => nameInput.evaluate(
      (element, expectedLength) => (element as HTMLInputElement).selectionStart === 0 &&
        (element as HTMLInputElement).selectionEnd === expectedLength,
      marker.length,
    )).toBe(true);
    await expect(state).toBeChecked();
    await capture(page, testInfo, "actions-edit-light-active.png");
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await capture(page, testInfo, "actions-edit-dark-active.png");
    await page.evaluate((restoreDark) => document.documentElement.classList.toggle("dark", restoreDark), wasDark);

    await page.getByTestId("action-description-field").locator("textarea").fill(updatedDescription);
    await state.click();
    await expect(state).not.toBeChecked();
    await capture(page, testInfo, "actions-edit-inactive.png");
    expect(mutations.filter((item) => ["PUT", "PATCH"].includes(item.method))).toHaveLength(0);

    const putPromise = page.waitForResponse((response) =>
      response.request().method() === "PUT" && response.status() === 200 &&
      new URL(response.url()).pathname.replace(/\/$/, "") === "/api/gerit/v1/actions/" + actionId);
    await page.getByRole("button", { name: /save|guardar|salvar/i }).click();
    const updated = await putPromise;
    evidence.updateHttp = updated.status();
    expect(updated.request().postDataJSON()).toEqual({ description: updatedDescription, isActive: false });
    expect(updated.request().postData() ?? "").not.toMatch(/tenantid|"name"/i);
    expect(mutations.filter((item) => item.method === "PATCH")).toHaveLength(0);
    await expect(page).toHaveURL(/\/actions\/$/);
    await expect(page.getByRole("status").filter({
      hasText: /action updated successfully|ação atualizada com sucesso|acción actualizada correctamente/i,
    }).first()).toBeVisible();

    read = await apiViaUi(page, "GET", "/api/gerit/v1/actions/" + actionId + "/");
    evidence.updateReadHttp = read.status;
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({ name: marker, description: updatedDescription, isActive: false });

    await search.fill(marker);
    const inactiveRow = page.getByRole("row").filter({ hasText: marker });
    await expect(inactiveRow).toBeVisible();
    await inactiveRow.getByRole("button", { name: /edit|editar/i }).click();
    await expect(state).not.toBeChecked();
    await capture(page, testInfo, "actions-edit-light-inactive-persisted.png");
    await state.click();
    const reactivatePutPromise = page.waitForResponse((response) =>
      response.request().method() === "PUT" && response.status() === 200 &&
      new URL(response.url()).pathname.replace(/\/$/, "") === "/api/gerit/v1/actions/" + actionId);
    await page.getByRole("button", { name: /save|guardar|salvar/i }).click();
    const reactivated = await reactivatePutPromise;
    evidence.reactivateByFormHttp = reactivated.status();
    expect(reactivated.status()).toBe(200);
    expect(reactivated.request().postDataJSON()).toEqual({ description: updatedDescription, isActive: true });
    read = await apiViaUi(page, "GET", "/api/gerit/v1/actions/" + actionId + "/");
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({ isActive: true });

    await search.fill(marker);
    const activeRow = page.getByRole("row").filter({ hasText: marker });
    const deactivatePromise = page.waitForResponse((response) =>
      response.request().method() === "PATCH" && response.status() === 200 &&
      new URL(response.url()).pathname.replace(/\/+$/, "") === "/api/gerit/v1/actions/" + actionId + "/deactivate");
    await activeRow.getByRole("button", { name: /deactivate|desativar|desactivar/i }).click();
    expect((await deactivatePromise).status()).toBe(200);
    evidence.gridDeactivateHttp = 200;
    read = await apiViaUi(page, "GET", "/api/gerit/v1/actions/" + actionId + "/");
    expect(read.body).toMatchObject({ isActive: false });

    await search.fill(marker);
    const inactiveGridRow = page.getByRole("row").filter({ hasText: marker });
    const activatePromise = page.waitForResponse((response) =>
      response.request().method() === "PATCH" && response.status() === 200 &&
      new URL(response.url()).pathname.replace(/\/+$/, "") === "/api/gerit/v1/actions/" + actionId + "/activate");
    await inactiveGridRow.getByRole("button", { name: /activate|ativar|activar/i }).click();
    expect((await activatePromise).status()).toBe(200);
    evidence.gridActivateHttp = 200;
    read = await apiViaUi(page, "GET", "/api/gerit/v1/actions/" + actionId + "/");
    expect(read.body).toMatchObject({ isActive: true });

    const existing = await listExactViaUi(page, marker);
    const existingIds = (existing.body.items as Array<{ id: number; name: string }>)
      .filter((item) => item.name === marker).map((item) => item.id);
    expect(existingIds).toEqual([actionId]);
    await beginActionsConflict(manifestPath, {
      name: marker, userId: owner.userId, tenantId: owner.tenantId, executionId, expectedExistingId: actionId,
    });
    const conflict = await apiViaUi(page, "POST", "/api/gerit/v1/actions/", {
      name: marker, description: updatedDescription + " duplicate", isActive: true,
    });
    evidence.conflictHttp = conflict.status;
    expect(conflict.status).toBe(409);
    const afterConflict = await listExactViaUi(page, marker);
    const conflictIds = (afterConflict.body.items as Array<{ id: number; name: string }>)
      .filter((item) => item.name === marker).map((item) => item.id);
    await resolveActionsConflict(manifestPath, {
      name: marker, executionId, expectedExistingId: actionId, observedHttp: 409, exactMatchIds: conflictIds,
    });

    await search.fill(marker);
    const deleteRow = page.getByRole("row").filter({ hasText: marker });
    await expect(deleteRow).toBeVisible();
    await deleteRow.getByRole("button", { name: /delete|eliminar|excluir/i }).click();
    const cancelDialog = page.getByRole("alertdialog");
    await expect(cancelDialog).toBeVisible();
    await cancelDialog.getByRole("button", { name: /cancel|cancelar/i }).click();
    await expect(cancelDialog).not.toBeVisible();
    expect((await apiViaUi(page, "GET", "/api/gerit/v1/actions/" + actionId + "/")).status).toBe(200);

    await deleteRow.getByRole("button", { name: /delete|eliminar|excluir/i }).click();
    const confirmDialog = page.getByRole("alertdialog");
    await expect(confirmDialog).toBeVisible();
    await markActionsDeleteAttempted(manifestPath, actionId, executionId);
    const deletePromise = page.waitForResponse((response) =>
      response.request().method() === "DELETE" && response.status() === 200 &&
      new URL(response.url()).pathname.replace(/\/$/, "") === "/api/gerit/v1/actions/" + actionId);
    await confirmDialog.getByRole("button", { name: /delete|eliminar|excluir/i }).click();
    const deleted = await deletePromise;
    evidence.deleteHttp = deleted.status();
    const gone = await apiViaUi(page, "GET", "/api/gerit/v1/actions/" + actionId + "/");
    evidence.deleteReadHttp = gone.status;
    expect(gone.status).toBe(410);
    await confirmActionsDelete(manifestPath, {
      id: actionId, executionId, deleteHttp: deleted.status(), followUpReadHttp: gone.status,
    });
    deletionVerified = true;
  } finally {
    let cleanupFailure: Error | null = null;
    if (owner) {
      try {
        const fresh = await refresh(request, owner);
        const cleaned = await cleanupOwnedActions({
          path: manifestPath, executionId,
          session: { userId: owner.userId, tenantId: owner.tenantId, accessToken: fresh.accessToken },
          api: async (method, id, token) => {
            const response = await request.fetch("/api/gerit/v1/actions/" + id + "/", {
              method, headers: { Authorization: "Bearer " + token },
            });
            return { status: response.status(), body: await response.json().catch(() => null) };
          },
          reconcile: async () => {
            const token = (await refresh(request, owner!)).accessToken;
            await reconcileActionsCreate(manifestPath, {
              executionId, list: async (name) => listExact(request, token, name),
              get: async (id) => detail(request, token, id),
            });
            await reconcileActionsConflict(manifestPath, {
              executionId, list: async (name) => listExact(request, token, name),
              get: async (id) => detail(request, token, id),
            });
          },
        });
        evidence.cleanup = cleaned.status;
        deletionVerified = cleaned.records.some((record) =>
          record.executionId === executionId && record.operation === "create" &&
          record.deleteHttp === 200 && record.followUpReadHttp === 410);
      } catch {
        evidence.cleanup = "PENDING";
        cleanupFailure = new Error("Actions cleanup is pending; reconcile the manifest before another mutating run.");
      }
    }
    const manifest = await readActionsCleanupManifest(manifestPath);
    await mkdir(reportDirectory, { recursive: true });
    await writeFile(resolve(reportDirectory, "http-evidence.json"), JSON.stringify({
      executionId, evidence, mutations, cleanup: manifest.status,
    }, null, 2) + "\n");
    if (cleanupFailure) throw cleanupFailure;
    if (actionId !== null && !deletionVerified) throw new Error("Actions cleanup was not verified.");
  }
});

test("Actions cleanup recovery", async ({ page, request }) => {
  test.setTimeout(120_000);
  if (process.env.E2E_ACTIONS_CLEANUP_RECOVERY !== "true") test.skip(true, "Dedicated Actions cleanup recovery mode was not selected.");
  if (process.env.CI === "true" || process.env.E2E_ACTIONS_QA_MUTATION_APPROVAL !== "true") {
    throw new Error("Actions cleanup recovery requires the dedicated local opt-in; it never creates records.");
  }
  await authenticateFromLogin(page);
  const owner = await identityFromSession(page, process.env.E2E_USER_EMAIL ?? "");
  assertMutationAuthority(owner);
  const manifest = await readActionsCleanupManifest(manifestPath);
  if (manifest.status !== "pending" || !manifest.manifest) throw new Error("There is no valid pending Actions manifest to recover.");
  if (manifest.manifest.records.some((record) => record.status === "pending" &&
    (record.userId !== owner.userId || record.tenantId !== owner.tenantId))) {
    throw new Error("Pending Actions cleanup belongs to a different authenticated identity or tenant.");
  }
  const runs = [...new Set(manifest.manifest.records.filter((record) => record.status === "pending")
    .map((record) => record.executionId))];
  if (runs.length !== 1) throw new Error("Pending Actions cleanup contains multiple executions; manual reconciliation is required.");
  const executionId = runs[0];
  const session = await refresh(request, owner);
  const reconcile = async () => {
    const renewed = await refresh(request, owner);
    await reconcileActionsCreate(manifestPath, {
      executionId, list: async (name) => listExact(request, renewed.accessToken, name),
      get: async (id) => detail(request, renewed.accessToken, id),
    });
    await reconcileActionsConflict(manifestPath, {
      executionId, list: async (name) => listExact(request, renewed.accessToken, name),
      get: async (id) => detail(request, renewed.accessToken, id),
    });
  };
  await cleanupOwnedActions({
    path: manifestPath, executionId,
    session: { userId: owner.userId, tenantId: owner.tenantId, accessToken: session.accessToken },
    api: async (method, id, token) => {
      const response = await request.fetch("/api/gerit/v1/actions/" + id + "/", {
        method, headers: { Authorization: "Bearer " + token },
      });
      return { status: response.status(), body: await response.json().catch(() => null) };
    },
    reconcile,
  });
  if ((await readActionsCleanupManifest(manifestPath)).status !== "clear") {
    throw new Error("Recovered Actions cleanup is not verified.");
  }
});
