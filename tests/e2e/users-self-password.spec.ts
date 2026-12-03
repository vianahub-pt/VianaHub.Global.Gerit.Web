import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test.use({ trace: "off", screenshot: "off", video: "off" });

const changePasswordLabel = /change password|alterar palavra-passe|alterar senha|cambiar contraseña/i;
const saveLabel = /^(save|guardar|salvar)$/i;
const backLabel = /^(back|voltar|volver)$/i;

function userFixture(id: number, isActive: boolean) {
  return {
    id, name: "E2E Sanitized User Fixture", email: "fixture@example.invalid", phoneNumber: null,
    lastAccessAt: "2026-01-02T03:04:00Z", isActive, urlImage: null, isDeleted: false,
    createdBy: 1, createdAt: "2026-01-01T00:00:00Z", modifiedBy: null, modifiedAt: null,
  };
}

test("Users form status persists only on PUT; password is self-service only", async ({ page }) => {
  await page.goto("/users/");
  await expect(page.getByTestId("users-page-root")).toBeVisible();
  const ownUserId = await page.evaluate(() => {
    try {
      const raw = localStorage.getItem("gerit.auth.session.v1");
      const session = raw ? JSON.parse(raw) as { userId?: unknown } : null;
      return typeof session?.userId === "number" && Number.isInteger(session.userId) && session.userId > 0 ? session.userId : null;
    } catch { return null; }
  });
  expect(ownUserId, "The authenticated session must identify its own user").not.toBeNull();

  let otherUserId: number | null = null;
  let ownPersistedIsActive = true;
  const putBodies: Array<Record<string, unknown>> = [];
  const passwordPatchPaths: string[] = [];
  const statusPatchPaths: string[] = [];
  await page.route("**/api/gerit/v1/users/**", async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname.replace(/\/+$/, "");
    if (request.method() === "GET" && pathname === `/api/gerit/v1/users/${ownUserId}`) {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(userFixture(ownUserId!, ownPersistedIsActive)) });
      return;
    }
    if (request.method() === "GET" && otherUserId !== null && pathname === `/api/gerit/v1/users/${otherUserId}`) {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(userFixture(otherUserId, true)) });
      return;
    }
    if (request.method() === "PUT" && pathname === `/api/gerit/v1/users/${ownUserId}`) {
      const body = request.postDataJSON() as Record<string, unknown>;
      putBodies.push(body);
      if (typeof body.isActive === "boolean") ownPersistedIsActive = body.isActive;
      await route.fulfill({ status: 200, contentType: "application/json", body: "true" });
      return;
    }
    if (request.method() === "PATCH" && pathname === `/api/gerit/v1/users/${ownUserId}/password`) {
      passwordPatchPaths.push(pathname);
      const body = request.postDataJSON() as Record<string, unknown>;
      expect(Object.keys(body).sort()).toEqual(["currentPassword", "newPassword"]);
      await route.fulfill({ status: 200, contentType: "application/json", body: "true" });
      return;
    }
    if (request.method() === "PATCH" && /\/(activate|deactivate)$/.test(pathname)) statusPatchPaths.push(pathname);
    await route.continue();
  });

  await page.goto(`/users/${ownUserId}/`);
  await expect(page.getByTestId("user-details-page-root")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1100 });
  const responsiveIds = ["user-name-field", "user-status-field", "user-image-field", "user-email-field", "user-phone-field", "user-password-field", "user-last-access-field"];
  const desktopBoxes = await Promise.all(responsiveIds.map((id) => page.getByTestId(id).boundingBox()));
  expect(desktopBoxes.every(Boolean)).toBe(true);
  expect(Math.abs(desktopBoxes[0]!.y - desktopBoxes[1]!.y)).toBeLessThan(3);
  expect(Math.abs(desktopBoxes[0]!.y - desktopBoxes[2]!.y)).toBeLessThan(3);
  expect(desktopBoxes[2]!.x).toBeGreaterThan(desktopBoxes[0]!.x);
  expect(Math.abs(desktopBoxes[5]!.y - desktopBoxes[6]!.y)).toBeLessThan(3);
  await page.setViewportSize({ width: 800, height: 1000 });
  await expect.poll(() => page.locator("body").evaluate((body) => body.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.locator("body").evaluate((body) => body.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  const mobileBoxes = await Promise.all(responsiveIds.map((id) => page.getByTestId(id).boundingBox()));
  expect(mobileBoxes.every(Boolean)).toBe(true);
  for (let index = 1; index < mobileBoxes.length; index += 1) expect(mobileBoxes[index]!.y).toBeGreaterThan(mobileBoxes[index - 1]!.y);
  await page.setViewportSize({ width: 1440, height: 1100 });
  const stateSwitch = page.getByRole("switch", { name: /status|estado/i });
  await expect(stateSwitch).toBeChecked();
  await stateSwitch.click();
  await expect(stateSwitch).not.toBeChecked();
  expect(putBodies).toHaveLength(0);
  expect(statusPatchPaths).toEqual([]);
  await page.getByTestId("user-details-page-root").getByRole("button", { name: backLabel }).first().click();
  await expect(page).toHaveURL(/\/users\/$/);
  expect(putBodies).toHaveLength(0);

  await page.goto(`/users/${ownUserId}/`);
  await expect(page.getByTestId("user-details-page-root")).toBeVisible();
  await expect(stateSwitch).toBeChecked();
  const maskedPassword = page.locator("#user-password-masked");
  await expect(maskedPassword).toBeVisible();
  await expect(maskedPassword).toBeDisabled();
  await expect(maskedPassword).toHaveAttribute("autocomplete", "off");
  await expect(maskedPassword).toHaveValue("••••••••••");
  await expect(page.locator("#user-last-access-at")).toBeDisabled();
  await expect(page.locator("#user-last-access-at")).toHaveAttribute("readonly", "");
  const changePasswordButton = page.getByRole("button", { name: changePasswordLabel });
  await expect(changePasswordButton).toBeEnabled();
  await changePasswordButton.click();
  const passwordDialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await expect(passwordDialog).toBeVisible();
  const mockCurrentPassword = `Old-${randomUUID()}-A1!`;
  const mockNewPassword = `New-${randomUUID()}-B2!`;
  await passwordDialog.locator("#user-current-password").fill(mockCurrentPassword);
  await passwordDialog.locator("#user-new-password").fill(mockNewPassword);
  await passwordDialog.locator("#user-confirm-new-password").fill(mockNewPassword);
  await passwordDialog.getByRole("button", { name: saveLabel }).click();
  await expect.poll(() => passwordPatchPaths.length).toBe(1);
  expect(passwordPatchPaths).toEqual([`/api/gerit/v1/users/${ownUserId}/password`]);
  await expect(passwordDialog).toHaveCount(0);

  const phoneInput = page.locator("#user-phone-number");
  await expect(phoneInput).toHaveAttribute("maxlength", "20");
  await phoneInput.fill("1234567890");
  await stateSwitch.click();
  await expect(stateSwitch).not.toBeChecked();
  const firstPut = page.waitForRequest((request) => request.method() === "PUT" && new URL(request.url()).pathname.replace(/\/+$/, "") === `/api/gerit/v1/users/${ownUserId}`);
  await page.getByRole("button", { name: saveLabel }).click();
  const firstPutRequest = await firstPut;
  expect((firstPutRequest.postDataJSON() as Record<string, unknown>).isActive).toBe(false);
  expect(Object.keys(putBodies[0]).filter((key) => /^(password|passwordhash)$/i.test(key))).toEqual([]);
  await expect(stateSwitch).not.toBeChecked();
  await page.reload();
  await expect(page.getByTestId("user-details-page-root")).toBeVisible();
  await expect(stateSwitch).not.toBeChecked();
  await stateSwitch.click();
  const secondPut = page.waitForRequest((request) => request.method() === "PUT" && new URL(request.url()).pathname.replace(/\/+$/, "") === `/api/gerit/v1/users/${ownUserId}`);
  await page.getByRole("button", { name: saveLabel }).click();
  const secondPutRequest = await secondPut;
  expect((secondPutRequest.postDataJSON() as Record<string, unknown>).isActive).toBe(true);
  expect(putBodies).toHaveLength(2);
  expect(statusPatchPaths).toEqual([]);
  await expect.poll(() => ownPersistedIsActive).toBe(true);

  const otherIdResult = await page.evaluate(async (currentId) => {
    const raw = localStorage.getItem("gerit.auth.session.v1");
    const session = raw ? JSON.parse(raw) as { accessToken?: unknown } : null;
    if (typeof session?.accessToken !== "string") return null;
    const response = await fetch("/api/gerit/v1/users/paged?PageNumber=1&PageSize=10&SortBy=Id&SortDirection=asc", {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    });
    if (!response.ok) return null;
    const body = await response.json() as { items?: Array<{ id?: unknown }> };
    return body.items?.find((item) => typeof item.id === "number" && item.id !== currentId)?.id ?? null;
  }, ownUserId);
  expect(typeof otherIdResult).toBe("number");
  otherUserId = otherIdResult as number;
  await page.goto(`/users/${otherUserId}/`);
  await expect(page.getByTestId("user-details-page-root")).toBeVisible();
  const otherPasswordButton = page.getByRole("button", { name: changePasswordLabel });
  await expect(otherPasswordButton).toBeVisible();
  await expect(otherPasswordButton).toBeDisabled();
  await otherPasswordButton.dispatchEvent("click");
  await expect(page.getByRole("alertdialog").or(page.getByRole("dialog"))).toHaveCount(0);
  expect(passwordPatchPaths).toHaveLength(1);
  expect(statusPatchPaths).toEqual([]);
});