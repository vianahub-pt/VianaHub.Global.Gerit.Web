import test from "node:test";
import assert from "node:assert/strict";
import { authorizeCapabilityQaMutation, isExactQaApiTarget, isValidUsersQaMutationApproval } from "../../scripts/e2e/mutating-capabilities.mjs";
import { authorizeUsersQaMutations } from "./users-e2e-authorization.ts";

const usersRunId = "11111111-1111-4111-8111-111111111111";
const base = { CI: undefined, E2E_MUTATING_APPROVED: "true", E2E_BASE_URL: "http://127.0.0.1:3100", GERIT_API_BASE_URL: "https://gerit-api.vianahub.pt" };

test("Teams and UserPreferences require exact local QA per-run approvals", () => {
  assert.deepEqual(authorizeCapabilityQaMutation("teams", { ...base, E2E_TEAMS_QA_MUTATION_APPROVAL: "true" }), { capability: "teams", apiOrigin: "https://gerit-api.vianahub.pt" });
  assert.deepEqual(authorizeCapabilityQaMutation("user-preferences", { ...base, E2E_USER_PREFERENCES_QA_MUTATION_APPROVAL: "true" }), { capability: "user-preferences", apiOrigin: "https://gerit-api.vianahub.pt" });
  assert.throws(() => authorizeCapabilityQaMutation("teams", { ...base, E2E_TEAMS_QA_MUTATION_APPROVAL: "true", E2E_MUTATING_APPROVED: undefined }), /per-run QA mutation opt-ins/);
  assert.throws(() => authorizeCapabilityQaMutation("user-preferences", { ...base, E2E_USER_PREFERENCES_QA_MUTATION_APPROVAL: "false" }), /per-run QA mutation opt-ins/);
  assert.throws(() => authorizeCapabilityQaMutation("teams", { ...base, CI: "true", E2E_TEAMS_QA_MUTATION_APPROVAL: "true" }), /per-run QA mutation opt-ins/);
  assert.throws(() => authorizeCapabilityQaMutation("teams", { ...base, E2E_BASE_URL: "http://localhost:3000", E2E_TEAMS_QA_MUTATION_APPROVAL: "true" }), /local E2E web app/);
  assert.throws(() => authorizeCapabilityQaMutation("teams", { ...base, GERIT_API_BASE_URL: "https://gerit-api.vianahub.pt/other", E2E_TEAMS_QA_MUTATION_APPROVAL: "true" }), /exact QA API origin/);
  assert.throws(() => authorizeCapabilityQaMutation("unknown", base), /No mutating QA contract/);
});

test("Permissions grants require their own exact local QA mutation opt-in", () => {
  assert.deepEqual(authorizeCapabilityQaMutation("permissions", { ...base, E2E_PERMISSIONS_QA_MUTATION_APPROVAL: "true" }), { capability: "permissions", apiOrigin: "https://gerit-api.vianahub.pt" });
  assert.throws(() => authorizeCapabilityQaMutation("permissions", base), /per-run QA mutation opt-ins/);
  assert.throws(() => authorizeCapabilityQaMutation("permissions", { ...base, CI: "true", E2E_PERMISSIONS_QA_MUTATION_APPROVAL: "true" }), /per-run QA mutation opt-ins/);
});

test("Users requires an exact QA API URL and a valid per-run UUID", () => {
  assert.equal(isValidUsersQaMutationApproval(usersRunId), true);
  assert.equal(authorizeUsersQaMutations("https://gerit-api.vianahub.pt/", usersRunId).target, "https://gerit-api.vianahub.pt");
  assert.equal(isValidUsersQaMutationApproval(""), false);
  assert.equal(isValidUsersQaMutationApproval("not-a-uuid"), false);
  assert.equal(isValidUsersQaMutationApproval("11111111-1111-1111-1111-111111111111"), false);
  assert.equal(isExactQaApiTarget(undefined), false);
  assert.equal(isExactQaApiTarget("https://gerit-api.vianahub.pt/other"), false);
  assert.equal(isExactQaApiTarget("https://user:pass@gerit-api.vianahub.pt/"), false);
  assert.throws(() => authorizeUsersQaMutations("https://gerit-api.vianahub.pt/other", usersRunId), /exact QA origin/);
  assert.throws(() => authorizeUsersQaMutations("https://gerit-api.vianahub.pt/", undefined), /new UUID/);
});
