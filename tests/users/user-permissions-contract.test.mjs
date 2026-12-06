import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  canAssignGeritProfile,
  canManageGeritProfile,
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

test("enforces the canonical role assignment matrix and strict target hierarchy", () => {
  const matrix = {
    Admin: ["Admin", "BackOffice", "Manager", "Operator"],
    BackOffice: ["Manager", "Operator"],
    Manager: ["Operator"],
    Operator: [],
  };
  for (const [actor, targets] of Object.entries(matrix)) {
    for (const target of ["Admin", "BackOffice", "Manager", "Operator"]) {
      assert.equal(canAssignGeritProfile([actor], target), targets.includes(target), `${actor} -> ${target}`);
    }
  }
  assert.equal(canAssignGeritProfile(["Unknown"], "Operator"), false);
  assert.equal(canManageGeritProfile(["BackOffice"], "Manager"), true);
  assert.equal(canManageGeritProfile(["Manager"], "Manager"), false);
  assert.equal(canManageGeritProfile(["Manager"], "Admin"), false);
  assert.equal(canManageGeritProfile(["Admin"], "Unknown"), false);
  assert.equal(canManageGeritProfile(["Unknown"], "Operator"), false);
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
  const assignmentWrite = panel.indexOf("const response = await fetchWithAuth(", currentRead);
  assert.ok(currentRead >= 0 && assignmentWrite > currentRead, "fresh association read must precede the POST or PUT");
  assert.match(panel, /assignmentRequiresRefresh \|\|/);
  assert.match(panel, /setAssignmentRequiresRefresh\(true\)/);
  assert.match(panel, /setAssignmentRequiresRefresh\(false\)/);
  assert.match(panel, /disabled=\{!canRead \|\| saving \|\| assignmentRequiresRefresh/);
  assert.match(panel, /method: replacing \? "PUT" : "POST"/);
  assert.match(panel, /replacing \? "\/api\/gerit\/v1\/user-roles\/user\/" \+ userId \+ "\/"/);
  assert.match(panel, /JSON\.stringify\(replacing \? \{ roleId: selectedRole\.id \} : \{ userId, roleId: selectedRole\.id \}\)/);
  assert.match(panel, /400: "users\.permissions\.errors\.badRequest"/);
  assert.match(panel, /403: "users\.permissions\.errors\.forbidden"/);
  assert.match(panel, /404: "users\.permissions\.errors\.notFound"/);
  assert.match(panel, /409: "users\.permissions\.errors\.conflict"/);
  assert.match(panel, /410: "users\.permissions\.errors\.associationGone"/);
  assert.match(panel, /verified\[0\]\.id !== assigned\?\.id/);
  assert.match(panel, /disabled=\{!canSaveSelection\}/);
  assert.match(panel, /requestId !== grantsRequest\.current/);
  assert.match(panel, /associations\?\.length === 0 && canAssign && maySaveSelectedProfile/);
  assert.match(panel, /canUpdate && mayManageAssignedProfile && maySaveSelectedProfile/);
  assert.match(panel, /saveInFlight\.current/);
  assert.doesNotMatch(panel, /data-testid="user-role-persisted"/);
  assert.doesNotMatch(panel, /replacementUnavailable/);
  assert.match(panel, /currentAssociations\.length !== 0/);
  assert.match(panel, /JSON\.stringify\(replacing \? \{ roleId: selectedRole\.id \} : \{ userId, roleId: selectedRole\.id \}\)/);
  assert.match(panel, /import \{ useToast \} from "@\/shared\/feedback"/);
  assert.match(panel, /toast\(\{ title: t\("users\.toasts\.successTitle"\)/);
  assert.match(panel, /variant: "destructive"/);
  assert.doesNotMatch(panel, /data-testid="user-role-save-success"/);
  assert.doesNotMatch(panel, /successMessage/);
  assert.match(panel, /user-roles\/users\/\$\{userId\}\/roles\/\$\{association\.roleId\}.*method: "DELETE"/);
  assert.match(panel, /const verify = await fetchWithAuth\("\/api\/gerit\/v1\/user-roles\/user\/" \+ userId/);
  assert.match(panel, /remaining\.length !== 0/);
  assert.match(panel, /<HubConfirmDialog open=\{removeOpen\}/);
  assert.doesNotMatch(panel, /410[\s\S]{0,200}method: "POST"/);
});
test("uncertain assignment and refresh actions are localized in every supported locale", () => {
  for (const locale of ["pt-PT", "pt-BR", "en-US", "es-ES"]) {
    const translations = JSON.parse(readFileSync(new URL(`../../locales/${locale}/common.json`, import.meta.url), "utf8"));
    assert.equal(typeof translations["permissions.title"], "string", `${locale} RolePermissions page title`);
    assert.equal(typeof translations["permissions.cellLabel"], "string", `${locale} matrix accessible name`);
    assert.equal(typeof translations["users.permissions.removeConfirm"], "string", `${locale} UserRoles removal confirmation`);
    assert.equal(typeof translations["users.permissions.assignmentStateUnknown"], "string", `${locale} uncertainty message`);
    assert.equal(typeof translations["users.permissions.refreshAssociation"], "string", `${locale} refresh action`);
    assert.equal(typeof translations["users.permissions.searchResourceOrAction"], "string", `${locale} search by resource/action`);
    assert.equal(typeof translations["users.permissions.assignedRoleSelected"], "string", `${locale} assigned role and preview status`);
    assert.equal(typeof translations["users.permissions.replacementPending"], "string", `${locale} pending replacement`);
    assert.equal(typeof translations["users.permissions.roleAssigned"], "string", `${locale} assignment success`);
    assert.equal(typeof translations["users.toasts.successTitle"], "string", `${locale} toast success title`);
    assert.equal(typeof translations["users.toasts.errorTitle"], "string", `${locale} toast error title`);
    assert.equal(typeof translations["users.permissions.roleUpdated"], "string", `${locale} update success`);
    for (const status of ["unauthorized", "forbidden", "badRequest", "notFound", "associationGone", "conflict", "update", "network"]) {
      assert.equal(typeof translations[`users.permissions.errors.${status}`], "string", `${locale} HTTP ${status} message`);
    }
  }
});
