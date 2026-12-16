import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { authenticateFromLogin } from "./auth";
import { installVisualPointer } from "./visual-pointer";
import { beginParameterizationCreate, cleanupParameterizationRecord, confirmParameterizationDelete, markParameterizationDeleteAttempted, readParameterizationManifest, reconcileParameterizationCreate, registerParameterizationCreate } from "../../../scripts/e2e/parameterization-cleanup.mjs";
import { authorizeCapabilityQaMutation, isParameterizationPageWriteAllowed } from "../../../scripts/e2e/mutating-capabilities.mjs";

type Capability = "address-types" | "status-domains" | "status-definitions" | "file-types";
type Detail = { id: number; tenantId?: number; name?: string; code?: string; mimeType?: string; extension?: string; statusDomainId?: number; isActive?: boolean };
const routes: Record<Capability, string> = { "address-types": "address-types", "status-domains": "status-types", "status-definitions": "visit-status", "file-types": "file-types" };
const resources: Record<Capability, string> = { "address-types": "AddressTypes", "status-domains": "StatusDomains", "status-definitions": "StatusDefinitions", "file-types": "FileTypes" };
const normalized = (value: string) => value.toLowerCase().replace(/[\s_-]/g, "");

async function identity(page: Page, email: string, capability: Capability) {
  return page.evaluate(({ configuredEmail, resource }) => {
    try {
      const session = JSON.parse(localStorage.getItem("gerit.auth.session.v1") ?? "null");
      const token = session?.accessToken;
      const claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      const normalize = (value: string) => value.toLowerCase().replace(/[\s_-]/g, "");
      const grants = Object.entries(claims.permissions ?? {}).find(([key]) => normalize(key) === normalize(resource))?.[1];
      const roles = Array.isArray(claims.role) ? claims.role : [claims.role];
      if (!Number.isSafeInteger(session.userId) || !Number.isSafeInteger(session.tenantId) || session.userId <= 0 || session.tenantId <= 0 ||
          Number(claims.sub) !== session.userId || Number(claims.tenant_id) !== session.tenantId ||
          session.email?.trim().toLowerCase() !== configuredEmail.trim().toLowerCase() ||
          (typeof claims.email === "string" && claims.email.trim().toLowerCase() !== configuredEmail.trim().toLowerCase()) ||
          !roles.some((role: unknown) => ["admin", "backoffice", "manager"].includes(String(role).toLowerCase())) || !Array.isArray(grants)) return null;
      return { userId: session.userId as number, tenantId: session.tenantId as number, token: token as string, grants: grants.map((value: unknown) => normalize(String(value))) };
    } catch { return null; }
  }, { configuredEmail: email, resource: resources[capability] });
}

async function api(request: APIRequestContext, token: string, method: "GET" | "DELETE", path: string): Promise<{ status: number; body: Detail | null }> {
  const response = await request.fetch(path, { method, headers: { Authorization: `Bearer ${token}` } });
  return { status: response.status(), body: await response.json().catch(() => null) as Detail | null };
}

async function listDetails(request: APIRequestContext, token: string, capability: Capability, marker: string): Promise<Detail[]> {
  const prefix = `/api/gerit/v1/${capability}`;
  const headers = { Authorization: `Bearer ${token}` };
  const ids = new Set<number>();
  if (capability === "status-definitions" || capability === "status-domains") {
    const response = await request.get(`${prefix}/`, { headers });
    const body = await response.json().catch(() => null) as Array<{ id: number }> | null;
    if (response.status() !== 200 || !Array.isArray(body)) throw new Error(`${capability} list precheck failed.`);
    body.forEach((item) => { if (Number.isSafeInteger(item.id) && item.id > 0) ids.add(item.id); });
  } else {
    for (let pageNumber = 1; pageNumber <= 100; pageNumber += 1) {
      const response = await request.get(`${prefix}/paged/?Search=${encodeURIComponent(marker)}&PageNumber=${pageNumber}&PageSize=100&SortBy=Name&SortDirection=asc`, { headers });
      const body = await response.json().catch(() => null) as { items?: Array<{ id: number }>; totalPages?: number } | null;
      if (response.status() !== 200 || !Array.isArray(body?.items) || !Number.isSafeInteger(body.totalPages) || body.totalPages! > 100) throw new Error(`${capability} paged precheck failed.`);
      body.items.forEach((item) => { if (Number.isSafeInteger(item.id) && item.id > 0) ids.add(item.id); });
      if (pageNumber >= body.totalPages!) break;
    }
  }
  return Promise.all([...ids].map(async (id) => {
    const result = await api(request, token, "GET", `${prefix}/${id}/`);
    if (result.status !== 200 || result.body?.id !== id) throw new Error(`${capability} detail precheck failed.`);
    return result.body;
  }));
}

