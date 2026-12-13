import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { combinePreflightResults, evaluateGenericPreflight, evaluatePreflight, getCodexConfigSha256, getWorkingTreeSnapshotSha256, isValidSha256, loadConfig, matchesPreservedCodexConfigSha256, portIsAvailable } from "./preflight.mjs";
import { CAPABILITIES } from "./capabilities.mjs";
import { isValidUsersQaMutationApproval, MUTATING_QA_APPROVAL_OPTIONS, MUTATING_QA_CAPABILITIES } from "./mutating-capabilities.mjs";
import { runCapabilityLifecycle } from "./runner-core.mjs";
import { acquireE2ERunLock } from "./run-lock.mjs";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDirectory, "../..");
const require = createRequire(import.meta.url);
const DESIGN_SYSTEM_VISUAL_CAPABILITIES = Object.freeze([
  "actions", "roles", "resources", "equipment-types", "equipments", "teams", "user-preferences", "users", "permissions", "design-system-completion",
]);
const PARAMETERIZATION_CAPABILITIES = Object.freeze(["address-types", "status-domains", "status-definitions", "file-types"]);
const parameterizationApprovalEnvironment = (capability) => `E2E_${capability.toUpperCase().replaceAll("-", "_")}_QA_MUTATION_APPROVAL`;

function fail(message) {
  console.error(`[E2E capability] ${message}`);
  process.exit(1);
}

function getRunPlan(capability, env = process.env, { mockedVisual = false, readOnlyVisual = false } = {}) {

  if (capability === "permissions" && !readOnlyVisual) return { spec: "tests/e2e/permissions-journey.spec.ts", project: "journey", mode: "canonical-journey" };
  if (capability === "authentication") {
    return { spec: "tests/e2e/authentication-journey.spec.ts", project: "journey", mode: "nonmutating-regression" };
  }
  if (mockedVisual && capability === "teams") {
    return { spec: "tests/e2e/teams-form-mocked-journey.spec.ts", project: "journey", mode: "mocked-visual-read-only" };
  }
  if (readOnlyVisual && capability === "clients") {
    return { spec: "tests/e2e/client-address-read-only-journey.spec.ts", project: "journey", mode: "read-only-visual" };
  }
  if (readOnlyVisual && capability === "users") {
    return { spec: "tests/e2e/users-form-header-journey.spec.ts", project: "journey", mode: "read-only-visual" };
  }
  if (readOnlyVisual && DESIGN_SYSTEM_VISUAL_CAPABILITIES.includes(capability)) {
    return { spec: "tests/e2e/design-system-read-only-visual-journey.spec.ts", project: "journey", mode: "read-only-visual" };
  }
  if (mockedVisual && capability === "clients") {
    return {
      specs: ["tests/e2e/client-contact-person-journey.spec.ts", "tests/e2e/client-address-crud-journey.spec.ts"],
      project: "journey",
      mode: "mocked-visual-read-only",
    };
  }
  if (capability === "teams" && env.CI === "true") {
    return { spec: "tests/e2e/teams-form-mocked-journey.spec.ts", project: "journey", mode: "nonmutating-regression" };
  }
  if (capability === "user-preferences" && env.CI === "true") {
    return { spec: "tests/e2e/workspace-header-theme-journey.spec.ts", project: "journey", mode: "nonmutating-regression" };
  }
  if (capability === "clients" && env.CI === "true") {
    return { specs: ["tests/e2e/hub-image-journey.spec.ts", "tests/e2e/client-contact-person-journey.spec.ts", "tests/e2e/client-address-crud-journey.spec.ts"], project: "journey", mode: "mocked-functional-and-shared-regression" };
  }
  if (capability === "users" && (env.CI === "true" || !env.E2E_USERS_QA_MUTATION_APPROVAL)) {
    return { spec: "tests/e2e/users-self-password.spec.ts", project: "chromium", mode: "nonmutating-regression" };
  }
  if (!MUTATING_QA_CAPABILITIES.includes(capability)) throw new Error("No canonical mutating QA contract exists for this capability.");
  return { spec: `tests/e2e/${capability}-journey.spec.ts`, project: "journey", mode: "canonical-journey" };
}

function getBatchPlan(capabilities, env = process.env, options = {}) {
  const plans = capabilities.map((capability) => getRunPlan(capability, env, options));
  return {
    specs: [...new Set(plans.flatMap((plan) => plan.specs ?? [plan.spec]))],
    projects: [...new Set(plans.map((plan) => plan.project))],
    nonmutatingCapabilities: capabilities.filter((capability, index) => plans[index].mode !== "canonical-journey"),
  };
}

function applyEquipmentTypesMutationApproval(environment, capability, localExecution, mutatingApproved) {
  const result = { ...environment };
  if (capability === "equipment-types" && localExecution && mutatingApproved) result.E2E_MUTATING_APPROVED = "true";
  else delete result.E2E_MUTATING_APPROVED;
  return result;
}
function applyEquipmentsMutationApproval(environment, capability, localExecution, mutatingApproved, qaApproved) {
  return applyCapabilityQaMutationApproval(environment, capability, "equipments", localExecution, mutatingApproved, qaApproved, "E2E_EQUIPMENTS_QA_MUTATION_APPROVAL");
}
function applyRolesMutationApproval(environment, capability, localExecution, mutatingApproved, rolesQaApproved, rolesCleanupRecovery) {
  const result = { ...environment };
  delete result.E2E_ROLES_QA_MUTATION_APPROVAL;
  delete result.E2E_ROLES_CLEANUP_RECOVERY;
  if (capability === "roles" && localExecution && mutatingApproved && rolesQaApproved) { result.E2E_MUTATING_APPROVED = "true"; result.E2E_ROLES_QA_MUTATION_APPROVAL = "true"; if (rolesCleanupRecovery) result.E2E_ROLES_CLEANUP_RECOVERY = "true"; }
  else if (capability === "roles") delete result.E2E_MUTATING_APPROVED;
  return result;
}
function applyActionsMutationApproval(environment, capability, localExecution, mutatingApproved, actionsQaApproved, actionsCleanupRecovery) {
  const result = { ...environment };
  delete result.E2E_ACTIONS_QA_MUTATION_APPROVAL;
  delete result.E2E_ACTIONS_CLEANUP_RECOVERY;
  if (capability !== "actions") return result;
  delete result.E2E_MUTATING_APPROVED;
  if (localExecution && mutatingApproved && actionsQaApproved) {
    result.E2E_MUTATING_APPROVED = "true";
    result.E2E_ACTIONS_QA_MUTATION_APPROVAL = "true";
    if (actionsCleanupRecovery) result.E2E_ACTIONS_CLEANUP_RECOVERY = "true";
  }
  return result;
}

function applyResourcesMutationApproval(environment, capability, localExecution, mutatingApproved, resourcesQaApproved, resourcesCleanupRecovery) {
  const result = { ...environment };
  if (capability !== "resources") return result;
  delete result.E2E_MUTATING_APPROVED;
  delete result.E2E_RESOURCES_QA_MUTATION_APPROVAL;
  delete result.E2E_RESOURCES_CLEANUP_RECOVERY;
  if (capability === "resources" && localExecution && mutatingApproved && resourcesQaApproved) {
    result.E2E_MUTATING_APPROVED = "true";
    result.E2E_RESOURCES_QA_MUTATION_APPROVAL = "true";
    if (resourcesCleanupRecovery) result.E2E_RESOURCES_CLEANUP_RECOVERY = "true";
  }
  return result;
}

function applyCapabilityQaMutationApproval(environment, capability, requiredCapability, localExecution, mutatingApproved, capabilityApproved, approvalEnvironment) {
  const result = { ...environment };
  delete result[approvalEnvironment];
  if (capability !== requiredCapability) return result;
  delete result.E2E_MUTATING_APPROVED;
  if (localExecution && mutatingApproved && capabilityApproved) {
    result.E2E_MUTATING_APPROVED = "true";
    result[approvalEnvironment] = "true";
  }
  return result;
}

