import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  classifyUserRoleAssociations,
  groupInheritedPermissions,
  normalizeInheritedPermissions,
  normalizePermissionRoles,
  normalizeUserRoleAssociations,
} from "../../domains/operations/users/user-permissions-contract.ts";

test("normalizes active and inactive roles without inventing fields", () => {
  assert.deepEqual(normalizePermissionRoles([
    { id: 2, name: "Operator", isActive: true }, { id: 3, name: "Legacy", isActive: false },
  ]), [
    { id: 2, name: "Operator", isActive: true }, { id: 3, name: "Legacy", isActive: false },
  ]);
  assert.equal(normalizePermissionRoles([{ id: 0, name: "Invalid", isActive: true }]), null);
});

test("classifies empty, single and multiple persisted user-role associations", () => {
  const valid = normalizeUserRoleAssociations([{ id: 9, userId: 10, roleId: 2, roleName: "Operator" }]);
  assert.ok(valid);
  assert.equal(classifyUserRoleAssociations([]), "none");
  assert.equal(classifyUserRoleAssociations(valid), "single");
  assert.equal(classifyUserRoleAssociations([...valid, { ...valid[0], roleId: 3 }]), "multiple");
  assert.equal(normalizeUserRoleAssociations([{ userId: 10, roleId: 2, roleName: 4 }]), null);
});

test("accepts only real inherited permission names from the API contract", () => {
  assert.deepEqual(normalizeInheritedPermissions([{
    id: 7, roleId: 2, resourceId: 4, actionId: 3, resourceName: "Users", actionName: "GetBy",
  }]), [{ id: 7, roleId: 2, resourceId: 4, actionId: 3, resourceName: "Users", actionName: "GetBy" }]);
  assert.equal(normalizeInheritedPermissions([{ id: 7, roleId: 2, resourceName: "", actionName: "GetBy" }]), null);
  assert.equal(normalizeInheritedPermissions([{ id: 7, roleId: 2, resourceName: "Users", actionName: "GetBy" }]), null);
});
test("groups API permissions by resource ID and deduplicates/sorts actions without combining resources by name", () => {
  const grants = normalizeInheritedPermissions([
    { id: 1, roleId: 2, resourceId: 4, actionId: 3, resourceName: "Users", actionName: "GetBy" },
    { id: 2, roleId: 2, resourceId: 4, actionId: 1, resourceName: "Users", actionName: "Create" },
    { id: 3, roleId: 2, resourceId: 4, actionId: 1, resourceName: "Users", actionName: "Create" },
    { id: 4, roleId: 2, resourceId: 5, actionId: 3, resourceName: "Users", actionName: "GetBy" },
  ]);
  assert.ok(grants);
  assert.deepEqual(groupInheritedPermissions(grants), [
    { resourceId: 4, resourceName: "Users", actionNames: ["Create", "GetBy"] },
    { resourceId: 5, resourceName: "Users", actionNames: ["GetBy"] },
  ]);
});
test("assignment rechecks persisted associations and blocks retries until state is refreshed", () => {
  const panel = readFileSync(new URL("../../domains/operations/users/user-permissions-panel.tsx", import.meta.url), "utf8");
  const currentRead = panel.indexOf('const currentResponse = await fetchWithAuth("/api/gerit/v1/user-roles/user/" + userId');
  const assignmentPost = panel.indexOf('const response = await fetchWithAuth("/api/gerit/v1/user-roles/"');
  assert.ok(currentRead >= 0 && assignmentPost > currentRead, "fresh association read must precede the POST");
  assert.match(panel, /assignmentRequiresRefresh \|\| associations\?\.length !== 0/);
  assert.match(panel, /setAssignmentRequiresRefresh\(true\)/);
  assert.match(panel, /setAssignmentRequiresRefresh\(false\)/);
  assert.match(panel, /disabled=\{!canRead \|\| saving \|\| assignmentRequiresRefresh/);
  assert.match(panel, /disabled=\{!canAssign \|\| self \|\| !selectedRole/);
  assert.match(panel, /requestId !== grantsRequest\.current/);
  assert.match(panel, /associations\?\.length === 0 && selectedRole/);
  assert.doesNotMatch(panel, /data-testid="user-role-persisted"/);
  assert.doesNotMatch(panel, /replacementUnavailable/);
  assert.match(panel, /currentAssociations\.length > 0/);
  assert.match(panel, /body: JSON\.stringify\(\{ userId, roleId: selectedRole\.id \}\)/);
  assert.doesNotMatch(panel, /method:\s*"DELETE"/);
});
test("uncertain assignment and refresh actions are localized in every supported locale", () => {
  for (const locale of ["pt-PT", "pt-BR", "en-US", "es-ES"]) {
    const translations = JSON.parse(readFileSync(new URL(`../../locales/${locale}/common.json`, import.meta.url), "utf8"));
    assert.equal(typeof translations["users.permissions.assignmentStateUnknown"], "string", `${locale} uncertainty message`);
    assert.equal(typeof translations["users.permissions.refreshAssociation"], "string", `${locale} refresh action`);
    assert.equal(typeof translations["users.permissions.searchResourceOrAction"], "string", `${locale} search by resource/action`);
    assert.equal(typeof translations["users.permissions.assignedRoleSelected"], "string", `${locale} assigned role and preview status`);
  }
});
