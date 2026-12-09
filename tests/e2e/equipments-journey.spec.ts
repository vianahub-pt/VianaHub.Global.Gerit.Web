import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { authenticateFromLogin } from "./helpers/auth";
import { beginEquipmentCreate, cleanupOwnedEquipments, confirmEquipmentDeleted, markEquipmentDeleteAttempted, readEquipmentsCleanupManifest, recordOwnedEquipmentRename, registerOwnedEquipment, resolveRejectedEquipmentCreate } from "../../scripts/e2e/equipments-cleanup.mjs";

const output = resolve(".e2e-debug/equipments-journey");
const manifestPath = resolve(output, "cleanup-manifest.json");
type Identity = { userId: number; tenantId: number; accessToken: string; roles: string[]; grants: string[] };
const toastRegion = (page: Page) => page.locator('[role="status"][aria-live="assertive"]');

async function selectCatalogOption(page: Page, testId: string, expectedName: string) {
  await page.getByTestId(testId).click();
  const options = page.getByRole("option");
  const expected = expectedName.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLocaleLowerCase();
  const hasExpectedOption = async () => (await options.allTextContents()).some((text) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLocaleLowerCase() === expected);
  await expect.poll(hasExpectedOption, { timeout: 15_000 }).toBe(true);
  for (let index = 0; index < await options.count(); index += 1) {
    const text = (await options.nth(index).innerText()).normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLocaleLowerCase();
    if (text === expected) {
      await options.nth(index).click();
      return;
    }
  }
  throw new Error(`Catalog label '${expectedName}' is unavailable in ${testId}.`);
}

async function localizedCatalogName(request: APIRequestContext, token: string, resource: string, id: number, locale: string) {
  const response = await request.get(`/api/gerit/v1/${resource}/${id}/`, { headers: { Authorization: `Bearer ${token}`, "Accept-Language": locale } });
  const body = await response.json().catch(() => null) as { id?: unknown; name?: unknown } | null;
  if (response.status() !== 200 || body?.id !== id || typeof body.name !== "string" || !body.name.trim()) throw new Error(`Localized ${resource} catalog detail was unavailable for visual locale ${locale}.`);
  return body.name;
}