function applyUsersQaMutationApproval(environment, capability, localExecution, mutatingApproved, usersQaApproved) {
  const result = { ...environment };
  if (capability !== "users") { delete result.E2E_USERS_QA_MUTATION_APPROVAL; return result; }
  delete result.E2E_MUTATING_APPROVED;
  if (localExecution && mutatingApproved && usersQaApproved && isValidUsersQaMutationApproval(result.E2E_USERS_QA_MUTATION_APPROVAL)) result.E2E_MUTATING_APPROVED = "true";
  else delete result.E2E_USERS_QA_MUTATION_APPROVAL;
  return result;
}

function getE2EEnvironment(env, { localExecution, mockedVisual, readOnlyVisual, visualCapability, actionsRuntimeConfig = {} }) {
  if (!localExecution) return env;
  const result = { ...env, E2E_VISUAL: "true", E2E_SANITIZED_ARTIFACTS: "true" };
  for (const key of ["E2E_BASE_URL", "GERIT_API_BASE_URL"]) {
    if ((!result[key] || result[key] === "") && typeof actionsRuntimeConfig[key] === "string") result[key] = actionsRuntimeConfig[key];
  }
  if (mockedVisual && env.E2E_CLIENT_ADDRESS_MODE !== undefined) {
    result.E2E_CLIENT_ADDRESS_MODE = "mocked";
    for (const key of [
      "E2E_CLIENT_ADDRESS_QA_APPROVAL_ID", "E2E_CLIENT_ADDRESS_QA_APPROVAL", "E2E_CLIENT_ADDRESS_MUTATING_APPROVED",
      "E2E_CLIENT_ADDRESS_QA_CLIENT_ID", "E2E_CLIENT_ADDRESS_QA_ALLOWED_CLIENT_ID",
      "E2E_CLIENT_ADDRESS_QA_EXPECTED_USER_ID", "E2E_CLIENT_ADDRESS_QA_EXPECTED_TENANT_ID",
    ]) delete result[key];
  }
  delete result.E2E_READ_ONLY_VISUAL;
  delete result.E2E_READ_ONLY_VISUAL_CAPABILITY;
  delete result.E2E_READ_ONLY_HOMOLOGATION_STATUS;
  if (readOnlyVisual) {
    result.E2E_READ_ONLY_VISUAL = "true";
    if (visualCapability && visualCapability !== "clients") result.E2E_READ_ONLY_VISUAL_CAPABILITY = visualCapability;
  }
  delete result.E2E_ALLOW_EXISTING_STORAGE_STATE;
  return result;
}

