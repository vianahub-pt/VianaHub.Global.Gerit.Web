import assert from "node:assert/strict";
import { test } from "node:test";
import { collectMissingCatalogGrants, normalizePermissionCatalog, normalizeRolePermissionGrants, permissionKey, unwrapCollection } from "../../domains/operations/permissions/permissions-contract.ts";

test("normalizes catalog arrays and paged envelopes without hardcoded names", () => {
  const catalog = [{ id: 8, name: "Custom Resource" }, { id: 19, name: "Custom Action", isActive: false }];
  assert.deepEqual(normalizePermissionCatalog({ items: catalog, totalPages: 1 }), catalog);
  assert.deepEqual(normalizePermissionCatalog({ data: catalog }), catalog);
  assert.equal(normalizePermissionCatalog({ items: [{ id: 0, name: "Invalid" }] }), null);
  assert.equal(normalizePermissionCatalog({ items: [catalog[0], catalog[0]] }), null);
  assert.equal(unwrapCollection({ totalItems: 0 }), null);
});

test("normalizes grant state by exact IDs and rejects wrong-role or duplicate grants", () => {
  const grant = { id: 1, roleId: 7, resourceId: 8, actionId: 19, resourceName: "Custom Resource", actionName: "Custom Action" };
  assert.deepEqual(normalizeRolePermissionGrants([grant], 7), [grant]);
  assert.equal(normalizeRolePermissionGrants([grant], 9), null);
  assert.equal(normalizeRolePermissionGrants([grant, { ...grant, id: 2 }], 7), null);
  assert.equal(normalizeRolePermissionGrants([{ ...grant, resourceId: 0 }], 7), null);
});

test("uses stable ID keys and exposes persisted grants missing from catalogs", () => {
  const grants = [
    { id: 1, roleId: 7, resourceId: 8, actionId: 19, resourceName: "R", actionName: "A" },
    { id: 2, roleId: 7, resourceId: 90, actionId: 19, resourceName: "Removed Resource", actionName: "A" },
    { id: 3, roleId: 7, resourceId: 8, actionId: 99, resourceName: "R", actionName: "Removed Action" },
  ];
  assert.equal(permissionKey(8, 19), "8:19");
  assert.deepEqual(collectMissingCatalogGrants(grants, [{ id: 8, name: "R" }], [{ id: 19, name: "A" }]), grants.slice(1));
});

test("permission page composes official controls and separates grant/revoke permissions", async () => {
  const { readFile } = await import("node:fs/promises");
  const page = await readFile(new URL("../../domains/operations/permissions/permissions-page.tsx", import.meta.url), "utf8");
  assert.match(page, /<HubGrid/);
  assert.match(page, /statusFilterTestId="permissions-role-select"/);
  assert.doesNotMatch(page, /<HubSelect/);
  assert.match(page, /statusFilterOptions=\{roles\.map/);
  assert.match(page, /items=\{selectedRoleId === null/);
  assert.match(page, /trackClassName=\{!checked \? "border border-input" : undefined\}/);
  assert.match(page, /width: "22rem"/);
  assert.match(page, /width: "9rem"/);
  assert.match(page, /Intl\.Collator/);
  assert.match(page, /overflow-auto bg-background px-4 py-4 sm:px-6/);
  assert.match(page, /<HubSwitch/);
  assert.match(page, /<HubConfirmDialog/);
  assert.match(page, /hasPermission\("RolePermissions", "Create"\)/);
  assert.match(page, /hasPermission\("RolePermissions", "Delete"\)/);
  assert.match(page, /roleId: operation\.roleId, resourceId: operation\.resource\.id, actionId: operation\.action\.id/);
  assert.doesNotMatch(page, /\?\s*"—"/);
});