async function captureEquipmentVisualMatrix(page: Page, outputPrefix: string, rootTestId: string, afterLocaleChange?: (localeCode: string) => Promise<void>) {
  const preferenceWrites: Array<{ method: string; path: string }> = [];
  await page.route("**/api/gerit/v1/user-preferences/**", async (route) => {
    const request = route.request();
    if (["GET", "HEAD"].includes(request.method().toUpperCase())) {
      await route.continue();
      return;
    }
    preferenceWrites.push({ method: request.method(), path: new URL(request.url()).pathname });
    await route.fulfill({ status: 204 });
  });

  const locales = [
    { code: "pt-PT", label: "PT" },
    { code: "pt-BR", label: "BR" },
    { code: "en-US", label: "EN" },
    { code: "es-ES", label: "ES" },
  ];
  const viewports = [
    { name: "desktop", width: 1440, height: 900 },
    { name: "tablet", width: 834, height: 1112 },
    { name: "mobile", width: 390, height: 844 },
  ];
  const initialLocale = await page.locator("html").getAttribute("lang") ?? "pt-PT";
  const initialTheme = await page.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light");
  const captures: Array<{ locale: string; theme: string; viewport: string; path: string }> = [];

  for (const locale of locales) {
    const language = page.getByTestId("workspace-language-select");
    const currentLabel = (await language.innerText()).trim();
    if (currentLabel !== locale.label) {
      await language.click();
      await page.getByRole("option", { name: locale.label, exact: true }).click();
      await expect.poll(() => page.locator("html").getAttribute("lang")).toBe(locale.code);
      await afterLocaleChange?.(locale.code);
    }
    await expect(page.getByTestId(rootTestId)).toBeVisible();

    for (const theme of ["light", "dark"] as const) {
      const currentTheme = await page.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light");
      if (currentTheme !== theme) await page.getByTestId("theme-toggle").click();
      await expect.poll(() => page.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light")).toBe(theme);

      for (const viewport of viewports) {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await expect(page.getByTestId(rootTestId)).toBeVisible();
        const path = resolve(output, `${outputPrefix}-${locale.code}-${theme}-${viewport.name}.png`);
        await page.screenshot({ path, fullPage: true });
        captures.push({ locale: locale.code, theme, viewport: viewport.name, path });
      }
    }
  }

  const language = page.getByTestId("workspace-language-select");
  const restoreLabel = locales.find((locale) => locale.code === initialLocale)?.label ?? "PT";
  if ((await language.innerText()).trim() !== restoreLabel) {
    await language.click();
    await page.getByRole("option", { name: restoreLabel, exact: true }).click();
    await expect.poll(() => page.locator("html").getAttribute("lang")).toBe(initialLocale);
  }
  const currentTheme = await page.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light");
  if (currentTheme !== initialTheme) await page.getByTestId("theme-toggle").click();
  await expect.poll(() => page.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light")).toBe(initialTheme);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.unroute("**/api/gerit/v1/user-preferences/**");

  if (captures.length !== 24 || preferenceWrites.length === 0) {
    throw new Error(`Expected 24 ${rootTestId} screenshots and intercepted preference changes; received ${captures.length} screenshots and ${preferenceWrites.length} intercepted writes.`);
  }
  return { captures, preferenceWritesIntercepted: preferenceWrites.length, preferenceWritesReachedQa: 0 };
}

test("Equipments cleanup recovery deletes only the prior execution's exact owned record", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  test.skip(process.env.E2E_EQUIPMENTS_CLEANUP_RECOVERY !== "true", "Recovery is only selected by the official capability runner.");
  if (process.env.CI === "true" || process.env.E2E_MUTATING_APPROVED !== "true" || process.env.E2E_EQUIPMENTS_QA_MUTATION_APPROVAL !== "true") throw new Error("Equipments cleanup recovery requires both explicit local mutation approvals.");
  await authenticateFromLogin(page);
  const session = await identity(page, process.env.E2E_USER_EMAIL ?? "");
  if (!session) throw new Error("Recovery session identity and tenant could not be verified.");
  const state = await readEquipmentsCleanupManifest(manifestPath);
  const pending = state.manifest?.records.filter((record) => record.status === "pending") ?? [];
  if (state.status !== "pending" || pending.length !== 1) throw new Error("Recovery requires exactly one persisted pending Equipment record.");
  const record = pending[0]!;
  if (!record.executionId || state.manifest?.executionId !== record.executionId || record.userId !== session.userId || record.tenantId !== session.tenantId || typeof record.id !== "number" || !Number.isSafeInteger(record.id) || record.id <= 0 || record.deleteAttempted || record.name !== `E2E-EQUIP-${record.executionId}`) throw new Error("Pending Equipment record is not an exact same-execution record owned by this authenticated user and tenant.");
  const equipmentId = record.id;
  const detailResult = await detail(request, session.accessToken, equipmentId);
  const permittedNames = [record.name, `${record.name}-edited`];
  if (detailResult.status !== 200 || detailResult.body?.id !== equipmentId || detailResult.body?.tenantId !== session.tenantId || !permittedNames.includes(String(detailResult.body?.name))) throw new Error("Recovery refused: authenticated detail does not match the exact owned E2E marker and tenant.");
  const actualName = String(detailResult.body.name);
  const duplicates = await listExact(request, session.accessToken, actualName);
  if (duplicates.length !== 1 || duplicates[0]?.id !== equipmentId) throw new Error("Recovery refused: exact marker is not uniquely associated with the pending ID.");
  if (actualName !== record.name) await recordOwnedEquipmentRename(manifestPath, { id: equipmentId, executionId: record.executionId, updatedName: actualName });
  const cleaned = await cleanupOwnedEquipments({
    path: manifestPath, executionId: record.executionId, session: { userId: session.userId, tenantId: session.tenantId },
    getById: (id) => detail(request, session.accessToken, id),
    deleteById: async (id) => { const response = await request.delete(`/api/gerit/v1/equipments/${id}/`, { headers: { Authorization: `Bearer ${session.accessToken}` } }); return { status: response.status() }; },
  });
  const evidence = { recovery: "PASS", recordId: equipmentId, executionId: record.executionId, tenantOwnershipVerified: true, exactMarkerVerified: true, deletionManifest: cleaned.status };
  await mkdir(output, { recursive: true });
  await writeFile(resolve(output, "recovery-evidence.json"), JSON.stringify(evidence, null, 2), "utf8");
  await testInfo.attach("equipments-cleanup-recovery", { body: Buffer.from(JSON.stringify(evidence)), contentType: "application/json" });
  expect(cleaned.status).toBe("verified");
});

async function identity(page: Page, configuredEmail: string): Promise<Identity | null> {
  return page.evaluate((email) => {
    try {
      const session = JSON.parse(localStorage.getItem("gerit.auth.session.v1") ?? "null") as { userId?: unknown; tenantId?: unknown; email?: unknown; accessToken?: unknown } | null;
      if (!session || !Number.isSafeInteger(session.userId) || !Number.isSafeInteger(session.tenantId) || typeof session.accessToken !== "string" || typeof session.email !== "string") return null;
      const encoded = session.accessToken.split(".")[1]; if (!encoded) return null;
      const claims = JSON.parse(atob(encoded.replace(/-/g, "+").replace(/_/g, "/"))) as { sub?: unknown; tenant_id?: unknown; email?: unknown; role?: unknown; permissions?: Record<string, unknown> };
      if (Number(claims.sub) !== session.userId || Number(claims.tenant_id) !== session.tenantId || session.email.toLowerCase() !== email.trim().toLowerCase()) return null;
      const roles = (Array.isArray(claims.role) ? claims.role : [claims.role]).map((value) => String(value).trim().toLowerCase());
      const resource = Object.entries(claims.permissions ?? {}).find(([name]) => name.toLowerCase().replace(/[\s_-]/g, "") === "equipments");
      const grants = Array.isArray(resource?.[1]) ? resource[1].map((value) => String(value).toLowerCase().replace(/[\s_-]/g, "")) : [];
      return { userId: session.userId as number, tenantId: session.tenantId as number, accessToken: session.accessToken, roles, grants };
    } catch { return null; }
  }, configuredEmail);
}

async function listExact(request: APIRequestContext, token: string, name: string) {
  const headers = { Authorization: `Bearer ${token}` };
  const path = `/api/gerit/v1/equipments/paged/?Search=${encodeURIComponent(name)}&PageSize=100&PageNumber=1&SortBy=Name&SortDirection=asc`;
  const response = await request.get(path, { headers });
  const body = await response.json().catch(() => null) as { items?: Array<{ id: number; name: string }>; totalPages?: number } | null;
  if (response.status() !== 200 || !Array.isArray(body?.items) || !Number.isSafeInteger(body.totalPages) || Number(body.totalPages) > 100) throw new Error("Equipment exact-marker listing is not available.");
  const items = [...body.items];
  for (let pageNumber = 2; pageNumber <= Number(body.totalPages); pageNumber += 1) {
    const next = await request.get(path.replace("PageNumber=1", `PageNumber=${pageNumber}`), { headers });
    const nextBody = await next.json().catch(() => null) as { items?: Array<{ id: number; name: string }> } | null;
    if (next.status() !== 200 || !Array.isArray(nextBody?.items)) throw new Error("Equipment listing pagination is incomplete.");
    items.push(...nextBody.items);
  }
  return items.filter((item) => item.name === name);
}

async function detail(request: APIRequestContext, token: string, id: number) {
  const response = await request.get(`/api/gerit/v1/equipments/${id}/`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: response.status(), body: await response.json().catch(() => null) as Record<string, unknown> | null };
}

async function exactCatalog(request: APIRequestContext, token: string, path: string, query = "") {
  const search = new URLSearchParams({ Search: query, PageSize: "100", PageNumber: "1", SortBy: "Name", SortDirection: "asc" });
  const first = await request.get(`/api/gerit/v1/${path}/paged/?${search}`, { headers: { Authorization: `Bearer ${token}` } });
  const body = await first.json().catch(() => null) as { items?: Array<Record<string, unknown>>; totalPages?: number } | null;
  if (first.status() !== 200 || !Array.isArray(body?.items) || !Number.isSafeInteger(body.totalPages) || Number(body.totalPages) > 100) throw new Error(`${path} catalog preflight failed.`);
  const items = [...body.items];
  for (let pageNumber = 2; pageNumber <= Number(body.totalPages); pageNumber += 1) {
    search.set("PageNumber", String(pageNumber)); const next = await request.get(`/api/gerit/v1/${path}/paged/?${search}`, { headers: { Authorization: `Bearer ${token}` } });
    const nextBody = await next.json().catch(() => null) as { items?: Array<Record<string, unknown>> } | null;
    if (next.status() !== 200 || !Array.isArray(nextBody?.items)) throw new Error(`${path} catalog pagination failed.`); items.push(...nextBody.items);
  }
  return items;
}

test("Equipments CRUD, lifecycle, CSV and deterministic tenant-scoped cleanup", async ({ page, request }, testInfo) => {
  test.setTimeout(360_000);
  if (process.env.CI === "true" || process.env.E2E_MUTATING_APPROVED !== "true" || process.env.E2E_EQUIPMENTS_QA_MUTATION_APPROVAL !== "true") throw new Error("Equipments QA writes require both explicit local per-run approvals; CI stays non-mutating.");
  const prior = await readEquipmentsCleanupManifest(manifestPath);
  if (prior.status !== "clear") throw new Error("Pending or ambiguous Equipment cleanup blocks login and mutation.");
  const executionId = randomUUID(); const marker = `E2E-EQUIP-${executionId}`; const csvMarker = `${marker}-CSV`;
  await mkdir(output, { recursive: true });
  const evidence: Record<string, unknown> = { executionId, cleanup: "PENDING", operations: [] as unknown[] };
  const ids = new Map<string, number>(); let verifiedIdentity: Identity | null = null; let primaryCreated = false; let csvAttempted = false;
  try {
    await authenticateFromLogin(page);
    verifiedIdentity = await identity(page, process.env.E2E_USER_EMAIL ?? "");
    if (!verifiedIdentity || !verifiedIdentity.roles.some((role) => ["admin", "backoffice", "manager"].includes(role)) || !["create", "update", "activate", "deactivate", "delete", "bulkupload"].every((grant) => verifiedIdentity!.grants.includes(grant))) throw new Error("Authenticated user, tenant, manager role, or Equipments grants were not verified before mutation.");
    const [types, domains] = await Promise.all([exactCatalog(request, verifiedIdentity.accessToken, "equipment-types"), exactCatalog(request, verifiedIdentity.accessToken, "status-domains", "EQUIPMENT")]);
    const equipmentType = types.filter((item) => item.isActive === true && Number.isSafeInteger(item.id)).sort((a, b) => String(a.name).localeCompare(String(b.name)))[0];
    const activeTypes = types.filter((item) => item.isActive === true && Number.isSafeInteger(item.id)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const distinctDomains = [...new Map(domains.filter((item) => Number.isSafeInteger(item.id)).map((item) => [item.id, item])).values()];
    const domainMatches = await Promise.all(distinctDomains.map(async (item) => {
      const response = await request.get(`/api/gerit/v1/status-domains/${item.id}/`, { headers: { Authorization: `Bearer ${verifiedIdentity!.accessToken}` } });
      const body = await response.json().catch(() => null) as Record<string, unknown> | null;
      return response.status() === 200 && body?.id === item.id && body?.code === "EQUIPMENT" ? { ...item, code: "EQUIPMENT" } : null;
    }));
    const resolvedDomains = domainMatches.filter((item) => item !== null);
    if (resolvedDomains.length !== 1) throw new Error(`Expected one distinct EQUIPMENT domain; resolved ${resolvedDomains.length}.`);
    const domain = resolvedDomains[0]! as Record<string, unknown> & { id: number; name: string; isActive: boolean; code: string };
    if (!equipmentType) throw new Error("No active EquipmentType is available.");
    const statusItems = await exactCatalog(request, verifiedIdentity.accessToken, "status-definitions");
    const activeDefinitions = statusItems.filter((item) => item.isActive === true && item.statusDomainId === domain.id && Number.isSafeInteger(item.id)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const definition = activeDefinitions[0];
    if (!definition) throw new Error("No active StatusDefinition for EQUIPMENT was available.");
    const alternateType = activeTypes.find((item) => item.id !== equipmentType.id);
    const alternateDefinition = activeDefinitions.find((item) => item.id !== definition.id);
    if (!alternateType || !alternateDefinition) throw new Error("Relationship update certification requires a second active EquipmentType and Equipment StatusDefinition in QA.");
    evidence.catalog = { equipmentTypeId: equipmentType.id, equipmentDomainId: domain.id, statusDefinitionId: definition.id, alternateEquipmentTypeId: alternateType.id, alternateStatusDefinitionId: alternateDefinition.id, domainResolvedByCode: true };
    const preexisting = await listExact(request, verifiedIdentity.accessToken, marker);
    if (preexisting.length) throw new Error("Unique Equipment marker already exists; no write was attempted.");

    await page.goto("/equipments/new/");
    await expect(page.getByTestId("equipments-create-page-root")).toBeVisible();
    await expect(page.getByTestId("hub-image-dropzone")).toBeVisible();
    await expect(page.getByTestId("equipment-type-select")).toBeVisible();
    await page.getByLabel(/name|nome|nombre/i).fill(marker);
    await page.getByTestId("equipment-type-select").click(); await page.getByRole("option", { name: new RegExp(String(equipmentType.name), "i") }).click();
    await page.getByTestId("equipment-status-select").click(); await page.getByRole("option", { name: new RegExp(String(definition.name), "i") }).click();
    const serialBox = await page.getByTestId("equipment-serial-number-field").boundingBox();
    const formBox = await page.getByTestId("equipment-fields-section").boundingBox();
    if (!serialBox || !formBox || Math.abs(serialBox.width - (formBox.width - 48)) > 3) throw new Error("SerialNumber does not span the available form width.");
    await page.getByTestId("hub-image-file").setInputFiles("public/gerit-login-light.jpg");
    await expect.poll(() => page.getByTestId("hub-image").locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth > 0)).toBe(true);
    await expect(page.getByTestId("hub-image").locator('[role="status"]').last()).toBeVisible();
    await expect(page.getByRole("button", { name: /save|guardar|salvar/i })).toBeDisabled();
    await page.getByTestId("hub-image-remove").click();
    await expect(page.getByRole("button", { name: /save|guardar|salvar/i })).toBeEnabled();
    const createVisualMatrix = await captureEquipmentVisualMatrix(page, `${executionId}-create`, "equipments-create-page-root", async (localeCode) => {
      await page.getByLabel(/name|nome|nombre/i).fill(marker);
      const [typeName, statusName] = await Promise.all([
        localizedCatalogName(request, verifiedIdentity!.accessToken, "equipment-types", Number(equipmentType.id), localeCode),
        localizedCatalogName(request, verifiedIdentity!.accessToken, "status-definitions", Number(definition.id), localeCode),
      ]);
      await selectCatalogOption(page, "equipment-type-select", typeName);
      await selectCatalogOption(page, "equipment-status-select", statusName);
    });
    evidence.visualMatrix = { create: createVisualMatrix };
    await selectCatalogOption(page, "equipment-type-select", String(equipmentType.name));
    await selectCatalogOption(page, "equipment-status-select", String(definition.name));
    const fields = { equipmentTypeId: Number(equipmentType.id), statusDomainId: Number(domain.id), statusDefinitionId: Number(definition.id), serialNumber: `SN-${executionId.slice(0, 12)}`, urlImage: "", isActive: true };
    await page.getByLabel(/name|nome|nombre/i).fill("  ");
    await page.getByRole("button", { name: /save|guardar|salvar/i }).click();
    await expect(page).toHaveURL(/\/equipments\/new\/?$/);
    await expect(page.getByLabel(/name|nome|nombre/i)).toHaveValue("  ");
    await expect(page.locator('[role="status"][aria-live="assertive"]').filter({ hasText: /Dados inválidos|Invalid data|Datos inválidos/ })).toBeVisible();
    await page.getByLabel(/name|nome|nombre/i).fill(marker);
    for (const status of [403, 500]) {
      await page.route("**/api/gerit/v1/equipments/", async (route) => {
        if (route.request().method() === "POST") await route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ title: status === 403 ? "Forbidden" : "Service unavailable" }) });
        else await route.continue();
      });
      const failedSave = page.waitForResponse((response) => response.url().includes("/api/gerit/v1/equipments") && response.request().method() === "POST");
      await page.getByRole("button", { name: /save|guardar|salvar/i }).click();
      const failed = await failedSave;
      if (failed.status() !== status) throw new Error(`Expected mocked Equipment save failure HTTP ${status}; received ${failed.status()}.`);
      await expect(page).toHaveURL(/\/equipments\/new\/?$/);
      await expect(page.getByLabel(/name|nome|nombre/i)).toHaveValue(marker);
      await expect(toastRegion(page).filter({ hasText: status === 403 ? "Forbidden" : "Service unavailable" }).first()).toBeVisible();
      await expect(toastRegion(page).filter({ hasText: /Equipamento criado com sucesso\.|Equipo creado con éxito\.|Equipment created successfully\./ })).toHaveCount(0);
      await page.unroute("**/api/gerit/v1/equipments/");
    }
    await beginEquipmentCreate(manifestPath, { name: marker, executionId, userId: verifiedIdentity.userId, tenantId: verifiedIdentity.tenantId });
    primaryCreated = true;
    const createResponse = page.waitForResponse((response) => response.url().includes("/api/gerit/v1/equipments") && response.request().method() === "POST");
    await page.getByRole("button", { name: /save|guardar|salvar/i }).click();
    const created = await createResponse; const createBody = await created.json().catch(() => null) as { id?: number } | null;
    if (created.status() === 201 && Number.isSafeInteger(createBody?.id) && Number(createBody?.id) > 0) {
      ids.set(marker, Number(createBody!.id)); await registerOwnedEquipment(manifestPath, { name: marker, executionId, userId: verifiedIdentity.userId, tenantId: verifiedIdentity.tenantId, id: Number(createBody!.id), createHttp: 201 });
      await expect(page).toHaveURL(/\/equipments\/?$/);
      await expect(toastRegion(page).filter({ hasText: /Equipamento criado com sucesso\.|Equipo creado con éxito\.|Equipment created successfully\./ })).toBeVisible();
    } else if ([400, 409, 422].includes(created.status())) {
      await resolveRejectedEquipmentCreate(manifestPath, { name: marker, executionId, userId: verifiedIdentity.userId, tenantId: verifiedIdentity.tenantId, httpStatus: created.status() }); primaryCreated = false;
      throw new Error(`Equipment create was rejected with HTTP ${created.status()}.`);
    } else throw new Error(`Equipment POST result ${created.status()} is ambiguous; cleanup intent retained.`);
    evidence.operations = [...evidence.operations as unknown[], { action: "create", status: created.status(), route: page.url() }];
    const createdId = ids.get(marker)!;
    const createdDetail = await detail(request, verifiedIdentity.accessToken, createdId);
    if (createdDetail.status !== 200 || createdDetail.body?.tenantId !== verifiedIdentity.tenantId || createdDetail.body?.name !== marker || createdDetail.body?.equipmentTypeId !== equipmentType.id || createdDetail.body?.statusDomainId !== domain.id || createdDetail.body?.statusDefinitionId !== definition.id) throw new Error("Equipment create detail did not verify payload and tenant ownership.");
    await page.getByRole("textbox").first().fill(marker);
    await expect(page.getByText(marker, { exact: true })).toBeVisible();
    await page.getByText(marker, { exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/equipments/${createdId}/?$`));
    await expect(page.getByTestId("equipment-details-page-root")).toBeVisible();
    const editVisualMatrix = await captureEquipmentVisualMatrix(page, `${executionId}-edit`, "equipment-details-page-root");
    evidence.visualMatrix = { ...(evidence.visualMatrix as Record<string, unknown>), edit: editVisualMatrix };
    await page.getByLabel(/name|nome|nombre/i).fill(`${marker}-edited`);
    await expect(page.getByLabel(/name|nome|nombre/i)).toHaveValue(`${marker}-edited`);
    const editLocale = await page.locator("html").getAttribute("lang") ?? "pt-PT";
    const [alternateTypeName, alternateDefinitionName] = await Promise.all([
      localizedCatalogName(request, verifiedIdentity.accessToken, "equipment-types", Number(alternateType.id), editLocale),
      localizedCatalogName(request, verifiedIdentity.accessToken, "status-definitions", Number(alternateDefinition.id), editLocale),
    ]);
    await selectCatalogOption(page, "equipment-type-select", alternateTypeName);
    await selectCatalogOption(page, "equipment-status-select", alternateDefinitionName);
    await page.route(`**/api/gerit/v1/equipments/${createdId}/`, async (route) => {
      if (route.request().method() === "PUT") await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ title: "Service unavailable" }) });
      else await route.continue();
    });
    const failedUpdate = page.waitForResponse((response) => response.url().includes(`/api/gerit/v1/equipments/${createdId}`) && response.request().method() === "PUT");
    await page.getByRole("button", { name: /save|guardar|salvar/i }).click();
    if ((await failedUpdate).status() !== 500) throw new Error("Expected mocked Equipment update failure HTTP 500.");
    await expect(page).toHaveURL(new RegExp(`/equipments/${createdId}/?$`));
    await expect(page.getByLabel(/name|nome|nombre/i)).toHaveValue(`${marker}-edited`);
    await expect(page.getByTestId("equipment-type-select")).toContainText(alternateTypeName);
    await expect(page.getByTestId("equipment-status-select")).toContainText(alternateDefinitionName);
    await expect(toastRegion(page).filter({ hasText: "Service unavailable" }).first()).toBeVisible();
    await expect(toastRegion(page).filter({ hasText: /Equipamento atualizado com sucesso\.|Equipo actualizado con éxito\.|Equipment updated successfully\./ })).toHaveCount(0);
    await page.unroute(`**/api/gerit/v1/equipments/${createdId}/`);
    const updateResponse = page.waitForResponse((response) => response.url().includes(`/api/gerit/v1/equipments/${createdId}`) && response.request().method() === "PUT");
    await page.getByRole("button", { name: /save|guardar|salvar/i }).click();
    const updated = await updateResponse; if (updated.status() !== 204) throw new Error(`Equipment PUT must return 204; received ${updated.status()}.`);
    const updatedDetail = await detail(request, verifiedIdentity.accessToken, createdId);
    if (updatedDetail.status !== 200 || updatedDetail.body?.id !== createdId || updatedDetail.body?.name !== `${marker}-edited` || updatedDetail.body?.tenantId !== verifiedIdentity.tenantId || updatedDetail.body?.equipmentTypeId !== alternateType.id || updatedDetail.body?.statusDomainId !== domain.id || updatedDetail.body?.statusDefinitionId !== alternateDefinition.id) throw new Error("Equipment update detail did not verify the exact same-run changes and relationship persistence.");
    await recordOwnedEquipmentRename(manifestPath, { id: createdId, executionId, updatedName: `${marker}-edited` });
    evidence.operations = [...evidence.operations as unknown[], { action: "update", status: 204, equipmentTypeId: alternateType.id, statusDomainId: domain.id, statusDefinitionId: alternateDefinition.id, relationshipsPersisted: true }];
    await expect(page).toHaveURL(/\/equipments\/?$/);
    await expect(toastRegion(page).filter({ hasText: /Equipamento atualizado com sucesso\.|Equipo actualizado con éxito\.|Equipment updated successfully\./ })).toBeVisible();
    await expect(page.getByTestId("equipments-page-root")).toBeVisible();
    await page.getByRole("textbox").first().fill(`${marker}-edited`);
    await expect(page.getByText(`${marker}-edited`, { exact: true })).toBeVisible();
    const equipmentRow = page.getByRole("row").filter({ hasText: `${marker}-edited` });
    const deactivatePromise = page.waitForResponse((response) => response.request().method() === "PATCH" && new URL(response.url()).pathname.replace(/\/+$/, "").endsWith(`/equipments/${createdId}/deactivate`));
    await equipmentRow.getByRole("button", { name: /deactivate|desativar|desactivar/i }).click();
    const deactivateResponse = await deactivatePromise;
    if (!deactivateResponse.ok()) throw new Error(`Equipment Deactivate failed with HTTP ${deactivateResponse.status()}.`);
    const deactivated = await detail(request, verifiedIdentity.accessToken, createdId);
    if (deactivated.status !== 200 || deactivated.body?.isActive !== false) throw new Error("Equipment Deactivate did not persist false.");
    const activatePromise = page.waitForResponse((response) => response.request().method() === "PATCH" && new URL(response.url()).pathname.replace(/\/+$/, "").endsWith(`/equipments/${createdId}/activate`));
    await equipmentRow.getByRole("button", { name: /activate|ativar|activar/i }).click();
    const activateResponse = await activatePromise;
    if (!activateResponse.ok()) throw new Error(`Equipment Activate failed with HTTP ${activateResponse.status()}.`);
    const activated = await detail(request, verifiedIdentity.accessToken, createdId);
    if (activated.status !== 200 || activated.body?.isActive !== true) throw new Error("Equipment Activate did not persist true.");
    evidence.operations = [...evidence.operations as unknown[], { action: "deactivate-activate", persisted: true }];

    const csv = `EquipmentTypeId;StatusDefinitionId;StatusDomainId;Name;SerialNumber;UrlImage\n${equipmentType.id};${definition.id};${domain.id};${csvMarker};SN-${executionId.slice(12, 24)};`;
    const csvPath = resolve(output, `${executionId}.csv`); await writeFile(csvPath, "\uFEFF" + csv, "utf8");
    const csvPreexisting = await listExact(request, verifiedIdentity.accessToken, csvMarker); if (csvPreexisting.length) throw new Error("Unique CSV marker already exists; upload blocked.");
    await beginEquipmentCreate(manifestPath, { name: csvMarker, executionId, userId: verifiedIdentity.userId, tenantId: verifiedIdentity.tenantId }); csvAttempted = true;
    const uploadResponsePromise = page.waitForResponse((response) => response.url().includes("/api/gerit/v1/equipments/bulk-upload") && response.request().method() === "POST");
    await page.locator('input[type="file"][accept*=".csv"]').setInputFiles(csvPath);
    const uploadResponse = await uploadResponsePromise;
    const uploadResult = await uploadResponse.json().catch(() => null) as unknown;
    let csvItems = await listExact(request, verifiedIdentity.accessToken, csvMarker);
    if (uploadResponse.ok() && uploadResult === true) {
      await expect.poll(async () => (await listExact(request, verifiedIdentity!.accessToken, csvMarker)).length, { timeout: 30_000 }).toBe(1);
      csvItems = await listExact(request, verifiedIdentity.accessToken, csvMarker);
    }
    if (csvItems.length === 0 && [400, 409, 422].includes(uploadResponse.status())) {
      await resolveRejectedEquipmentCreate(manifestPath, { name: csvMarker, executionId, userId: verifiedIdentity.userId, tenantId: verifiedIdentity.tenantId, httpStatus: uploadResponse.status() });
      throw new Error(`Equipment BulkUpload was rejected with HTTP ${uploadResponse.status()}; exhaustive marker lookup found no created record.`);
    }
    if (csvItems.length !== 1) throw new Error(`Equipment BulkUpload marker reconciliation found ${csvItems.length} records after HTTP ${uploadResponse.status()}; cleanup remains blocked as ambiguous.`);
    const csvDetail = await detail(request, verifiedIdentity.accessToken, csvItems[0].id);
    if (csvDetail.status !== 200 || csvDetail.body?.name !== csvMarker || csvDetail.body?.tenantId !== verifiedIdentity.tenantId) throw new Error("BulkUpload marker is not uniquely tied to this tenant.");
    ids.set(csvMarker, csvItems[0].id); await registerOwnedEquipment(manifestPath, { name: csvMarker, executionId, userId: verifiedIdentity.userId, tenantId: verifiedIdentity.tenantId, id: csvItems[0].id, createHttp: 201 });
    if (!uploadResponse.ok() || uploadResult !== true) throw new Error(`Equipment BulkUpload created the uniquely identified marker but did not satisfy the success contract (HTTP ${uploadResponse.status()}, boolean true required).`);
    evidence.operations = [...evidence.operations as unknown[], { action: "bulk-upload", rowCount: 1, reconciled: true }];

    for (const [name, id] of ids) {
      await markEquipmentDeleteAttempted(manifestPath, id);
      await page.goto(`/equipments/${id}/`);
      await expect(page.getByTestId("equipment-details-page-root")).toBeVisible();
      await page.getByRole("button", { name: /delete|eliminar|excluir/i }).click();
      const dialog = page.getByTestId("hub-confirm-dialog-content");
      await expect(dialog).toBeVisible();
      const deleteResponse = page.waitForResponse((response) => response.url().includes(`/api/gerit/v1/equipments/${id}`) && response.request().method() === "DELETE");
      await dialog.getByRole("button", { name: /delete|eliminar|excluir/i }).click();
      const deletion = await deleteResponse;
      const followUp = await detail(request, verifiedIdentity.accessToken, id);
      await confirmEquipmentDeleted(manifestPath, { id, executionId, deleteHttp: deletion.status(), followUpReadHttp: followUp.status });
      evidence.operations = [...evidence.operations as unknown[], { action: "delete", name, deleteHttp: deletion.status(), followUpReadHttp: followUp.status }];
    }
    evidence.cleanup = "PASS";
  } finally {
    if (verifiedIdentity && (primaryCreated || csvAttempted)) {
      const state = await readEquipmentsCleanupManifest(manifestPath);
      if (state.status === "pending" && state.manifest?.executionId === executionId) {
        const cleaned = await cleanupOwnedEquipments({
          path: manifestPath, executionId, session: { userId: verifiedIdentity.userId, tenantId: verifiedIdentity.tenantId },
          getById: (id) => detail(request, verifiedIdentity!.accessToken, id),
          deleteById: async (id) => { const response = await request.delete(`/api/gerit/v1/equipments/${id}/`, { headers: { Authorization: `Bearer ${verifiedIdentity!.accessToken}` } }); return { status: response.status() }; },
        });
        evidence.cleanup = cleaned.status;
      }
    }
    const finalState = await readEquipmentsCleanupManifest(manifestPath); evidence.manifestStatus = finalState.status;
    await testInfo.attach("equipments-sanitized-evidence", { body: Buffer.from(JSON.stringify(evidence, null, 2)), contentType: "application/json" });
    await writeFile(resolve(output, "journey-evidence.json"), JSON.stringify(evidence, null, 2), "utf8");
    if (finalState.status !== "clear") throw new Error("Equipments cleanup remains pending or ambiguous; next QA run is blocked.");
  }
});