function parseInvocation(args) {
  let scopeValue = null;
  let scopeApproved = false;
  let mutatingApproved = false;
  let mockedVisual = false;
  let readOnlyVisual = false;
  let actionsQaApproved = false;
  let actionsCleanupRecovery = false;
  let rolesQaApproved = false;
  let rolesCleanupRecovery = false;
  let resourcesQaApproved = false;
  let teamsQaApproved = false;
  let userPreferencesQaApproved = false;
  let usersQaApproved = false;
  let permissionsQaApproved = false;
  let equipmentsQaApproved = false;
  let equipmentsCleanupRecovery = false;
  let parameterizationQaApproved = false;
  let parameterizationCleanupRecovery = false;
  let preservedCodexConfigSha256 = null;
  let preservedWorkingTreeSha256 = null;
  let resourcesCleanupRecovery = false;
  const capabilities = [];
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--scope") {
      scopeValue = args[index + 1] ?? null;
      index += 1;
    } else if (argument === "--scope-approved") {
      scopeApproved = true;
    } else if (argument === "--mutating-approved") {
      mutatingApproved = true;
    } else if (argument === "--mocked-visual") {
      if (mockedVisual) throw new Error("The mocked visual mode may be selected only once.");
      mockedVisual = true;
    } else if (argument === "--read-only-visual") {
      if (readOnlyVisual) throw new Error("The read-only visual mode may be selected only once.");
      readOnlyVisual = true;
    } else if (argument === MUTATING_QA_APPROVAL_OPTIONS.actions) {
      if (actionsQaApproved) throw new Error("Actions QA approval may be selected only once.");
      actionsQaApproved = true;
    } else if (argument === "--actions-cleanup-recovery") {
      if (actionsCleanupRecovery) throw new Error("Actions cleanup recovery may be selected only once.");
      actionsCleanupRecovery = true;
    } else if (argument === "--roles-cleanup-recovery") {
      if (rolesCleanupRecovery) throw new Error("Roles cleanup recovery may be selected only once.");
      rolesCleanupRecovery = true;
    } else if (argument === MUTATING_QA_APPROVAL_OPTIONS.teams) {
      if (teamsQaApproved) throw new Error("Teams QA approval may be selected only once.");
      teamsQaApproved = true;
    } else if (argument === MUTATING_QA_APPROVAL_OPTIONS["user-preferences"]) {
      if (userPreferencesQaApproved) throw new Error("UserPreferences QA approval may be selected only once.");
      userPreferencesQaApproved = true;
    } else if (argument === MUTATING_QA_APPROVAL_OPTIONS.permissions) {
      if (permissionsQaApproved) throw new Error("Permissions QA approval may be selected only once.");
      permissionsQaApproved = true;
    } else if (argument === MUTATING_QA_APPROVAL_OPTIONS.equipments) {
      if (equipmentsQaApproved) throw new Error("Equipments QA approval may be selected only once.");
      equipmentsQaApproved = true;
    } else if (PARAMETERIZATION_CAPABILITIES.some((item) => argument === MUTATING_QA_APPROVAL_OPTIONS[item])) {
      if (parameterizationQaApproved) throw new Error("Parameterization QA approval may be selected only once.");
      parameterizationQaApproved = true;
    } else if (argument === "--parameterization-cleanup-recovery") {
      if (parameterizationCleanupRecovery) throw new Error("Parameterization cleanup recovery may be selected only once.");
      parameterizationCleanupRecovery = true;
    } else if (argument === "--equipments-cleanup-recovery") {
      if (equipmentsCleanupRecovery) throw new Error("Equipments cleanup recovery may be selected only once.");
      equipmentsCleanupRecovery = true;
    } else if (argument === "--preserve-codex-config-sha256") {
      if (preservedCodexConfigSha256 !== null) throw new Error("The operator Codex config snapshot may be selected only once.");
      preservedCodexConfigSha256 = args[index + 1] ?? "";
      index += 1;
    } else if (argument === "--preserve-working-tree-sha256") {
      if (preservedWorkingTreeSha256 !== null) throw new Error("The working tree snapshot may be selected only once.");
      preservedWorkingTreeSha256 = args[index + 1] ?? "";
      index += 1;
    } else if (argument === MUTATING_QA_APPROVAL_OPTIONS.users) {
      if (usersQaApproved) throw new Error("Users QA approval may be selected only once.");
      usersQaApproved = true;
    } else if (argument === MUTATING_QA_APPROVAL_OPTIONS.resources) {
      if (resourcesQaApproved) throw new Error("Resources QA approval may be selected only once.");
      resourcesQaApproved = true;
    } else if (argument === "--resources-cleanup-recovery") {
      if (resourcesCleanupRecovery) throw new Error("Resources cleanup recovery may be selected only once.");
      resourcesCleanupRecovery = true;
    } else if (argument === MUTATING_QA_APPROVAL_OPTIONS.roles) {
      if (rolesQaApproved) throw new Error("Roles QA approval may be selected only once.");
      rolesQaApproved = true;
    } else if (argument.startsWith("--")) {
      throw new Error("Unknown runner option " + argument + ".");
    } else {
      capabilities.push(argument);
    }
  }
  if (!scopeValue) throw new Error("An explicit E2E scope is required.");
  const scope = scopeValue.split(",").map((item) => item.trim()).filter(Boolean);
  if (scope.length === 0 || scope.some((item) => !CAPABILITIES.includes(item))) {
    throw new Error("The E2E scope contains an unknown or missing capability.");
  }
  if (new Set(scope).size !== scope.length) throw new Error("The E2E scope contains duplicate capabilities.");
  if (scope.length > 1 && !scopeApproved) throw new Error("Multiple E2E capabilities require explicit scope approval.");
  if (capabilities.length !== scope.length || scope.some((item) => !capabilities.includes(item))) {
    throw new Error("Selected E2E capabilities must exactly match the declared scope.");
  }
  if (new Set(capabilities).size !== capabilities.length || capabilities.some((item) => !CAPABILITIES.includes(item))) {
    throw new Error("Provide unique, supported capability slugs.");
  }
  if (mockedVisual && (capabilities.length !== 1 || !["clients", "teams"].includes(capabilities[0]) || mutatingApproved || readOnlyVisual)) {
    throw new Error("Mocked visual mode is read-only and limited to one explicitly supported capability.");
  }
  if (teamsQaApproved && (capabilities.length !== 1 || capabilities[0] !== "teams" || !mutatingApproved || mockedVisual || readOnlyVisual)) throw new Error("Teams QA approval requires one Teams scope, --mutating-approved, and canonical mutating mode.");
  if (userPreferencesQaApproved && (capabilities.length !== 1 || capabilities[0] !== "user-preferences" || !mutatingApproved || mockedVisual || readOnlyVisual)) throw new Error("UserPreferences QA approval requires one UserPreferences scope, --mutating-approved, and canonical mutating mode.");
  if (usersQaApproved && (capabilities.length !== 1 || capabilities[0] !== "users" || !mutatingApproved || mockedVisual || readOnlyVisual)) throw new Error("Users QA approval requires one Users scope, --mutating-approved, and canonical mutating mode.");
  if (permissionsQaApproved && (capabilities.length !== 1 || capabilities[0] !== "permissions" || !mutatingApproved || mockedVisual || readOnlyVisual)) throw new Error("Permissions QA approval requires one Permissions scope, --mutating-approved, and canonical mutating mode.");
  if (actionsQaApproved && (capabilities.length !== 1 || capabilities[0] !== "actions" || !mutatingApproved || mockedVisual || readOnlyVisual)) throw new Error("Actions QA approval requires one Actions scope, --mutating-approved, and canonical mutating mode.");
  if (actionsCleanupRecovery && (capabilities.length !== 1 || capabilities[0] !== "actions" || !mutatingApproved || !actionsQaApproved || mockedVisual || readOnlyVisual)) throw new Error("Actions cleanup recovery requires Actions scope and both explicit mutation approvals.");
  if (capabilities.includes("actions") && !readOnlyVisual && (capabilities.length !== 1 || !mutatingApproved || !actionsQaApproved || mockedVisual)) throw new Error("Actions real QA journey requires one Actions scope and both explicit per-run mutation approvals.");
  if (rolesCleanupRecovery && (capabilities.length !== 1 || capabilities[0] !== "roles" || !mutatingApproved || !rolesQaApproved || mockedVisual || readOnlyVisual)) throw new Error("Roles cleanup recovery requires Roles scope and both explicit mutation approvals.");
  if (rolesQaApproved && (capabilities.length !== 1 || capabilities[0] !== "roles" || !mutatingApproved || mockedVisual || readOnlyVisual)) {
    throw new Error("Roles QA approval requires one Roles scope, --mutating-approved, and canonical mutating mode.");
  }
  if (resourcesQaApproved && (capabilities.length !== 1 || capabilities[0] !== "resources" || !mutatingApproved || mockedVisual || readOnlyVisual)) throw new Error("Resources QA approval requires one Resources scope, --mutating-approved, and canonical mutating mode.");
  if (resourcesCleanupRecovery && (capabilities.length !== 1 || capabilities[0] !== "resources" || !mutatingApproved || !resourcesQaApproved || mockedVisual || readOnlyVisual)) throw new Error("Resources cleanup recovery requires Resources scope and both explicit mutation approvals.");
  if (equipmentsQaApproved && (capabilities.length !== 1 || capabilities[0] !== "equipments" || !mutatingApproved || mockedVisual || readOnlyVisual)) throw new Error("Equipments QA approval requires one Equipments scope, --mutating-approved, and canonical mutating mode.");
  if (parameterizationQaApproved && (capabilities.length !== 1 || !PARAMETERIZATION_CAPABILITIES.includes(capabilities[0]) || !mutatingApproved || mockedVisual || readOnlyVisual)) throw new Error("Parameterization QA approval requires one capability scope and --mutating-approved.");
  if (parameterizationCleanupRecovery && (!parameterizationQaApproved || !mutatingApproved || capabilities.length !== 1 || !PARAMETERIZATION_CAPABILITIES.includes(capabilities[0]))) throw new Error("Parameterization cleanup recovery requires one scope and both mutation approvals.");
  if (capabilities.some((item) => PARAMETERIZATION_CAPABILITIES.includes(item)) && !parameterizationQaApproved && !readOnlyVisual) throw new Error("Parameterization canonical journeys require a dedicated per-run QA approval.");
  if (equipmentsCleanupRecovery && (capabilities.length !== 1 || capabilities[0] !== "equipments" || !mutatingApproved || !equipmentsQaApproved || mockedVisual || readOnlyVisual)) throw new Error("Equipments cleanup recovery requires Equipments scope and both explicit mutation approvals.");
  if (preservedCodexConfigSha256 !== null && (!isValidSha256(preservedCodexConfigSha256) || capabilities.length !== 1 || !mutatingApproved || !(capabilities[0] === "equipments" && equipmentsQaApproved || PARAMETERIZATION_CAPABILITIES.includes(capabilities[0]) && parameterizationQaApproved) || mockedVisual || readOnlyVisual)) {
    throw new Error("Preserving the operator Codex config requires a valid SHA-256 and one explicitly approved mutating run.");
  }
  const readOnlyVisualCapabilities = ["clients", ...DESIGN_SYSTEM_VISUAL_CAPABILITIES];
  if (readOnlyVisual && (capabilities.length !== 1 || !readOnlyVisualCapabilities.includes(capabilities[0]) || mutatingApproved || mockedVisual)) {
    throw new Error("Read-only visual mode is limited to one explicitly supported capability and cannot include mutation approval.");
  }
  if (preservedWorkingTreeSha256 !== null && (!isValidSha256(preservedWorkingTreeSha256) || capabilities.length !== 1 || !mutatingApproved || !PARAMETERIZATION_CAPABILITIES.includes(capabilities[0]) || !parameterizationQaApproved || mockedVisual || readOnlyVisual)) throw new Error("Preserving a dirty working tree requires one explicitly approved parameterization run.");
  return { capabilities, scope, scopeApproved, mutatingApproved, mockedVisual, readOnlyVisual, actionsQaApproved, actionsCleanupRecovery, rolesQaApproved, rolesCleanupRecovery, resourcesQaApproved, resourcesCleanupRecovery, teamsQaApproved, userPreferencesQaApproved, usersQaApproved, permissionsQaApproved, equipmentsQaApproved, equipmentsCleanupRecovery, parameterizationQaApproved, parameterizationCleanupRecovery, preservedCodexConfigSha256, preservedWorkingTreeSha256 };
}

