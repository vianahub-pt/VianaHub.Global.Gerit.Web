import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { authenticateFromLogin } from "./helpers/auth";
import { installVisualPointer } from "./helpers/visual-pointer";
import { authorizeCapabilityQaMutation } from "../../scripts/e2e/mutating-capabilities.mjs";

type ApiResult = { status: number; body: unknown };
async function api(page: Page, method: string, path: string, body?: unknown): Promise<ApiResult> {
  return page.evaluate(async ({ method, path, body }) => {
    const raw = localStorage.getItem("gerit.auth.session.v1");
    const session = raw ? JSON.parse(raw) as { accessToken?: string } : {};
    const response = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: {
        ...(session.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => null);
    return { status: response.status, body: payload };
  }, { method, path, body });
}
function records(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null);
  if (typeof value !== "object" || value === null) return [];
  const body = value as Record<string, unknown>;
  const items = Array.isArray(body.items) ? body.items : Array.isArray(body.data) ? body.data : [];
  return items.filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null);
}
async function saveEvidence(testInfo: TestInfo, fileName: string, data: unknown, mimeType = "application/json") {
  const path = testInfo.outputPath(fileName);
  await mkdir(dirname(path), { recursive: true });
  if (mimeType === "image/png") await writeFile(path, data as Buffer);
  else await writeFile(path, JSON.stringify(data, null, 2), "utf8");
  await testInfo.attach(fileName, { path, contentType: mimeType });
}

