import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { expect, test, type Page, type Route, type TestInfo } from "@playwright/test";
import { authenticateFromLogin } from "./helpers/auth";
import { installVisualPointer } from "./helpers/visual-pointer";
import { classifyReadOnlyApiRequest } from "../../scripts/e2e/read-only-api-guard.mjs";

test.use({ trace: "off", screenshot: "off", video: "off" });

const usersLabel = /^(users|utilizadores|usuários|usuarios)$/i;
const addLabel = /^(add|adicionar|agregar)$/i;
const backLabel = /^(back|voltar|volver)$/i;

function userFixture(id: number, isActive: boolean) {
  return {
    id,
    name: id === 1 ? "E2E Own Account Fixture" : "E2E Other Account Fixture",
    email: id === 1 ? "own-account@example.invalid" : "other-account@example.invalid",
    phoneNumber: null,
    lastAccessAt: "2026-01-02T03:04:00Z",
    isActive,
    urlImage: null,
    isDeleted: false,
    createdBy: 1,
    createdAt: "2026-01-01T00:00:00Z",
    modifiedBy: null,
    modifiedAt: null,
  };
}

async function applyTheme(page: Page, target: "light" | "dark") {
  const activeTheme = async () => page.locator("html").evaluate((element) => element.classList.contains("dark") ? "dark" : "light");
  if (await activeTheme() !== target) {
    await page.getByTestId("theme-toggle").click();
    await expect.poll(activeTheme).toBe(target);
  }
  await page.waitForTimeout(350);
}