function selfTest() {
  assert.equal(applyEquipmentTypesMutationApproval({}, "equipment-types", true, true).E2E_MUTATING_APPROVED, "true");
  assert.equal(applyEquipmentTypesMutationApproval({ E2E_MUTATING_APPROVED: "true" }, "equipment-types", false, true).E2E_MUTATING_APPROVED, undefined);
  const actionsApprovedEnvironment = applyActionsMutationApproval({}, "actions", true, true, true, false);
  assert.equal(actionsApprovedEnvironment.E2E_MUTATING_APPROVED, "true");
  assert.equal(actionsApprovedEnvironment.E2E_ACTIONS_QA_MUTATION_APPROVAL, "true");
  const actionsCiEnvironment = applyActionsMutationApproval({ E2E_MUTATING_APPROVED: "true", E2E_ACTIONS_QA_MUTATION_APPROVAL: "true" }, "actions", false, true, true, false);
  assert.equal(actionsCiEnvironment.E2E_MUTATING_APPROVED, undefined);
  assert.equal(actionsCiEnvironment.E2E_ACTIONS_QA_MUTATION_APPROVAL, undefined);
  assert.equal(applyActionsMutationApproval({ E2E_ACTIONS_QA_MUTATION_APPROVAL: "true" }, "roles", true, true, true, false).E2E_ACTIONS_QA_MUTATION_APPROVAL, undefined);
  assert.equal(applyRolesMutationApproval({}, "roles", true, true, true, false).E2E_MUTATING_APPROVED, "true");
  assert.equal(applyRolesMutationApproval({}, "roles", true, true, true, false).E2E_ROLES_QA_MUTATION_APPROVAL, "true");
  assert.equal(applyRolesMutationApproval({ E2E_MUTATING_APPROVED: "true", E2E_ROLES_QA_MUTATION_APPROVAL: "true" }, "roles", true, true, false, false).E2E_MUTATING_APPROVED, undefined);
  assert.equal(applyRolesMutationApproval({ E2E_ROLES_QA_MUTATION_APPROVAL: "true" }, "roles", true, true, false, false).E2E_ROLES_QA_MUTATION_APPROVAL, undefined);
  assert.equal(applyRolesMutationApproval({ E2E_MUTATING_APPROVED: "true" }, "roles", false, true, true, false).E2E_MUTATING_APPROVED, undefined);
  const resourcesCiEnvironment = applyResourcesMutationApproval({ E2E_MUTATING_APPROVED: "true", E2E_RESOURCES_QA_MUTATION_APPROVAL: "true", E2E_RESOURCES_CLEANUP_RECOVERY: "true" }, "resources", false, true, true, true);
  assert.equal(resourcesCiEnvironment.E2E_MUTATING_APPROVED, undefined);
  assert.equal(resourcesCiEnvironment.E2E_RESOURCES_QA_MUTATION_APPROVAL, undefined);
  assert.equal(resourcesCiEnvironment.E2E_RESOURCES_CLEANUP_RECOVERY, undefined);
  const resourcesApprovedEnvironment = applyResourcesMutationApproval({}, "resources", true, true, true, false);
  assert.equal(resourcesApprovedEnvironment.E2E_MUTATING_APPROVED, "true");
  assert.equal(resourcesApprovedEnvironment.E2E_RESOURCES_QA_MUTATION_APPROVAL, "true");
  assert.equal(applyCapabilityQaMutationApproval({}, "teams", "teams", true, true, true, "E2E_TEAMS_QA_MUTATION_APPROVAL").E2E_TEAMS_QA_MUTATION_APPROVAL, "true");
  assert.equal(applyCapabilityQaMutationApproval({}, "user-preferences", "user-preferences", true, true, true, "E2E_USER_PREFERENCES_QA_MUTATION_APPROVAL").E2E_USER_PREFERENCES_QA_MUTATION_APPROVAL, "true");
  assert.equal(applyCapabilityQaMutationApproval({}, "permissions", "permissions", true, true, true, "E2E_PERMISSIONS_QA_MUTATION_APPROVAL").E2E_PERMISSIONS_QA_MUTATION_APPROVAL, "true");
  assert.equal(applyUsersQaMutationApproval({ E2E_USERS_QA_MUTATION_APPROVAL: "11111111-1111-4111-8111-111111111111" }, "users", true, true, true).E2E_MUTATING_APPROVED, "true");
  assert.equal(applyUsersQaMutationApproval({ E2E_USERS_QA_MUTATION_APPROVAL: "invalid" }, "users", true, true, true).E2E_USERS_QA_MUTATION_APPROVAL, undefined);
  assert.ok(MUTATING_QA_CAPABILITIES.every((capability) => CAPABILITIES.includes(capability)));
  assert.deepEqual(getRunPlan("users", { CI: "true", E2E_USERS_QA_MUTATION_APPROVAL: "configured" }), {
    spec: "tests/e2e/users-self-password.spec.ts", project: "chromium", mode: "nonmutating-regression",
  });
  assert.equal(getRunPlan("users", {}).mode, "nonmutating-regression");
  assert.deepEqual(getRunPlan("users", { E2E_USERS_QA_MUTATION_APPROVAL: "uuid" }), {
    spec: "tests/e2e/users-journey.spec.ts", project: "journey", mode: "canonical-journey",
  });
  assert.deepEqual(getRunPlan("user-preferences", { CI: "true" }), {
    spec: "tests/e2e/workspace-header-theme-journey.spec.ts", project: "journey", mode: "nonmutating-regression",
  });
  assert.equal(getRunPlan("user-preferences", {}).spec, "tests/e2e/user-preferences-journey.spec.ts");
  assert.deepEqual(getRunPlan("teams", { CI: "true" }), {
    spec: "tests/e2e/teams-form-mocked-journey.spec.ts", project: "journey", mode: "nonmutating-regression",
  });
  assert.deepEqual(getRunPlan("teams", {}, { mockedVisual: true }), {
    spec: "tests/e2e/teams-form-mocked-journey.spec.ts", project: "journey", mode: "mocked-visual-read-only",
  });
  assert.deepEqual(getRunPlan("equipment-types", { CI: "true" }), {
    spec: "tests/e2e/equipment-types-journey.spec.ts", project: "journey", mode: "canonical-journey",
  });
  assert.deepEqual(getRunPlan("clients", { CI: "true" }), {
    specs: ["tests/e2e/hub-image-journey.spec.ts", "tests/e2e/client-contact-person-journey.spec.ts", "tests/e2e/client-address-crud-journey.spec.ts"], project: "journey", mode: "mocked-functional-and-shared-regression",
  });
  assert.deepEqual(getBatchPlan(["clients"], { CI: "true" }), {
    specs: ["tests/e2e/hub-image-journey.spec.ts", "tests/e2e/client-contact-person-journey.spec.ts", "tests/e2e/client-address-crud-journey.spec.ts"],
    projects: ["journey"], nonmutatingCapabilities: ["clients"],
  });
  assert.deepEqual(getBatchPlan(["equipment-types"], { CI: "true" }), {
    specs: ["tests/e2e/equipment-types-journey.spec.ts"], projects: ["journey"], nonmutatingCapabilities: [],
  });
  assert.deepEqual(getRunPlan("clients", {}, { mockedVisual: true }), {
    specs: ["tests/e2e/client-contact-person-journey.spec.ts", "tests/e2e/client-address-crud-journey.spec.ts"],
    project: "journey", mode: "mocked-visual-read-only",
  });
  assert.deepEqual(getRunPlan("actions", {}), { spec: "tests/e2e/actions-journey.spec.ts", project: "journey", mode: "canonical-journey" });
  assert.deepEqual(getBatchPlan(["actions"], {}), { specs: ["tests/e2e/actions-journey.spec.ts"], projects: ["journey"], nonmutatingCapabilities: [] });
  assert.deepEqual(getRunPlan("clients", { CI: "true" }), {
    specs: ["tests/e2e/hub-image-journey.spec.ts", "tests/e2e/client-contact-person-journey.spec.ts", "tests/e2e/client-address-crud-journey.spec.ts"], project: "journey", mode: "mocked-functional-and-shared-regression",
  });
  assert.deepEqual(getBatchPlan(["clients"], {}, { mockedVisual: true }), {
    specs: ["tests/e2e/client-contact-person-journey.spec.ts", "tests/e2e/client-address-crud-journey.spec.ts"],
    projects: ["journey"],
    nonmutatingCapabilities: ["clients"],
  });
  const explicitlyMockedEnvironment = getE2EEnvironment({ E2E_CLIENT_ADDRESS_MODE: "qa", E2E_CLIENT_ADDRESS_MUTATING_APPROVED: "true" }, {
    localExecution: true, mockedVisual: true, readOnlyVisual: false,
  });
  assert.equal(explicitlyMockedEnvironment.E2E_CLIENT_ADDRESS_MODE, "mocked");
  assert.equal(explicitlyMockedEnvironment.E2E_VISUAL, "true");
  assert.equal(explicitlyMockedEnvironment.E2E_CLIENT_ADDRESS_MUTATING_APPROVED, undefined);
  const designSystemVisualEnvironment = getE2EEnvironment({}, {
    localExecution: true, mockedVisual: false, readOnlyVisual: true, visualCapability: "roles",
  });
  assert.equal(designSystemVisualEnvironment.E2E_READ_ONLY_VISUAL, "true");
  assert.equal(designSystemVisualEnvironment.E2E_READ_ONLY_VISUAL_CAPABILITY, "roles");
  const noVisualEnvironment = getE2EEnvironment({ E2E_READ_ONLY_VISUAL: "true", E2E_READ_ONLY_VISUAL_CAPABILITY: "roles" }, {
    localExecution: true, mockedVisual: false, readOnlyVisual: false,
  });
  assert.equal(noVisualEnvironment.E2E_READ_ONLY_VISUAL, undefined);
  assert.equal(noVisualEnvironment.E2E_READ_ONLY_VISUAL_CAPABILITY, undefined);
  const actionsConfiguredEnvironment = getE2EEnvironment({}, {
    localExecution: true, mockedVisual: false, readOnlyVisual: false,
    actionsRuntimeConfig: { E2E_BASE_URL: "http://127.0.0.1:3100", GERIT_API_BASE_URL: "https://gerit-api.vianahub.pt" },
  });
  assert.equal(actionsConfiguredEnvironment.E2E_BASE_URL, "http://127.0.0.1:3100");
  assert.equal(actionsConfiguredEnvironment.GERIT_API_BASE_URL, "https://gerit-api.vianahub.pt");
  const ciActionsEnvironment = getE2EEnvironment({}, {
    localExecution: false, mockedVisual: false, readOnlyVisual: false,
    actionsRuntimeConfig: { E2E_BASE_URL: "http://127.0.0.1:3100", GERIT_API_BASE_URL: "https://gerit-api.vianahub.pt" },
  });
  assert.deepEqual(ciActionsEnvironment, {});
  assert.deepEqual(parseInvocation(["--scope", "users", "users"]), {
    capabilities: ["users"], scope: ["users"], scopeApproved: false, mutatingApproved: false, mockedVisual: false, readOnlyVisual: false, actionsQaApproved: false, actionsCleanupRecovery: false, rolesQaApproved: false, rolesCleanupRecovery: false, resourcesQaApproved: false, resourcesCleanupRecovery: false, teamsQaApproved: false, userPreferencesQaApproved: false, usersQaApproved: false, permissionsQaApproved: false, equipmentsQaApproved: false, equipmentsCleanupRecovery: false, parameterizationQaApproved: false, parameterizationCleanupRecovery: false, preservedCodexConfigSha256: null, preservedWorkingTreeSha256: null,
  });
  assert.throws(() => parseInvocation(["--scope", "users", "users", "teams"]), /exactly match/);
  assert.throws(() => parseInvocation(["--scope", "users,teams", "users", "teams"]), /explicit scope approval/);
  assert.deepEqual(parseInvocation(["--scope", "users,teams", "--scope-approved", "users", "teams"]).scope, ["users", "teams"]);
  assert.equal(parseInvocation(["--scope", "equipment-types", "--mutating-approved", "equipment-types"]).mutatingApproved, true);
  assert.equal(parseInvocation(["--scope", "clients", "--mocked-visual", "clients"]).mockedVisual, true);
  assert.equal(parseInvocation(["--scope", "teams", "--mocked-visual", "teams"]).mockedVisual, true);
  assert.throws(() => parseInvocation(["--scope", "teams", "--mocked-visual", "teams", "--mutating-approved"]), /read-only/);
  assert.deepEqual(getRunPlan("authentication", {}), {
    spec: "tests/e2e/authentication-journey.spec.ts", project: "journey", mode: "nonmutating-regression",
  });
  assert.deepEqual(getBatchPlan(["authentication"], {}), {
    specs: ["tests/e2e/authentication-journey.spec.ts"], projects: ["journey"], nonmutatingCapabilities: ["authentication"],
  });
  assert.equal(parseInvocation(["--scope", "authentication", "authentication"]).capabilities[0], "authentication");
  assert.deepEqual(getRunPlan("clients", {}, { readOnlyVisual: true }), {
    spec: "tests/e2e/client-address-read-only-journey.spec.ts", project: "journey", mode: "read-only-visual",
  });
  assert.deepEqual(getBatchPlan(["clients"], {}, { readOnlyVisual: true }), {
    specs: ["tests/e2e/client-address-read-only-journey.spec.ts"], projects: ["journey"], nonmutatingCapabilities: ["clients"],
  });
  assert.deepEqual(parseInvocation(["--scope", "clients", "--read-only-visual", "clients"]), {
    capabilities: ["clients"], scope: ["clients"], scopeApproved: false, mutatingApproved: false, mockedVisual: false, readOnlyVisual: true, actionsQaApproved: false, actionsCleanupRecovery: false, rolesQaApproved: false, rolesCleanupRecovery: false, resourcesQaApproved: false, resourcesCleanupRecovery: false, teamsQaApproved: false, userPreferencesQaApproved: false, usersQaApproved: false, permissionsQaApproved: false, equipmentsQaApproved: false, equipmentsCleanupRecovery: false, parameterizationQaApproved: false, parameterizationCleanupRecovery: false, preservedCodexConfigSha256: null, preservedWorkingTreeSha256: null,
  });
  for (const capability of DESIGN_SYSTEM_VISUAL_CAPABILITIES) {
    if (capability === "users") continue;
    assert.deepEqual(getRunPlan(capability, {}, { readOnlyVisual: true }), {
      spec: "tests/e2e/design-system-read-only-visual-journey.spec.ts", project: "journey", mode: "read-only-visual",
    });
    assert.equal(getBatchPlan([capability], {}, { readOnlyVisual: true }).nonmutatingCapabilities[0], capability);
    assert.equal(parseInvocation(["--scope", capability, "--read-only-visual", capability]).capabilities[0], capability);
  }
  assert.deepEqual(getRunPlan("users", {}, { readOnlyVisual: true }), {
    spec: "tests/e2e/users-form-header-journey.spec.ts", project: "journey", mode: "read-only-visual",
  });
  assert.deepEqual(getBatchPlan(["users"], {}, { readOnlyVisual: true }), {
    specs: ["tests/e2e/users-form-header-journey.spec.ts"], projects: ["journey"], nonmutatingCapabilities: ["users"],
  });
  assert.equal(parseInvocation(["--scope", "users", "--read-only-visual", "users"]).readOnlyVisual, true);
  assert.throws(() => parseInvocation(["--scope", "clients", "--read-only-visual", "clients", "--mutating-approved"]), /cannot include mutation approval/);
  assert.throws(() => parseInvocation(["--scope", "authentication", "--read-only-visual", "authentication"]), /explicitly supported capability/);
  assert.throws(() => parseInvocation(["--scope", "user-preferences", "--read-only-visual", "user-preferences", "--mutating-approved"]), /cannot include mutation approval/);
  assert.throws(() => parseInvocation(["--scope", "user-preferences,users", "--scope-approved", "--read-only-visual", "user-preferences", "users"]), /one explicitly supported capability/);
  assert.throws(() => parseInvocation(["--scope", "clients", "--mocked-visual", "clients", "--mutating-approved"]), /read-only/);
  assert.throws(() => parseInvocation(["--scope", "clients,users", "--scope-approved", "--mocked-visual", "clients", "users"]), /read-only/);
  assert.equal(parseInvocation(["--scope", "actions", "--mutating-approved", "--actions-qa-approved", "actions"]).actionsQaApproved, true);
  assert.equal(parseInvocation(["--scope", "actions", "--mutating-approved", "--actions-qa-approved", "--actions-cleanup-recovery", "actions"]).actionsCleanupRecovery, true);
  assert.throws(() => parseInvocation(["--scope", "actions", "--mutating-approved", "actions"]), /both explicit per-run/);
  assert.throws(() => parseInvocation(["--scope", "actions", "--actions-qa-approved", "actions"]), /--mutating-approved/);
  assert.equal(parseInvocation(["--scope", "roles", "--mutating-approved", "--roles-qa-approved", "roles"]).rolesQaApproved, true);
  assert.equal(parseInvocation(["--scope", "resources", "--mutating-approved", MUTATING_QA_APPROVAL_OPTIONS.resources, "resources"]).resourcesQaApproved, true);
  assert.equal(parseInvocation(["--scope", "teams", "--mutating-approved", MUTATING_QA_APPROVAL_OPTIONS.teams, "teams"]).teamsQaApproved, true);
  assert.equal(parseInvocation(["--scope", "user-preferences", "--mutating-approved", MUTATING_QA_APPROVAL_OPTIONS["user-preferences"], "user-preferences"]).userPreferencesQaApproved, true);
  assert.equal(parseInvocation(["--scope", "users", "--mutating-approved", MUTATING_QA_APPROVAL_OPTIONS.users, "users"]).usersQaApproved, true);
  assert.equal(parseInvocation(["--scope", "permissions", "--mutating-approved", MUTATING_QA_APPROVAL_OPTIONS.permissions, "permissions"]).permissionsQaApproved, true);
  assert.equal(parseInvocation(["--scope", "equipments", "--mutating-approved", MUTATING_QA_APPROVAL_OPTIONS.equipments, "equipments"]).equipmentsQaApproved, true);
  assert.throws(() => parseInvocation(["--scope", "equipments", MUTATING_QA_APPROVAL_OPTIONS.equipments, "equipments"]), /--mutating-approved/);
  assert.equal(parseInvocation(["--scope", "equipments", "--mutating-approved", MUTATING_QA_APPROVAL_OPTIONS.equipments, "--equipments-cleanup-recovery", "equipments"]).equipmentsCleanupRecovery, true);
  assert.equal(parseInvocation(["--scope", "equipments", "--mutating-approved", MUTATING_QA_APPROVAL_OPTIONS.equipments, "equipments"]).capabilities[0], "equipments");
  for (const capability of PARAMETERIZATION_CAPABILITIES) {
    assert.equal(parseInvocation(["--scope", capability, "--mutating-approved", MUTATING_QA_APPROVAL_OPTIONS[capability], capability]).parameterizationQaApproved, true);
    assert.throws(() => parseInvocation(["--scope", capability, MUTATING_QA_APPROVAL_OPTIONS[capability], capability]), /--mutating-approved/);
    assert.throws(() => parseInvocation(["--scope", capability, "--mutating-approved", capability]), /dedicated per-run/);
    const approved = applyCapabilityQaMutationApproval({}, capability, capability, true, true, true, parameterizationApprovalEnvironment(capability));
    assert.equal(approved[parameterizationApprovalEnvironment(capability)], "true");
    assert.equal(applyCapabilityQaMutationApproval(approved, capability, capability, false, true, true, parameterizationApprovalEnvironment(capability))[parameterizationApprovalEnvironment(capability)], undefined);
    assert.equal(parseInvocation(["--scope", capability, "--mutating-approved", MUTATING_QA_APPROVAL_OPTIONS[capability], "--parameterization-cleanup-recovery", capability]).parameterizationCleanupRecovery, true);
  }
  assert.equal(applyEquipmentsMutationApproval({}, "equipments", true, true, true).E2E_EQUIPMENTS_QA_MUTATION_APPROVAL, "true");
  assert.equal(applyEquipmentsMutationApproval({ E2E_EQUIPMENTS_QA_MUTATION_APPROVAL: "true" }, "equipments", false, true, true).E2E_EQUIPMENTS_QA_MUTATION_APPROVAL, undefined);
  assert.deepEqual(getRunPlan("permissions", {}), { spec: "tests/e2e/permissions-journey.spec.ts", project: "journey", mode: "canonical-journey" });
  for (const capability of MUTATING_QA_CAPABILITIES) {
    const environment = capability === "users" ? { E2E_USERS_QA_MUTATION_APPROVAL: "11111111-1111-4111-8111-111111111111" } : {};
    assert.equal(getRunPlan(capability, environment).mode, "canonical-journey", capability);
  }
  assert.equal(parseInvocation(["--scope", "resources", "--mutating-approved", "--resources-qa-approved", "--resources-cleanup-recovery", "resources"]).resourcesCleanupRecovery, true);
  assert.throws(() => parseInvocation(["--scope", "roles", "--roles-qa-approved", "roles"]), /requires one Roles scope/);
  assert.equal(parseInvocation(["--scope", "roles", "--mutating-approved", "--roles-qa-approved", "--roles-cleanup-recovery", "roles"]).rolesCleanupRecovery, true);
  assert.throws(() => parseInvocation(["--scope", "roles", "--mutating-approved", "--roles-cleanup-recovery", "roles"]), /requires Roles scope and both/);
  const configSnapshot = "a".repeat(64);
  assert.equal(parseInvocation(["--scope", "equipments", "--mutating-approved", "--equipments-qa-approved", "--preserve-codex-config-sha256", configSnapshot, "equipments"]).preservedCodexConfigSha256, configSnapshot);
  assert.throws(() => parseInvocation(["--scope", "equipments", "--mutating-approved", "--equipments-qa-approved", "--preserve-codex-config-sha256", "bad", "equipments"]), /valid SHA-256/);
  assert.throws(() => parseInvocation(["--scope", "equipments", "--mutating-approved", "--preserve-codex-config-sha256", configSnapshot, "equipments"]), /explicitly approved/);
  console.log("E2E capability runner self-tests passed.");
}