async function visitDomain(request: APIRequestContext, token: string) {
  const response = await request.get("/api/gerit/v1/status-domains/", { headers: { Authorization: `Bearer ${token}` } });
  const items = await response.json().catch(() => null) as Array<{ id: number }> | null;
  if (response.status() !== 200 || !Array.isArray(items)) throw new Error("VISIT domain list unavailable.");
  const details = await Promise.all(items.map((item) => api(request, token, "GET", `/api/gerit/v1/status-domains/${item.id}/`)));
  const matches = details.filter((item) => item.status === 200 && (item.body as Detail & { code?: string })?.code === "VISIT");
  if (matches.length !== 1) throw new Error("VISIT domain is missing or ambiguous.");
  return matches[0].body!.id;
}

async function visualMatrix(page: Page, testInfo: { attach: (name: string, options: { body: Buffer; contentType: string }) => Promise<void> }, root: string, surface: string) {
  let captures = 0;
  const dismissNotification = async () => {
    await page.keyboard.press("Escape");
    await page.locator('[role="status"]').first().waitFor({ state: "hidden", timeout: 1_000 }).catch(() => undefined);
  };
  await page.route("**/api/gerit/v1/user-preferences/**", async (route) => {
    if (["GET", "HEAD"].includes(route.request().method())) await route.continue();
    else await route.fulfill({ status: 204 });
  });
  const initialViewport = page.viewportSize() ?? { width: 1440, height: 900 };
  const initialLocale = await page.locator("html").getAttribute("lang") ?? "pt-PT";
  const initialDark = await page.locator("html").evaluate((element) => element.classList.contains("dark"));
  const locales = [{ code: "pt-PT", label: "PT" }, { code: "pt-BR", label: "BR" }, { code: "en-US", label: "EN" }, { code: "es-ES", label: "ES" }];
  for (const locale of locales) {
    const selector = page.getByTestId("workspace-language-select");
    if ((await selector.innerText()).trim() !== locale.label) {
      await selector.click(); await page.getByRole("option", { name: locale.label, exact: true }).click();
      await expect.poll(() => page.locator("html").getAttribute("lang")).toBe(locale.code);
    }
    for (const theme of ["light", "dark"]) {
      await dismissNotification();
      const dark = await page.locator("html").evaluate((element) => element.classList.contains("dark"));
      if (dark !== (theme === "dark")) await page.getByTestId("theme-toggle").click();
      for (const viewport of [{ name: "desktop", width: 1440, height: 900 }, { name: "tablet", width: 834, height: 1112 }, { name: "mobile", width: 390, height: 844 }]) {
        await page.setViewportSize(viewport);
        await expect(page.getByTestId(root)).toBeVisible();
        const screenshot = await page.screenshot({ fullPage: true });
        await testInfo.attach(`${surface}-${locale.code}-${theme}-${viewport.name}`, { body: screenshot, contentType: "image/png" });
        captures += 1;
      }
    }
  }
  const selector = page.getByTestId("workspace-language-select");
  const originalLabel = locales.find((item) => item.code === initialLocale)?.label ?? "PT";
  if ((await selector.innerText()).trim() !== originalLabel) { await selector.click(); await page.getByRole("option", { name: originalLabel, exact: true }).click(); }
  const dark = await page.locator("html").evaluate((element) => element.classList.contains("dark"));
  if (dark !== initialDark) await page.getByTestId("theme-toggle").click();
  await page.setViewportSize(initialViewport);
  await page.unroute("**/api/gerit/v1/user-preferences/**");
  return captures;
}