test("Permissions role grant matrix creates and revokes one exact QA grant with verified cleanup", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  authorizeCapabilityQaMutation("permissions", process.env);
  await installVisualPointer(page);
  await authenticateFromLogin(page);
  if (process.env.E2E_VISUAL === "true") await expect(page.locator("#gerit-e2e-pointer")).toHaveClass(/visible/);

  const sidebar = page.getByTestId("desktop-sidebar");
  const administration = sidebar.getByRole("button", { name: /administration|administração|administración/i });
  if (await administration.getAttribute("aria-expanded") === "false") await administration.click();
  await expect(sidebar.getByRole("link", { name: /permissions|permissões|permisos/i })).toBeVisible();
  await sidebar.getByRole("link", { name: /permissions|permissões|permisos/i }).click();
  await expect(page.getByTestId("role-permissions-page")).toBeVisible();
  await expect(page.getByTestId("permissions-role-select")).toBeEnabled();

  const sessionUserId = await page.evaluate(() => {
    try {
      const raw = localStorage.getItem("gerit.auth.session.v1");
      const session = raw ? JSON.parse(raw) as { userId?: unknown } : null;
      return Number.isSafeInteger(session?.userId) && Number(session?.userId) > 0 ? Number(session?.userId) : null;
    } catch { return null; }
  });
  expect(sessionUserId).not.toBeNull();
  const [roleCatalog, assignedRoles, resourceCatalog, actionCatalog, sessionRoleNames] = await Promise.all([
    api(page, "GET", "/api/gerit/v1/roles/paged?PageNumber=1&PageSize=500"),
    api(page, "GET", `/api/gerit/v1/user-roles/user/${sessionUserId}`),
    api(page, "GET", "/api/gerit/v1/resources/paged?PageNumber=1&PageSize=500"),
    api(page, "GET", "/api/gerit/v1/actions/paged?PageNumber=1&PageSize=500"),
    page.evaluate(() => {
      try {
        const raw = localStorage.getItem("gerit.auth.session.v1");
        const token = raw ? (JSON.parse(raw) as { accessToken?: unknown }).accessToken : undefined;
        if (typeof token !== "string") return [] as string[];
        const encoded = token.split(".")[1];
        if (!encoded) return [] as string[];
        const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
        const payload = JSON.parse(atob(normalized.padEnd(normalized.length + ((4 - normalized.length % 4) % 4), "="))) as Record<string, unknown>;
        const roleClaim = Array.isArray(payload.role) ? payload.role : [payload.role];
        return roleClaim.filter((role): role is string => typeof role === "string").map((role) => role.trim().toLowerCase());
      } catch { return [] as string[]; }
    }),
  ]);
  expect(roleCatalog.status).toBe(200);
  expect(assignedRoles.status).toBe(200);
  expect(resourceCatalog.status).toBe(200);
  expect(actionCatalog.status).toBe(200);
  const publishedCatalogs = {
    capturedAt: new Date().toISOString(),
    roles: records(roleCatalog.body).map((item) => ({ id: item.id, name: item.name, isActive: item.isActive })),
    resources: records(resourceCatalog.body).map((item) => ({ id: item.id, name: item.name, isActive: item.isActive })),
    actions: records(actionCatalog.body).map((item) => ({ id: item.id, name: item.name, isActive: item.isActive })),
  };
  expect(publishedCatalogs.roles.length).toBeGreaterThan(0);
  expect(publishedCatalogs.resources.length).toBeGreaterThan(0);
  expect(publishedCatalogs.actions.length).toBeGreaterThan(0);
  await saveEvidence(testInfo, "permissions-published-qa-catalogs.json", publishedCatalogs);
  const ownRoleIds = new Set(records(assignedRoles.body).map((item) => Number(item.roleId)).filter((id) => Number.isSafeInteger(id) && id > 0));
  const roles = records(roleCatalog.body).filter((item) => Number.isSafeInteger(item.id) && Number(item.id) > 0 && typeof item.name === "string" && item.isActive !== false);
  const candidates = roles.filter((item) => !ownRoleIds.has(Number(item.id)) && !sessionRoleNames.includes(String(item.name).trim().toLowerCase()));
  expect(candidates.length, "A non-session QA role must be available; session roles are never selected for mutation").toBeGreaterThan(0);
  let target: { testId: string; resourceId: number; actionId: number } | null = null;
  let roleId = 0;
  let roleName = "";
  let existing = new Set<string>();
  const candidateDiagnostics: Array<{ roleId: number; catalogGrantCount: number; switchCount: number; checkedCount: number; sampleTestIds: Array<string | null>; sampleStates: Array<string | null> }> = [];
  for (const candidate of candidates) {
    roleId = Number(candidate.id);
    roleName = String(candidate.name);
    await page.getByTestId("permissions-role-select").click();
    await page.getByRole("option", { name: roleName, exact: true }).click();
    await expect(page.getByTestId("permissions-matrix")).toBeVisible();
    await expect(page.getByTestId("permissions-matrix").getByRole("table")).toBeVisible();
    const grantsBefore = await api(page, "GET", `/api/gerit/v1/role-permissions/role/${roleId}`);
    expect(grantsBefore.status).toBe(200);
    const roleGrants = records(grantsBefore.body);
    existing = new Set(roleGrants.map((item) => `${item.resourceId}:${item.actionId}`));
    const switches = page.locator('[data-testid^="permission-"]');
    const switchCount = await switches.count();
    const states: Array<string | null> = [];
    const testIds: Array<string | null> = [];
    for (let index = 0; index < switchCount; index += 1) {
      const control = switches.nth(index);
      const state = await control.getAttribute("aria-checked");
      const testId = await control.getAttribute("data-testid");
      if (index < 6) { states.push(state); testIds.push(testId); }
      if (state !== "false") continue;
      const match = testId?.match(/^permission-(\d+)-(\d+)$/);
      if (!match || existing.has(`${match[1]}:${match[2]}`)) continue;
      target = { testId: testId!, resourceId: Number(match[1]), actionId: Number(match[2]) };
      break;
    }
    candidateDiagnostics.push({ roleId, catalogGrantCount: roleGrants.length, switchCount, checkedCount: states.filter((state) => state === "true").length, sampleTestIds: testIds, sampleStates: states });
    if (target) break;
  }
  if (!target) await saveEvidence(testInfo, "permissions-candidate-diagnostics.json", candidateDiagnostics);
  expect(target, "A non-session QA role must expose an initially absent visible grant that can be removed to restore its exact initial state").toBeTruthy();
  const grantPath = `/api/gerit/v1/role-permissions/roles/${roleId}/resources/${target!.resourceId}/actions/${target!.actionId}`;
  let grantAttempted = false;
  let cancelWritesBefore = 0;
  const writes: string[] = [];
  const trackWrites = (request: import("@playwright/test").Request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/gerit/v1/role-permissions") && !["GET", "HEAD"].includes(request.method())) writes.push(`${request.method()} ${url.pathname}`);
  };
  page.on("request", trackWrites);
  const evidence: Record<string, unknown> = {
    status: "started", route: "/permissions/", roleId, resourceId: target!.resourceId, actionId: target!.actionId,
    initialGrantPresent: existing.has(`${target!.resourceId}:${target!.actionId}`), writes,
  };
  try {
    expect(evidence.initialGrantPresent).toBe(false);
    const switchControl = page.getByTestId(target!.testId);
    await switchControl.click();
    const cancelDialog = page.getByRole("alertdialog");
    await expect(cancelDialog).toBeVisible();
    cancelWritesBefore = writes.length;
    await cancelDialog.getByRole("button", { name: /cancel|cancelar/i }).click();
    await expect(cancelDialog).toBeHidden();
    expect(writes).toHaveLength(cancelWritesBefore);
    await expect(switchControl).toHaveAttribute("aria-checked", "false");
    evidence.cancelledWithoutWrite = true;

    const grantDialog = page.getByRole("alertdialog");
    await switchControl.click();
    await expect(grantDialog).toBeVisible();
    grantAttempted = true;
    const grantResponsePromise = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/gerit/v1/role-permissions/");
    await grantDialog.getByRole("button", { name: /grant|conceder/i }).click();
    const grantResponse = await grantResponsePromise;
    expect(grantResponse.status()).toBe(201);
    const grantBody = await grantResponse.json().catch(() => null) as { id?: unknown } | null;
    if (!grantBody || !Number.isSafeInteger(grantBody.id) || Number(grantBody.id) <= 0) throw new Error("Permissions grant response did not contain a valid persisted grant ID.");
    evidence.grantHttp = grantResponse.status();
    evidence.grantId = grantBody.id;
    const granted = await api(page, "GET", `/api/gerit/v1/role-permissions/role/${roleId}`);
    expect(granted.status).toBe(200);
    expect(records(granted.body).some((item) => Number(item.resourceId) === target!.resourceId && Number(item.actionId) === target!.actionId)).toBe(true);
    await page.reload();
    await expect(page.getByTestId("role-permissions-page")).toBeVisible();
    await page.getByTestId("permissions-role-select").click();
    await page.getByRole("option", { name: roleName, exact: true }).click();
    const persistedSwitch = page.getByTestId(target!.testId);
    await expect(persistedSwitch).toHaveAttribute("aria-checked", "true");
    await persistedSwitch.click();
    const revokeDialog = page.getByRole("alertdialog");
    await expect(revokeDialog).toBeVisible();
    const revokeResponsePromise = page.waitForResponse((response) => response.request().method() === "DELETE" && new URL(response.url()).pathname.replace(/\/+$/, "") === grantPath && (response.status() < 300 || response.status() >= 400));
    await revokeDialog.getByRole("button", { name: /revoke|revogar/i }).click();
    const revokeResponse = await revokeResponsePromise;
    expect([200, 204, 410]).toContain(revokeResponse.status());
    await expect(persistedSwitch).toHaveAttribute("aria-checked", "false");
    const revoked = await api(page, "GET", `/api/gerit/v1/role-permissions/role/${roleId}`);
    expect(revoked.status).toBe(200);
    expect(records(revoked.body).some((item) => Number(item.resourceId) === target!.resourceId && Number(item.actionId) === target!.actionId)).toBe(false);
    evidence.revokeHttp = revokeResponse.status();
    evidence.grantAbsentAfterRevoke = true;
    await expect(page.locator('[role="region"][aria-label^="Notifications"] [role="status"]')).toContainText(/permission|permiss|permiso/i);
    await page.reload();
    await expect(page.getByTestId("role-permissions-page")).toBeVisible();
    await page.getByTestId("permissions-role-select").click();
    await page.getByRole("option", { name: roleName, exact: true }).click();
    await expect(page.getByTestId(target!.testId)).toHaveAttribute("aria-checked", "false");
    evidence.originalAbsentGrantRestoredAfterReload = true;
    if (process.env.E2E_VISUAL === "true") {
      await page.mouse.move(24, 28);
      await expect(page.locator("#gerit-e2e-pointer")).toHaveClass(/visible/);
      await saveEvidence(testInfo, "permissions-matrix-light-desktop.png", await page.screenshot({ fullPage: true, animations: "disabled" }), "image/png");
      evidence.visualScreenshot = "permissions-matrix-light-desktop.png";
    }
    evidence.status = "PASS";
  } finally {
    if (grantAttempted) {
      const current = await api(page, "GET", `/api/gerit/v1/role-permissions/role/${roleId}`);
      if (current.status !== 200) throw new Error("Permissions cleanup could not read the selected role grants.");
      const stillGranted = records(current.body).some((item) => Number(item.resourceId) === target!.resourceId && Number(item.actionId) === target!.actionId);
      if (stillGranted) {
        const cleanup = await api(page, "DELETE", grantPath);
        if (![200, 204, 410].includes(cleanup.status)) throw new Error("Permissions cleanup DELETE did not remove the initially absent role grant.");
      }
    }
    const verified = await api(page, "GET", `/api/gerit/v1/role-permissions/role/${roleId}`);
    if (verified.status !== 200 || records(verified.body).some((item) => Number(item.resourceId) === target!.resourceId && Number(item.actionId) === target!.actionId)) {
      evidence.cleanup = "FAIL";
      await saveEvidence(testInfo, "permissions-smoke-evidence.json", evidence);
      throw new Error("Permissions cleanup verification failed; the initially absent grant remains or cannot be verified.");
    }
    evidence.cleanup = "PASS";
    await saveEvidence(testInfo, "permissions-smoke-evidence.json", evidence);
    page.off("request", trackWrites);
  }
});