if (process.argv.includes("--self-test")) {
  selfTest();
  process.exit(0);
}

let invocation;
try {
  invocation = parseInvocation(process.argv.slice(2));
} catch (error) {
  fail(error instanceof Error ? error.message : "Invalid E2E scope invocation.");
}
const { capabilities, mutatingApproved } = invocation;
if (invocation.preservedCodexConfigSha256 !== null && !matchesPreservedCodexConfigSha256(invocation.preservedCodexConfigSha256, getCodexConfigSha256())) {
  fail("The operator Codex config does not match the explicitly approved SHA-256 snapshot.");
}
if (invocation.preservedWorkingTreeSha256 !== null && !matchesPreservedCodexConfigSha256(invocation.preservedWorkingTreeSha256, getWorkingTreeSnapshotSha256())) {
  fail("The preserved working tree does not match the explicitly approved SHA-256 snapshot.");
}
if (capabilities.includes("users") && (mutatingApproved || invocation.usersQaApproved || process.env.E2E_USERS_QA_MUTATION_APPROVAL) && !isValidUsersQaMutationApproval(process.env.E2E_USERS_QA_MUTATION_APPROVAL)) {
  fail("The canonical Users journey requires a new UUID in E2E_USERS_QA_MUTATION_APPROVAL.");
}
if (capabilities.includes("users") && process.env.E2E_USERS_QA_MUTATION_APPROVAL && (!mutatingApproved || !invocation.usersQaApproved)) {
  fail("The canonical Users journey requires --mutating-approved and --users-qa-approved.");
}
if (capabilities.includes("users") && invocation.usersQaApproved && !process.env.E2E_USERS_QA_MUTATION_APPROVAL) {
  fail("The canonical Users journey requires E2E_USERS_QA_MUTATION_APPROVAL.");
}
if (capabilities.length === 0) fail("Provide one or more capability slugs.");