async function assertAddressTypesDesignSystem(page: Page, surface: "list" | "create" | "edit", testInfo: { attach: (name: string, options: { body: Buffer; contentType: string }) => Promise<void> }) {
  const result = await page.getByTestId("parameterization-page-root").evaluate((root, currentSurface) => {
    const visible = (element: Element | null) => Boolean(element && (element as HTMLElement).getClientRects().length && getComputedStyle(element).visibility !== "hidden");
    const style = (element: Element | null) => element ? getComputedStyle(element) : null;
    const rootStyle = style(root);
    const form = root.querySelector("form");
    const buttons = [...root.querySelectorAll("button")].filter(visible);
    const actionButtons = buttons.filter((button) => button.getAttribute("aria-label") || button.querySelector("svg"));
    const row = root.querySelector("tbody tr");
    const rowStyle = style(row);
    const formBox = form?.getBoundingClientRect();
    const fields = [...(form?.querySelectorAll("input, textarea, [role='combobox']") ?? [])].filter(visible).map((field) => ({
      width: Math.round(field.getBoundingClientRect().width), height: Math.round(field.getBoundingClientRect().height),
      borderRadius: style(field)?.borderRadius ?? null, outline: style(field)?.outlineStyle ?? null,
    }));
    const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth;
    const focusIndicators = [...root.querySelectorAll("button, input, textarea, [role='combobox']")].filter(visible).every((element) => {
      const current = getComputedStyle(element); return current.outlineStyle !== "none" || current.boxShadow !== "none";
    });
    const formColumnCount = form ? getComputedStyle(form).gridTemplateColumns.split(" ").filter(Boolean).length : 0;
    const accessibleControls = [...root.querySelectorAll("button, input, textarea, [role='combobox']")].filter(visible).every((element) => Boolean(element.getAttribute("aria-label") || element.getAttribute("aria-labelledby") || (element as HTMLInputElement).labels?.length || element.textContent?.trim()));
    return {
      surface: currentSurface, rootRadius: rootStyle?.borderRadius ?? null, rootShadow: rootStyle?.boxShadow ?? null,
      formColumns: form ? getComputedStyle(form).gridTemplateColumns : null, formWidth: formBox ? Math.round(formBox.width) : null,
      actionButtonSizes: actionButtons.map((button) => ({ width: Math.round(button.getBoundingClientRect().width), height: Math.round(button.getBoundingClientRect().height) })),
      rowHeight: row ? Math.round(row.getBoundingClientRect().height) : null, rowBorder: rowStyle?.borderBottomColor ?? null,
      fields, overflow, focusableCount: [...root.querySelectorAll("button, input, textarea, [role='combobox']")].filter(visible).length,
      formColumnCount, focusIndicators, accessibleControls,
    };
  }, surface);
  if (result.overflow) throw new Error(`${surface} AddressTypes surface has horizontal overflow.`);
  if (result.rootShadow && result.rootShadow !== "none") throw new Error(`${surface} AddressTypes surface introduces a non-canonical shadow.`);
  if (surface !== "list" && result.formColumnCount !== 12) throw new Error(`${surface} AddressTypes form must render a 12-column grid; observed ${result.formColumnCount}.`);
  if (result.actionButtonSizes.some((button) => button.width < 32 || button.height < 32)) throw new Error(`${surface} AddressTypes action target is below the 32px minimum.`);
  const criteria = [
    { id: "DS-01", status: result.rootRadius ? "PASS" : "NOT_VERIFIED", evidence: "surface radius" },
    { id: "DS-02", status: result.rootShadow === "none" ? "PASS" : "FAIL", evidence: "surface elevation" },
    { id: "DS-03", status: result.rowBorder ? "PASS" : "NOT_VERIFIED", evidence: "row border token" },
    { id: "DS-04", status: result.formColumnCount === 12 || surface === "list" ? "PASS" : "FAIL", evidence: "responsive grid columns" },
    { id: "DS-05", status: result.fields.every((field) => field.height >= 32) ? "PASS" : "FAIL", evidence: "control geometry" },
    { id: "DS-06", status: result.actionButtonSizes.every((button) => button.width >= 32 && button.height >= 32) ? "PASS" : "FAIL", evidence: "action targets" },
    { id: "DS-07", status: result.overflow === false ? "PASS" : "FAIL", evidence: "horizontal overflow" },
    { id: "DS-08", status: result.focusIndicators ? "PASS" : "NOT_VERIFIED", evidence: "focus indicators" },
    { id: "DS-09", status: result.accessibleControls ? "PASS" : "FAIL", evidence: "accessible names" },
    { id: "DS-10", status: "NOT_VERIFIED", evidence: "requires comparison with canonical Actions and Users captures" },
    { id: "DS-11", status: "NOT_VERIFIED", evidence: "requires visual inspection of hover and density states" },
    { id: "DS-12", status: "NOT_VERIFIED", evidence: "requires human visual review of typography, spacing and alignment" },
  ];
  const status = criteria.some((criterion) => criterion.status === "FAIL") ? "FAIL" : criteria.every((criterion) => criterion.status === "PASS") ? "PASS" : "NOT_VERIFIED";
  await testInfo.attach(`address-types-${surface}-design-system`, { body: Buffer.from(JSON.stringify({ measurements: result, criteria, status }, null, 2)), contentType: "application/json" });
  if (status !== "PASS") throw new Error(`${surface} AddressTypes Design System criteria are ${status}; no incomplete matrix may be certified.`);
}