async function captureMatrix(page: Page, testInfo: TestInfo, scenario: string) {
  const header = page.getByTestId("user-form-header");
  const heading = header.getByRole("heading", { level: 1 });
  const subtitle = header.locator("p");
  const backButtons = page.getByRole("button", { name: backLabel });
  await expect(header).toBeVisible();
  await expect(header.getByRole("button", { name: backLabel })).toHaveCount(0);
  await expect(heading).toBeVisible();
  await expect(subtitle).toBeVisible();
  await expect(backButtons).toHaveCount(1);
  await expect(backButtons).toBeEnabled();

  const headerBox = await header.boundingBox();
  const headingBox = await heading.boundingBox();
  const headerPadding = await header.evaluate((element) => Number.parseFloat(getComputedStyle(element).paddingLeft));
  expect(headerBox).not.toBeNull();
  expect(headingBox).not.toBeNull();
  expect(Math.abs(headingBox!.x - headerBox!.x - headerPadding)).toBeLessThan(3);
  await expect.poll(() => page.locator("body").evaluate((body) => body.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  for (const theme of ["light", "dark"] as const) {
    await applyTheme(page, theme);
    for (const [viewport, size] of [
      ["desktop", { width: 1440, height: 900 }],
      ["mobile", { width: 390, height: 844 }],
    ] as const) {
      await page.setViewportSize(size);
      await page.mouse.move(28, 28);
      await expect(page.locator("#gerit-e2e-pointer")).toHaveClass(/visible/);
      await expect(header.getByRole("button", { name: backLabel })).toHaveCount(0);
      await expect(heading).toBeVisible();
      await expect(subtitle).toBeVisible();
      await expect.poll(() => page.locator("body").evaluate((body) => body.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      const name = `${scenario}-${theme}-${viewport}.png`;
      const path = testInfo.outputPath("users-header-visual", name);
      await mkdir(dirname(path), { recursive: true });
      await page.screenshot({ path, fullPage: true, animations: "disabled", maskColor: "#e9eef4", mask: [page.getByTestId("user-profile-menu-root")] });
      await testInfo.attach(name, { path, contentType: "image/png" });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await applyTheme(page, "light");
}

test("Users form headers have no duplicate Back action and retain read-only footer navigation", async ({ page }, testInfo) => {
  const interceptedPreferenceWrites: string[] = [];
  const attemptedBusinessWrites: string[] = [];
  const observedLoginStatuses: number[] = [];
  let ownUserId: number | null = null;
  let otherUserId: number | null = null;

  await installVisualPointer(page);
  const allowedOrigin = new URL(process.env.E2E_BASE_URL || "http://127.0.0.1:3100").origin;
  await page.context().route("**/*", async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname.toLowerCase().replace(/\.$/, "") === "gerit-api.vianahub.pt") {
      attemptedBusinessWrites.push(`${request.method()} direct-api-host`);
      await route.abort("blockedbyclient");
      return;
    }
    const normalizedPath = url.pathname.replace(/\/+$/, "");
    if (normalizedPath.startsWith("/api/gerit/v1/user-preferences") && request.method() !== "GET" && request.method() !== "HEAD") {
      interceptedPreferenceWrites.push(request.method());
      await route.fulfill({ status: request.method() === "POST" ? 201 : 200, contentType: "application/json", body: JSON.stringify(request.method() === "POST" ? { id: 2_147_483_000 } : true) });
      return;
    }
    const decision = classifyReadOnlyApiRequest({ pathname: url.pathname, method: request.method(), origin: url.origin, allowedOrigin });
    if (decision === "allow-authentication" || decision === "allow-business-read" || (decision === "outside-api" && ["GET", "HEAD", "OPTIONS"].includes(request.method()))) {
      if (request.method() === "GET" && normalizedPath === `/api/gerit/v1/users/${ownUserId}` && ownUserId !== null) {
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(userFixture(ownUserId, true)) });
        return;
      }
      if (request.method() === "GET" && normalizedPath === `/api/gerit/v1/users/${otherUserId}` && otherUserId !== null) {
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(userFixture(otherUserId, false)) });
        return;
      }
      await route.continue();
      return;
    }
    attemptedBusinessWrites.push(`${request.method()} ${normalizedPath}`);
    await route.abort("blockedbyclient");
  });
  page.on("response", (response) => {
    if (/^\/api\/auth\/login\/?$/.test(new URL(response.url()).pathname) && response.request().method() === "POST" && !(response.status() >= 300 && response.status() < 400)) observedLoginStatuses.push(response.status());
  });
  await page.goto("/login/", { waitUntil: "domcontentloaded" });
  await authenticateFromLogin(page);
  expect(observedLoginStatuses).toContain(200);
  await expect(page.locator("#gerit-e2e-pointer")).toHaveClass(/visible/);

  ownUserId = await page.evaluate(() => {
    try {
      const raw = localStorage.getItem("gerit.auth.session.v1");
      const session = raw ? JSON.parse(raw) as { userId?: unknown } : null;
      return typeof session?.userId === "number" && Number.isInteger(session.userId) && session.userId > 0 ? session.userId : null;
    } catch { return null; }
  });
  expect(ownUserId).not.toBeNull();

  otherUserId = await page.evaluate(async (currentUserId) => {
    const raw = localStorage.getItem("gerit.auth.session.v1");
    const session = raw ? JSON.parse(raw) as { accessToken?: unknown } : null;
    if (typeof session?.accessToken !== "string") return null;
    const response = await fetch("/api/gerit/v1/users/paged?PageNumber=1&PageSize=20&SortBy=Id&SortDirection=asc", { headers: { Authorization: `Bearer ${session.accessToken}` } });
    if (!response.ok) return null;
    const body = await response.json() as { items?: Array<{ id?: unknown }> };
    const otherUser = body.items?.find((item) => typeof item.id === "number" && item.id !== currentUserId);
    return typeof otherUser?.id === "number" ? otherUser.id : null;
  }, ownUserId);
  expect(typeof otherUserId).toBe("number");

  const sidebar = page.getByTestId("desktop-sidebar");
  const administration = sidebar.getByRole("button", { name: /administration|administração|administración/i });
  if (await administration.getAttribute("aria-expanded") === "false") await administration.click();
  const usersLink = sidebar.getByRole("link", { name: usersLabel });
  await expect(usersLink).toBeVisible();
  await usersLink.click();
  await expect(page).toHaveURL(/\/users\/$/);
  await expect(page.getByTestId("users-page-root")).toBeVisible();

  await page.getByRole("button", { name: addLabel }).click();
  await expect(page).toHaveURL(/\/users\/new\/$/);
  await expect(page.getByTestId("users-create-page-root")).toBeVisible();
  await expect(page.getByRole("switch", { name: /status|estado/i })).toBeChecked();
  await captureMatrix(page, testInfo, "create");
  await page.getByRole("button", { name: backLabel }).click();
  await expect(page).toHaveURL(/\/users\/$/);
  await expect(page.getByTestId("users-page-root")).toBeVisible();

  await page.goto(`/users/${ownUserId}/`);
  await expect(page.getByTestId("user-details-page-root")).toBeVisible();
  await expect(page.getByTestId("user-form-header").getByText(/active|ativo|ativa/i)).toBeVisible();
  await expect(page.getByTestId("user-change-password")).toBeEnabled();
  const ownStatus = page.getByRole("switch", { name: /status|estado/i });
  await expect(ownStatus).toBeChecked();
  await captureMatrix(page, testInfo, "own-user");
  await page.setViewportSize({ width: 800, height: 1000 });
  await expect.poll(() => page.locator("body").evaluate((body) => body.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await expect(page.getByTestId("user-form-header").getByRole("heading", { level: 1 })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  const languageSelect = page.getByTestId("workspace-language-select");
  const originalLocale = await page.locator("html").getAttribute("lang") ?? "pt-PT";
  for (const language of [{ code: "PT", locale: "pt-PT" }, { code: "BR", locale: "pt-BR" }, { code: "ES", locale: "es-ES" }, { code: "EN", locale: "en-US" }]) {
    await languageSelect.click();
    await page.getByRole("option", { name: language.code, exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", language.locale);
    await expect(page.getByTestId("user-form-header").getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("user-form-header").locator("p")).toBeVisible();
    await expect(page.getByTestId("user-form-header").getByRole("button", { name: backLabel })).toHaveCount(0);
    await expect.poll(() => page.locator("body").evaluate((body) => body.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
  const originalLanguageCode = ({ "pt-PT": "PT", "pt-BR": "BR", "es-ES": "ES", "en-US": "EN" } as Record<string, string>)[originalLocale] ?? "PT";
  await languageSelect.click();
  await page.getByRole("option", { name: originalLanguageCode, exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", originalLocale);
  expect(attemptedBusinessWrites).toEqual([]);
  await page.getByRole("button", { name: backLabel }).click();
  await expect(page).toHaveURL(/\/users\/$/);

  await page.goto(`/users/${otherUserId}/`);
  await expect(page.getByTestId("user-details-page-root")).toBeVisible();
  await expect(page.getByTestId("user-form-header").getByText(/inactive|inativo|inativa/i)).toBeVisible();
  await expect(page.getByTestId("user-change-password")).toBeDisabled();
  await expect(page.getByRole("switch", { name: /status|estado/i })).not.toBeChecked();
  await captureMatrix(page, testInfo, "other-user");
  await page.getByRole("button", { name: backLabel }).click();
  await expect(page).toHaveURL(/\/users\/$/);

  expect(interceptedPreferenceWrites.every((method) => method === "POST" || method === "PUT")).toBe(true);
  expect(attemptedBusinessWrites).toEqual([]);
  const summary = { status: "PASS", capability: "users", loginStatus: 200, captures: 12, scenarios: ["create", "own-user", "other-user"], themes: ["light", "dark"], viewports: ["1440x900", "390x844"], tablet: "800x1000-no-overflow", interceptedPreferenceWrites: interceptedPreferenceWrites.length, businessWrites: attemptedBusinessWrites.length };
  await testInfo.attach("users-header-matrix-summary", { body: Buffer.from(JSON.stringify(summary)), contentType: "application/json" });
  const homologationStatusPath = process.env.E2E_READ_ONLY_HOMOLOGATION_STATUS;
  if (homologationStatusPath) {
    await mkdir(dirname(homologationStatusPath), { recursive: true });
    await writeFile(homologationStatusPath, JSON.stringify({ status: "PASS", capability: "users", screenshots: 12 }), "utf8");
  }
});