const localExecution = process.platform === "win32" && process.env.CI !== "true";
if (invocation.mockedVisual && (!localExecution || capabilities.length !== 1 || !["clients", "teams"].includes(capabilities[0]))) {
  fail("Mocked visual mode is available only for one supported local Windows-host capability run.");
}
if (invocation.readOnlyVisual && (!localExecution || capabilities.length !== 1 || !["clients", ...DESIGN_SYSTEM_VISUAL_CAPABILITIES].includes(capabilities[0]))) {
  fail("Read-only visual mode is available only for one explicitly supported local Windows-host capability run.");
}

const batchPlan = getBatchPlan(capabilities, process.env, { mockedVisual: invocation.mockedVisual, readOnlyVisual: invocation.readOnlyVisual });
if (process.env.CI !== "true" && process.platform !== "win32") {
  fail("Local E2E execution is supported only on the authorized Windows host.");
}
if (localExecution && capabilities.length !== 1) {
  fail("Local E2E execution requires exactly one selected capability.");
}
const actionsRuntimeConfig = localExecution && capabilities[0] === "actions" ? await loadConfig() : {};
const e2eEnvironment = { ...getE2EEnvironment(process.env, {
  localExecution,
  mockedVisual: invocation.mockedVisual,
  readOnlyVisual: invocation.readOnlyVisual,
  visualCapability: capabilities[0],
  actionsRuntimeConfig: capabilities[0] === "actions" ? actionsRuntimeConfig : {},
}) };
Object.assign(e2eEnvironment, applyEquipmentTypesMutationApproval(e2eEnvironment, capabilities[0], localExecution, mutatingApproved));
Object.assign(e2eEnvironment, applyActionsMutationApproval(e2eEnvironment, capabilities[0], localExecution, mutatingApproved, invocation.actionsQaApproved, invocation.actionsCleanupRecovery));
Object.assign(e2eEnvironment, applyRolesMutationApproval(e2eEnvironment, capabilities[0], localExecution, mutatingApproved, invocation.rolesQaApproved, invocation.rolesCleanupRecovery));
Object.assign(e2eEnvironment, applyResourcesMutationApproval(e2eEnvironment, capabilities[0], localExecution, mutatingApproved, invocation.resourcesQaApproved, invocation.resourcesCleanupRecovery));
Object.assign(e2eEnvironment, applyCapabilityQaMutationApproval(e2eEnvironment, capabilities[0], "teams", localExecution, mutatingApproved, invocation.teamsQaApproved, "E2E_TEAMS_QA_MUTATION_APPROVAL"));
Object.assign(e2eEnvironment, applyCapabilityQaMutationApproval(e2eEnvironment, capabilities[0], "user-preferences", localExecution, mutatingApproved, invocation.userPreferencesQaApproved, "E2E_USER_PREFERENCES_QA_MUTATION_APPROVAL"));
Object.assign(e2eEnvironment, applyCapabilityQaMutationApproval(e2eEnvironment, capabilities[0], "permissions", localExecution, mutatingApproved, invocation.permissionsQaApproved, "E2E_PERMISSIONS_QA_MUTATION_APPROVAL"));
Object.assign(e2eEnvironment, applyUsersQaMutationApproval(e2eEnvironment, capabilities[0], localExecution, mutatingApproved, invocation.usersQaApproved));
Object.assign(e2eEnvironment, applyEquipmentsMutationApproval(e2eEnvironment, capabilities[0], localExecution, mutatingApproved, invocation.equipmentsQaApproved));
for (const capability of PARAMETERIZATION_CAPABILITIES) Object.assign(e2eEnvironment, applyCapabilityQaMutationApproval(e2eEnvironment, capabilities[0], capability, localExecution, mutatingApproved, invocation.parameterizationQaApproved, parameterizationApprovalEnvironment(capability)));
if (invocation.parameterizationCleanupRecovery) e2eEnvironment.E2E_PARAMETERIZATION_CLEANUP_RECOVERY = "true";
if (capabilities[0] === "equipments" && invocation.equipmentsCleanupRecovery) e2eEnvironment.E2E_EQUIPMENTS_CLEANUP_RECOVERY = "true";
const readOnlyHomologationStatusPath = invocation.readOnlyVisual
  ? resolve(repoRoot, capabilities[0] === "clients" ? "test-results/client-address-read-only" : capabilities[0] === "users" ? "test-results/users-form-header-read-only" : "test-results/design-system-read-only-visual", "homologation-status-" + Date.now() + "-" + process.pid + ".json")
  : null;