export function defineParameterizationJourney(capability: Capability) {
  test.use({ serviceWorkers: "block" });
  test(`${resources[capability]} cleanup recovery`, async ({ page, request }, testInfo) => {
    test.setTimeout(120_000);
    test.skip(process.env.E2E_PARAMETERIZATION_CLEANUP_RECOVERY !== "true", "Recovery was not selected by the canonical runner.");
    authorizeCapabilityQaMutation(capability, process.env);
    const directory = resolve(`.e2e-debug/${capability}-journey`);
    const manifestPath = resolve(directory, "cleanup-manifest.json");
    const state = await readParameterizationManifest(manifestPath, capability);
    const record = state.manifest?.records[0];
    if (state.status !== "pending" || !record || state.manifest?.records.length !== 1 || record.status !== "pending") throw new Error("Recovery requires one valid pending manifest record.");
    await installVisualPointer(page);
    await authenticateFromLogin(page);
    const owner = await identity(page, process.env.E2E_USER_EMAIL ?? "", capability);
    const readGrants = ["read"];
    if (!owner || record.userId !== owner.userId || record.tenantId !== owner.tenantId || ![...readGrants, "delete"].every((grant) => owner.grants.includes(grant))) throw new Error("Recovery identity, tenant or read/delete grants do not match the manifest.");
    const marker = record.marker;
    const extension = `e2e${record.executionId.slice(0, 12)}`;
    const mimeType = `application/x-${marker.toLowerCase()}`;
    const matches = (item: Detail, value: string) => capability === "file-types"
      ? [mimeType, `${mimeType}-updated`].includes(item.mimeType ?? "") && item.extension === extension
      : [value, `${value}-updated`].includes(item.name ?? "");
    const path = `/api/gerit/v1/${capability}`;
    const get = (id: number) => api(request, owner.token, "GET", `${path}/${id}/`);
    const list = () => listDetails(request, owner.token, capability, capability === "file-types" ? mimeType : marker);
    if (record.id === null) await reconcileParameterizationCreate(manifestPath, { capability, executionId: record.executionId, marker, userId: owner.userId, tenantId: owner.tenantId, list, get, matches });
    await cleanupParameterizationRecord(manifestPath, { capability, executionId: record.executionId, marker, userId: owner.userId, tenantId: owner.tenantId, list, get, remove: (id: number) => api(request, owner.token, "DELETE", `${path}/${id}/`), matches });
    if ((await readParameterizationManifest(manifestPath, capability)).status !== "clear") throw new Error("Recovery cleanup remains pending.");
    await testInfo.attach("parameterization-recovery", { body: Buffer.from(JSON.stringify({ capability, executionId: record.executionId, cleanup: "PASS" })), contentType: "application/json" });
  });
  test(`${resources[capability]} CRUD and visual matrix with deterministic cleanup`, async ({ page, request }, testInfo) => {
    test.setTimeout(360_000);
    test.skip(process.env.E2E_PARAMETERIZATION_CLEANUP_RECOVERY === "true", "Recovery never creates new records.");
    const approval = `E2E_${capability.toUpperCase().replaceAll("-", "_")}_QA_MUTATION_APPROVAL`;
    if (process.env.CI === "true" || process.env.E2E_MUTATING_APPROVED !== "true" || process.env[approval] !== "true") throw new Error(`${capability} requires dedicated local per-run mutation approvals.`);
    authorizeCapabilityQaMutation(capability, process.env);
    const directory = resolve(`.e2e-debug/${capability}-journey`);
    const manifestPath = resolve(directory, "cleanup-manifest.json");
    if ((await readParameterizationManifest(manifestPath, capability)).status !== "clear") throw new Error("Pending or invalid cleanup blocks this journey before login.");
    const executionId = randomUUID();
    const marker = `E2E-PARAM-${executionId}`;
    const extension = `e2e${executionId.slice(0, 12)}`;
    const mimeType = `application/x-${marker.toLowerCase()}`;
    const matches = (item: Detail, value: string) => capability === "file-types"
      ? [mimeType, `${mimeType}-updated`].includes(item.mimeType ?? "") && item.extension === extension
      : [value, `${value}-updated`].includes(item.name ?? "");
    const path = `/api/gerit/v1/${capability}`;
    const detail = (id: number, token: string) => api(request, token, "GET", `${path}/${id}/`);
    const list = (token: string) => listDetails(request, token, capability, capability === "file-types" ? mimeType : marker);
    let owner: Awaited<ReturnType<typeof identity>> = null;
    let createAttempted = false;
    const rejectedWrites: string[] = [];
    const evidence: Record<string, unknown> = { capability, executionId, cleanup: "NOT_STARTED" };
    await mkdir(directory, { recursive: true });
    await installVisualPointer(page);
    await page.route("**/api/**", async (route) => {
      const requestEvent = route.request();
      const url = new URL(requestEvent.url());
      const method = requestEvent.method().toUpperCase();
      if (url.origin !== new URL(process.env.E2E_BASE_URL!).origin) { rejectedWrites.push(`${method} external origin`); await route.abort(); return; }
      if (["GET", "HEAD"].includes(method)) { await route.continue(); return; }
      if (url.pathname.startsWith("/api/gerit/v1/user-preferences/")) { await route.fulfill({ status: 204 }); return; }
      if (method === "POST" && /^\/api\/auth\/(?:login|refresh)\/?$/.test(url.pathname)) { await route.continue(); return; }
      if (isParameterizationPageWriteAllowed(capability, method, url.pathname)) { await route.continue(); return; }
      rejectedWrites.push(`${method} ${url.pathname}`);
      await route.abort();
    });
    try {
      await authenticateFromLogin(page);
      evidence.login = 200;
      owner = await identity(page, process.env.E2E_USER_EMAIL ?? "", capability);
      const readGrants = ["read"];
      const requiredGrants = [...readGrants, "create", "update", "activate", "deactivate", "delete"];
      if (!owner) throw new Error("Identity, tenant, role or capability grants were not verified before mutation.");
      const missingGrants = requiredGrants.filter((grant) => !owner!.grants.includes(normalized(grant)));
      if (missingGrants.length) throw new Error(`Missing ${resources[capability]} grants before mutation: ${missingGrants.join(", ")}.`);
      if (capability === "status-definitions") {
        const domainGrants = await identity(page, process.env.E2E_USER_EMAIL ?? "", "status-domains");
        if (!domainGrants || !domainGrants.grants.includes("read")) throw new Error("VISIT domain Read grant was not verified.");
      }
      const domainId = capability === "status-definitions" ? await visitDomain(request, owner.token) : null;
      if ((await list(owner.token)).some((item) => matches(item, marker))) throw new Error("Synthetic marker already exists.");
      const sidebar = page.getByTestId("desktop-sidebar");
      await expect(sidebar).toBeVisible();
      const settingsSection = sidebar.locator('button[data-sidebar-section="settings"]');
      if (await settingsSection.getAttribute("aria-expanded") === "false") await settingsSection.click();
      const link = sidebar.locator(`a[href^="/${routes[capability]}"]`);
      await link.click();
      await expect(page).toHaveURL(new RegExp(`/${routes[capability]}/$`));
      await expect(page.getByTestId("parameterization-page-root")).toBeVisible();
      await expect(page.getByRole("table")).toBeVisible();
      evidence.visualCaptures = Number(evidence.visualCaptures ?? 0) + await visualMatrix(page, testInfo, "parameterization-page-root", "list");
      if (capability === "address-types") await assertAddressTypesDesignSystem(page, "list", testInfo);
      await page.getByRole("button", { name: /add|adicionar|añadir|criar/i }).click();
      await expect(page).toHaveURL(new RegExp(`/${routes[capability]}/new/$`));
      const form = page.locator("form");
      if (capability === "file-types") {
        await form.getByLabel(/mime/i).fill(mimeType);
        await form.getByLabel(/extension|extensão|extensión/i).fill(extension);
      } else {
        await form.getByRole("textbox").first().fill(marker);
        for (const language of [/Portugu[eê]s \(Brasil\)/i, /Ingl[eê]s|English|Inglés/i, /Espanhol|Español|Spanish/i]) {
          await form.getByRole("combobox", { name: /language|idioma/i }).click();
          await page.getByRole("option", { name: language }).click();
          await form.getByRole("textbox").first().fill(marker);
        }
        await form.getByRole("combobox", { name: /language|idioma/i }).click();
        await page.getByRole("option", { name: /Ingl[eê]s|English|Inglés/i }).click();
        await expect(form.getByRole("textbox").first()).toHaveValue(marker);
        if (capability === "status-definitions") await form.getByLabel(/display order|ordem|orden/i).fill("9000");
      }
      const nativeFormState = await form.evaluate((node) => ({
        valid: (node as HTMLFormElement).checkValidity(),
        requiredFields: [...node.querySelectorAll("[required]")].map((field) => ({
          name: field.getAttribute("name"),
          testId: field.getAttribute("data-testid"),
          valueLength: (field as HTMLInputElement).value?.length ?? 0,
        })),
      }));
      expect(nativeFormState.valid, JSON.stringify(nativeFormState.requiredFields)).toBe(true);
      evidence.visualCaptures = Number(evidence.visualCaptures ?? 0) + await visualMatrix(page, testInfo, "parameterization-page-root", "create");
      if (capability === "address-types") await assertAddressTypesDesignSystem(page, "create", testInfo);
      await beginParameterizationCreate(manifestPath, { capability, executionId, marker, userId: owner.userId, tenantId: owner.tenantId });
      createAttempted = true;
      const [created] = await Promise.all([
        page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.replace(/\/$/, "") === path),
        page.getByRole("button", { name: /save|guardar|salvar/i }).click(),
      ]);
      evidence.create = created.status();
      expect(created.status()).toBe(201);
      const payload = await created.json() as { id?: number };
      if (!Number.isSafeInteger(payload.id) || payload.id! <= 0) throw new Error("POST 201 did not return a valid ID.");
      await registerParameterizationCreate(manifestPath, { capability, executionId, marker, userId: owner.userId, tenantId: owner.tenantId, id: payload.id, createHttp: 201 });
      const createdDetail = await detail(payload.id!, owner.token);
      expect(createdDetail.status).toBe(200);
      expect(createdDetail.body?.id).toBe(payload.id);
      if (!matches(createdDetail.body!, marker) || (Number.isSafeInteger(createdDetail.body?.tenantId) && createdDetail.body!.tenantId! > 0 && createdDetail.body?.tenantId !== owner.tenantId) || (domainId !== null && createdDetail.body?.statusDomainId !== domainId)) throw new Error("Created detail does not match marker, tenant or VISIT domain.");
      const searchTerm = capability === "status-domains" ? createdDetail.body?.code : capability === "file-types" ? mimeType : marker;
      if (!searchTerm) throw new Error("Created record has no supported search key.");
      const search = page.getByPlaceholder(/search|pesquis|buscar/i);
      await search.fill(searchTerm);
      const row = capability === "file-types"
        ? page.getByRole("row").filter({ has: page.getByRole("button", { name: /edit|editar/i }) })
        : page.getByRole("row", { name: new RegExp(marker) });
      await expect(row).toBeVisible();
      if (capability === "file-types") await expect(page.getByRole("table").getByRole("row")).toHaveCount(2);
      const statusFilter = page.getByRole("combobox", { name: /status|estado/i });
      await statusFilter.click();
      await page.getByRole("option", { name: /^(inactive|inativos|inactivos)$/i }).click();
      if (capability !== "file-types") await expect(row).toHaveCount(0);
      await statusFilter.click();
      await page.getByRole("option", { name: /^(active|ativos|activos)$/i }).click();
      await expect(row).toBeVisible();
      evidence.searchAndStatusFilter = "PASS";
      const editingDetail = page.waitForResponse((response) => response.request().method() === "GET" && new URL(response.url()).pathname.endsWith(`/${capability}/${payload.id}/`));
      await row.getByRole("button", { name: /edit|editar/i }).click();
      expect((await editingDetail).status()).toBe(200);
      await expect(page.getByRole("button", { name: /save|guardar|salvar/i })).toBeVisible();
      if (capability !== "status-definitions" && capability !== "file-types") await expect(form.getByRole("textbox").first()).toHaveValue(marker);
      if (capability === "file-types") await expect(form.getByLabel(/mime/i)).toHaveValue(mimeType);
      if (capability === "status-definitions") await expect(form.getByLabel(/display order|ordem|orden/i)).toHaveValue("9000");
      evidence.visualCaptures = Number(evidence.visualCaptures ?? 0) + await visualMatrix(page, testInfo, "parameterization-page-root", "edit");
      if (capability === "address-types") await assertAddressTypesDesignSystem(page, "edit", testInfo);
      if (capability === "status-definitions") await form.getByLabel(/display order|ordem|orden/i).fill("9001");
      else if (capability === "file-types") await form.getByLabel(/mime/i).fill(`${mimeType}-updated`);
      else await form.getByRole("textbox").first().fill(`${marker}-updated`);
      const [updatedResponse] = await Promise.all([
        page.waitForResponse((response) => response.request().method() === "PUT" && new URL(response.url()).pathname.endsWith(`/${capability}/${payload.id}/`)),
        page.getByRole("button", { name: /save|guardar|salvar/i }).click(),
      ]);
      expect(updatedResponse.status()).toBe(200);
      evidence.update = 200;
      await expect(page).toHaveURL(new RegExp(`/${routes[capability]}/$`));
      const updatedSearchTerm = capability === "file-types" ? `${mimeType}-updated` : `${marker}-updated`;
      await search.fill(updatedSearchTerm);
      const activeRow = page.getByRole("row").filter({ hasText: capability === "file-types" ? updatedSearchTerm : marker });
      await expect(activeRow).toBeVisible();
      const deactivated = page.waitForResponse((response) => response.request().method() === "PATCH" && new URL(response.url()).pathname.endsWith(`/${capability}/${payload.id}/deactivate/`));
      await activeRow.getByRole("button", { name: /deactivate|desativar|desactivar/i }).click();
      expect((await deactivated).status()).toBe(200);
      await expect.poll(async () => (await detail(payload.id!, owner!.token)).body?.isActive).toBe(false);
      await expect.poll(async () => (await list(owner!.token)).find((item) => matches(item, searchTerm))?.isActive).toBe(false);
      await search.fill("");
      await search.fill(searchTerm);
      await expect(activeRow).toHaveCount(0);
      await statusFilter.click();
      await page.getByRole("option", { name: /^(inactive|inativos|inactivos)$/i }).click();
      await expect(activeRow).toBeVisible();
      await activeRow.getByRole("button", { name: /activate|ativar|activar/i }).click();
      await expect.poll(async () => (await detail(payload.id!, owner!.token)).body?.isActive).toBe(true);
      await statusFilter.click();
      await page.getByRole("option", { name: /^(active|ativos|activos)$/i }).click();
      evidence.lifecycle = "PASS";
      await search.fill(updatedSearchTerm);
      const deleteRow = page.getByRole("row").filter({ hasText: capability === "file-types" ? updatedSearchTerm : marker });
      await expect(deleteRow).toBeVisible();
      await deleteRow.getByRole("button", { name: /delete|eliminar|excluir/i }).click();
      await expect(page.getByTestId("confirm-dialog-content")).toBeVisible();
      await markParameterizationDeleteAttempted(manifestPath, { capability, executionId, id: payload.id! });
      const deletedResponse = page.waitForResponse((response) => response.request().method() === "DELETE" && new URL(response.url()).pathname.endsWith(`/${capability}/${payload.id}/`));
      await page.getByTestId("confirm-dialog-content").getByRole("button", { name: /delete|eliminar|excluir/i }).click();
      expect((await deletedResponse).status()).toBe(200);
      const afterDelete = await detail(payload.id!, owner.token);
      expect(afterDelete.status).toBe(410);
      await confirmParameterizationDelete(manifestPath, { capability, executionId, id: payload.id!, deleteHttp: 200, followUpReadHttp: 410 });
      evidence.delete = 200;
      evidence.cleanup = "PASS";
      expect(rejectedWrites).toEqual([]);
    } finally {
      if (createAttempted) {
        try {
          if (!owner) throw new Error("Authenticated owner is unavailable for cleanup.");
          const current = await readParameterizationManifest(manifestPath, capability);
          if (current.status !== "clear") {
            if (current.manifest?.records[0]?.id === null) await reconcileParameterizationCreate(manifestPath, { capability, executionId, marker, userId: owner.userId, tenantId: owner.tenantId, list: () => list(owner!.token), get: (id: number) => detail(id, owner!.token), matches });
            await cleanupParameterizationRecord(manifestPath, { capability, executionId, marker, userId: owner.userId, tenantId: owner.tenantId, get: (id: number) => detail(id, owner!.token), list: () => list(owner!.token), remove: (id: number) => api(request, owner!.token, "DELETE", `${path}/${id}/`), matches });
          }
          evidence.cleanup = "PASS";
        } catch (error) { evidence.cleanup = "PENDING"; evidence.cleanupError = error instanceof Error ? error.message : "unknown"; throw error; }
      }
      await writeFile(resolve(directory, "http-evidence.json"), JSON.stringify(evidence, null, 2) + "\n", "utf8");
    }
  });
  if (capability === "address-types") {
    test("AddressTypes CSV import through UI with deterministic cleanup", async ({ page, request }, testInfo) => {
      test.setTimeout(180_000);
      const approval = "E2E_ADDRESS_TYPES_QA_MUTATION_APPROVAL";
      if (process.env.CI === "true" || process.env.E2E_MUTATING_APPROVED !== "true" || process.env[approval] !== "true") throw new Error("address-types CSV import requires dedicated local mutation approvals.");
      authorizeCapabilityQaMutation("address-types", process.env);
      const directory = resolve(".e2e-debug/address-types-csv-journey");
      const manifestPath = resolve(directory, "cleanup-manifest.json");
      if ((await readParameterizationManifest(manifestPath, "address-types")).status !== "clear") throw new Error("Pending or invalid CSV cleanup blocks this journey.");
      const executionId = randomUUID();
      const marker = `E2E-PARAM-${executionId}`;
      const matches = (item: Detail, value: string) => [item.name, item.code].includes(value);
      const path = "/api/gerit/v1/address-types";
      let owner: Awaited<ReturnType<typeof identity>> = null;
      let attempted = false;
      const evidence: Record<string, unknown> = { capability: "address-types", executionId, operation: "bulk-upload", cleanup: "PENDING" };
      const list = (token: string) => listDetails(request, token, "address-types", marker);
      const detail = (id: number, token: string) => api(request, token, "GET", `${path}/${id}/`);
      const rejectedWrites: string[] = [];
      await page.route("**/api/**", async (route) => {
        const requestEvent = route.request();
        const method = requestEvent.method().toUpperCase();
        const url = new URL(route.request().url());
        if (url.origin !== new URL(process.env.E2E_BASE_URL!).origin) { rejectedWrites.push(`${method} external origin`); await route.abort(); return; }
        if (["GET", "HEAD"].includes(method)) { await route.continue(); return; }
        if (method === "GET" && /^\/api\/gerit\/v1\/user-preferences\/$/.test(url.pathname)) { await route.continue(); return; }
        if (method === "POST" && /^\/api\/auth\/(?:login|refresh)\/?$/.test(url.pathname)) { await route.continue(); return; }
        if (isParameterizationPageWriteAllowed("address-types", method, url.pathname)) { await route.continue(); return; }
        rejectedWrites.push(`${method} ${url.pathname}`); await route.abort();
      });
      try {
        await installVisualPointer(page);
        await authenticateFromLogin(page);
        owner = await identity(page, process.env.E2E_USER_EMAIL ?? "", "address-types");
        if (!owner || !["read", "import", "delete"].every((grant) => owner!.grants.includes(grant))) throw new Error("AddressTypes Read/Import/Delete grants were not verified.");
        if ((await list(owner.token)).some((item) => matches(item, marker))) throw new Error("Synthetic CSV marker already exists.");
        const sidebar = page.getByTestId("desktop-sidebar");
        await expect(sidebar).toBeVisible();
        const settings = sidebar.locator('button[data-sidebar-section="settings"]');
        if (await settings.getAttribute("aria-expanded") === "false") await settings.click();
        await sidebar.locator('a[href^="/address-types"]').click();
        await expect(page).toHaveURL(/\/address-types\/$/);
        await expect(page.getByTestId("parameterization-page-root")).toBeVisible();
        await beginParameterizationCreate(manifestPath, { capability: "address-types", executionId, marker, userId: owner.userId, tenantId: owner.tenantId });
        attempted = true;
        const csv = `EnglishName;EnglishDescription;Name;Description\n${marker};CSV E2E description;${marker};Descrição CSV E2E\n`;
        const [uploaded] = await Promise.all([
          page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/gerit/v1/address-types/bulk-upload/"),
          page.locator('input[type="file"]').setInputFiles({ name: `${executionId}.csv`, mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") }),
        ]);
        evidence.importHttp = uploaded.status();
        expect(uploaded.status()).toBe(200);
        await expect(page.getByTestId("parameterization-page-root")).toBeVisible();
        await reconcileParameterizationCreate(manifestPath, { capability: "address-types", executionId, marker, userId: owner.userId, tenantId: owner.tenantId, list: () => list(owner!.token), get: (id: number) => detail(id, owner!.token), matches });
        await cleanupParameterizationRecord(manifestPath, { capability: "address-types", executionId, marker, userId: owner.userId, tenantId: owner.tenantId, get: (id: number) => detail(id, owner!.token), list: () => list(owner!.token), remove: (id: number) => api(request, owner!.token, "DELETE", `${path}/${id}/`), matches });
        evidence.cleanup = "PASS";
        expect(rejectedWrites).toEqual([]);
        await testInfo.attach("address-types-csv-http-evidence", { body: Buffer.from(JSON.stringify(evidence, null, 2)), contentType: "application/json" });
      } finally {
        if (attempted && owner) {
          const current = await readParameterizationManifest(manifestPath, "address-types");
          if (current.status !== "clear") await cleanupParameterizationRecord(manifestPath, { capability: "address-types", executionId, marker, userId: owner.userId, tenantId: owner.tenantId, get: (id: number) => detail(id, owner!.token), list: () => list(owner!.token), remove: (id: number) => api(request, owner!.token, "DELETE", `${path}/${id}/`), matches });
        }
        await writeFile(resolve(directory, "http-evidence.json"), JSON.stringify(evidence, null, 2) + "\n", "utf8");
      }
    });
  }
}
