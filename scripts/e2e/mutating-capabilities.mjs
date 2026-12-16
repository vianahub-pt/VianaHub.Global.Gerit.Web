export const MUTATING_QA_CAPABILITIES = Object.freeze([
  "actions",
  "clients",
  "equipment-types",
  "equipments",
  "address-types",
  "status-domains",
  "status-definitions",
  "file-types",
  "resources",
  "roles",
  "teams",
  "user-preferences",
  "users",
  "permissions",
]);

export const MUTATING_QA_APPROVAL_OPTIONS = Object.freeze({
  actions: "--actions-qa-approved",
  roles: "--roles-qa-approved",
  resources: "--resources-qa-approved",
  teams: "--teams-qa-approved",
  "user-preferences": "--user-preferences-qa-approved",
  users: "--users-qa-approved",
  permissions: "--permissions-qa-approved",
  equipments: "--equipments-qa-approved",
  "address-types": "--address-types-qa-approved",
  "status-domains": "--status-domains-qa-approved",
  "status-definitions": "--status-definitions-qa-approved",
  "file-types": "--file-types-qa-approved",
});

export const USERS_QA_API_ORIGIN = "https://gerit-api.vianahub.pt";

const USERS_QA_APPROVAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUsersQaMutationApproval(value) {
  return typeof value === "string" && USERS_QA_APPROVAL_UUID.test(value);
}

export function isExactQaApiTarget(apiBaseUrl, expectedOrigin = USERS_QA_API_ORIGIN) {
  if (typeof apiBaseUrl !== "string" || apiBaseUrl.length === 0) return false;
  try {
    const target = new URL(apiBaseUrl);
    return target.origin === expectedOrigin && target.pathname === "/" &&
      target.search === "" && target.hash === "" && target.username === "" && target.password === "";
  } catch {
    return false;
  }
}

const CAPABILITY_APPROVAL_ENVIRONMENTS = Object.freeze({
  teams: "E2E_TEAMS_QA_MUTATION_APPROVAL",
  "user-preferences": "E2E_USER_PREFERENCES_QA_MUTATION_APPROVAL",
  permissions: "E2E_PERMISSIONS_QA_MUTATION_APPROVAL",
  equipments: "E2E_EQUIPMENTS_QA_MUTATION_APPROVAL",
  "address-types": "E2E_ADDRESS_TYPES_QA_MUTATION_APPROVAL",
  "status-domains": "E2E_STATUS_DOMAINS_QA_MUTATION_APPROVAL",
  "status-definitions": "E2E_STATUS_DEFINITIONS_QA_MUTATION_APPROVAL",
  "file-types": "E2E_FILE_TYPES_QA_MUTATION_APPROVAL",
});

export function authorizeCapabilityQaMutation(capability, config) {
  const approvalEnvironment = CAPABILITY_APPROVAL_ENVIRONMENTS[capability];
  if (!approvalEnvironment) throw new Error("No mutating QA contract exists for this capability.");
  if (config.CI === "true" || config.E2E_MUTATING_APPROVED !== "true" || config[approvalEnvironment] !== "true") {
    throw new Error("This capability requires its local per-run QA mutation opt-ins.");
  }
  if (config.E2E_BASE_URL !== "http://127.0.0.1:3100" || !isExactQaApiTarget(config.GERIT_API_BASE_URL)) {
    throw new Error("Mutating journeys require the local E2E web app and exact QA API origin.");
  }
  return { capability, apiOrigin: USERS_QA_API_ORIGIN };
}

export function isParameterizationPageWriteAllowed(capability, method, pathname) {
  if (!Object.hasOwn(CAPABILITY_APPROVAL_ENVIRONMENTS, capability) || !["address-types", "status-domains", "status-definitions", "file-types"].includes(capability)) return false;
  const root = `/api/gerit/v1/${capability}/`;
  if (method === "POST") {
    return pathname === root || (capability === "address-types" && pathname === `${root}bulk-upload/`);
  }
  if (method === "PUT" || method === "DELETE") return new RegExp(`^${root}[1-9][0-9]*/$`).test(pathname);
  if (method === "PATCH") return new RegExp(`^${root}[1-9][0-9]*/(?:activate|deactivate)/$`).test(pathname);
  return false;
}