if (invocation.readOnlyVisual) {
  e2eEnvironment.E2E_READ_ONLY_VISUAL = "true";
  e2eEnvironment.E2E_READ_ONLY_HOMOLOGATION_STATUS = readOnlyHomologationStatusPath;
  if (capabilities[0] === "permissions") e2eEnvironment.E2E_READ_ONLY_VISUAL_SURFACES = "permissions-grid";
}
const canonicalDirectory = resolve(repoRoot, "tests", "e2e");
for (const spec of batchPlan.specs) {
  const nativeSpecPath = resolve(repoRoot, spec);
  if (!nativeSpecPath.startsWith(`${canonicalDirectory}${sep}`) || !existsSync(nativeSpecPath)) {
    fail(`E2E_JOURNEY_NOT_AVAILABLE: '${spec}'.`);
  }
}

let playwrightCli;
try {
  const packageJsonPath = require.resolve("@playwright/test/package.json");
  const packageMetadata = JSON.parse(readFileSync(packageJsonPath, "utf8"));
  const cliEntry = packageMetadata.bin?.playwright;
  if (typeof cliEntry !== "string" || cliEntry.length === 0) {
    throw new Error("Installed @playwright/test metadata does not declare a Playwright CLI.");
  }
  playwrightCli = resolve(dirname(packageJsonPath), cliEntry);
} catch (error) {
  fail(`Unable to resolve the installed Playwright CLI (${error instanceof Error ? error.message : "package metadata unavailable"}).`);
}

for (const capability of batchPlan.nonmutatingCapabilities) {
  console.log(`[E2E capability] Running ${capability} nonmutating regression. The CRUD/CSV mutative journey will NOT run in CI or without per-run QA approval.`);
}
if (invocation.mockedVisual) {
  console.log("[E2E capability] Local mocked visual mode selected. Only the selected capability's mocked visual journey will run; mutating approval is not accepted in this mode.");
}
if (invocation.readOnlyVisual) {
  console.log("[E2E capability] Local QA read-only visual journey selected. The spec guard permits only exact authentication POSTs and same-origin GET/HEAD business reads; other writes are aborted before network.");
}
const playwrightArgs = [playwrightCli, "test", ...batchPlan.specs, ...batchPlan.projects.map((project) => `--project=${project}`)];
if (invocation.actionsCleanupRecovery) playwrightArgs.push("--grep=Actions cleanup recovery");
if (invocation.rolesCleanupRecovery) playwrightArgs.push("--grep=Roles cleanup recovery");
if (invocation.resourcesCleanupRecovery) playwrightArgs.push("--grep=Resources cleanup recovery");
if (invocation.equipmentsCleanupRecovery) playwrightArgs.push("--grep=Equipments cleanup recovery");
if (invocation.parameterizationCleanupRecovery) playwrightArgs.push("--grep=cleanup recovery");
if (localExecution) playwrightArgs.push("--headed");
console.log(`[E2E capability] Starting one Playwright run for capabilities: ${capabilities.join(", ")}.`);
let ownedPlaywrightChild;
let playwrightStartedAt = 0;
let storageStateExistedBeforeRun = false;
const runPlaywright = () => new Promise((resolveResult) => {
  if (invocation.preservedCodexConfigSha256 !== null && !matchesPreservedCodexConfigSha256(invocation.preservedCodexConfigSha256, getCodexConfigSha256())) {
    console.error("[E2E capability] Operator Codex config integrity changed before Playwright startup.");
    resolveResult({ code: 1 });
    return;
  }
  playwrightStartedAt = Date.now();
  const storageStatePath = resolve(repoRoot, "playwright/.auth/user.json");
  storageStateExistedBeforeRun = existsSync(storageStatePath);
  ownedPlaywrightChild = spawn(process.execPath, playwrightArgs, {
    cwd: repoRoot,
    env: e2eEnvironment,
    shell: false,
    stdio: "inherit",
  });
  const onSigint = () => ownedPlaywrightChild.kill("SIGINT");
  const onSigterm = () => ownedPlaywrightChild.kill("SIGTERM");
  process.once("SIGINT", onSigint);
  process.once("SIGTERM", onSigterm);
  ownedPlaywrightChild.once("error", (error) => {
    process.removeListener("SIGINT", onSigint);
    process.removeListener("SIGTERM", onSigterm);
    console.error("[E2E capability] Failed to start Playwright (" + error.message + ").");
    resolveResult({ code: 1 });
  });
  ownedPlaywrightChild.once("exit", (code, signal) => {
    process.removeListener("SIGINT", onSigint);
    process.removeListener("SIGTERM", onSigterm);
    const exitCode = code ?? (signal ? 1 : 0);
    if (readOnlyHomologationStatusPath && existsSync(readOnlyHomologationStatusPath)) {
      try {
        const homologationStatus = JSON.parse(readFileSync(readOnlyHomologationStatusPath, "utf8"));
        if (exitCode === 0 && homologationStatus.status === "INCOMPLETE" && homologationStatus.reason === "fixture-unavailable") {
          resolveResult({ code: exitCode, incomplete: "QA_READ_ONLY_HOMOLOGATION_INCOMPLETE_FIXTURE_UNAVAILABLE" });
          return;
        }
      } catch {
        resolveResult({ code: 1 });
        return;
      }
    }
    resolveResult({ code: exitCode });
  });
});

async function cleanupOwnedPlaywright() {
  const owned = ownedPlaywrightChild;
  if (!owned || !owned.pid) return true;
  if (owned.exitCode === null) {
    try {
      execFileSync("taskkill.exe", ["/PID", String(owned.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {
      try { owned.kill("SIGTERM"); } catch {}
    }
    await Promise.race([
      new Promise((resolveExit) => owned.once("exit", resolveExit)),
      new Promise((resolveTimeout) => setTimeout(resolveTimeout, 5_000)),
    ]);
  }
  if (owned.exitCode === null) return false;
  const storageStatePath = resolve(repoRoot, "playwright/.auth/user.json");
  try {
    if (!storageStateExistedBeforeRun && existsSync(storageStatePath) && statSync(storageStatePath).mtimeMs >= playwrightStartedAt) {
      rmSync(storageStatePath, { force: true });
      console.log("[E2E cleanup] This run's authenticated storage state was removed.");
    }
  } catch {
    return false;
  }
  return true;
}

if (localExecution) {
  const mode = batchPlan.nonmutatingCapabilities.includes(capabilities[0]) ? "read-only" : "mutating";
  if (mode === "mutating" && !mutatingApproved) {
    fail("Mutating E2E requires the explicit --mutating-approved option for this run.");
  }
  const config = capabilities[0] === "actions" ? actionsRuntimeConfig : await loadConfig();
  let runLock;
  try {
    runLock = acquireE2ERunLock({ root: repoRoot });
  } catch (error) {
    fail(error instanceof Error ? error.message : "Unable to acquire the shared E2E run lock.");
  }
  const executionRunId = Date.now().toString(36) + "-" + process.pid.toString(36);
  const lifecycle = await runCapabilityLifecycle({
    preflight: async (stage) => {
      const options = { mode, stage, config };
      const generic = await evaluateGenericPreflight({ ...options, requiresCredentials: !invocation.mockedVisual, runId: executionRunId });
      const journey = await evaluatePreflight({
        ...options, capability: capabilities[0], runId: executionRunId, mutatingApproved,
        preservedCodexConfigSha256: invocation.preservedCodexConfigSha256,
        preservedWorkingTreeSha256: invocation.preservedWorkingTreeSha256,
        clientMutationApproved: process.env.E2E_CLIENT_QA_MUTATION_APPROVAL === "true",
        actionsMutationApproved: invocation.actionsQaApproved, actionsCleanupRecovery: invocation.actionsCleanupRecovery,
        rolesMutationApproved: invocation.rolesQaApproved, rolesCleanupRecovery: invocation.rolesCleanupRecovery,
        resourcesMutationApproved: invocation.resourcesQaApproved, resourcesCleanupRecovery: invocation.resourcesCleanupRecovery,
        teamsMutationApproved: invocation.teamsQaApproved, userPreferencesMutationApproved: invocation.userPreferencesQaApproved, usersMutationApproved: invocation.usersQaApproved, permissionsMutationApproved: invocation.permissionsQaApproved,
        equipmentsMutationApproved: invocation.equipmentsQaApproved,
        parameterizationMutationApproved: invocation.parameterizationQaApproved,
        parameterizationCleanupRecovery: invocation.parameterizationCleanupRecovery,
        equipmentsCleanupRecovery: invocation.equipmentsCleanupRecovery,
        readOnlyVisual: invocation.readOnlyVisual, mockedVisual: invocation.mockedVisual, requiresCredentials: !invocation.mockedVisual,
      });
      const gate = combinePreflightResults(generic, journey);
      console.log("[E2E preflight] " + JSON.stringify({ generic, journey, gate }));
      return { pass: gate.pass, reason: gate.reason };
    },
    prepareBuild: async () => {
      const build = spawnSync("cmd.exe", ["/d", "/s", "/c", "npm run e2e:prepare"], {
        cwd: repoRoot,
        env: { ...process.env },
        stdio: "inherit",
      });
      return build.error ? 1 : (build.status ?? 1);
    },
    runPlaywright,
    cleanup: async () => {
      const processCleanupPassed = await cleanupOwnedPlaywright();
      const configIntegrityPassed = invocation.preservedCodexConfigSha256 === null || matchesPreservedCodexConfigSha256(invocation.preservedCodexConfigSha256, getCodexConfigSha256());
      if (!configIntegrityPassed) console.error("[E2E cleanup] Operator Codex config integrity changed during the run.");
      const workingTreeIntegrityPassed = invocation.preservedWorkingTreeSha256 === null || matchesPreservedCodexConfigSha256(invocation.preservedWorkingTreeSha256, getWorkingTreeSnapshotSha256());
      if (!workingTreeIntegrityPassed) console.error("[E2E cleanup] Preserved working tree changed during the run.");
      return processCleanupPassed && configIntegrityPassed && workingTreeIntegrityPassed;
    },
    isPortFree: portIsAvailable,
  });
  if (lifecycle.status !== "CLEANUP_INCOMPLETE") runLock.release();
  console.log("[E2E lifecycle] " + JSON.stringify(lifecycle));
  if (lifecycle.status === "E2E_INCOMPLETE") console.log("[E2E capability] " + lifecycle.reason);
  const configIntegrityPassed = invocation.preservedCodexConfigSha256 === null || matchesPreservedCodexConfigSha256(invocation.preservedCodexConfigSha256, getCodexConfigSha256());
  if (!configIntegrityPassed) console.error("[E2E capability] Operator Codex config integrity changed after lifecycle completion.");
  process.exitCode = lifecycle.status === "E2E_PASS" && configIntegrityPassed ? 0 : 1;
} else {
  const result = await runPlaywright();
  process.exitCode = result.code;
}
