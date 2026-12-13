import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { validateE2EBuild } from "./build-fingerprint.mjs";
import { CAPABILITIES } from "./capabilities.mjs";
import { isExactQaApiTarget, isValidUsersQaMutationApproval, MUTATING_QA_APPROVAL_OPTIONS, MUTATING_QA_CAPABILITIES } from "./mutating-capabilities.mjs";
import { readRolesCleanupManifest } from "./roles-cleanup.mjs";
import { readResourcesCleanupManifest } from "./resources-cleanup.mjs";
import { readActionsCleanupManifest } from "./actions-cleanup.mjs";
import { readEquipmentsCleanupManifest } from "./equipments-cleanup.mjs";
import { readParameterizationManifest } from "./parameterization-cleanup.mjs";

const PARAMETERIZATION_CAPABILITIES = new Set(["address-types", "status-domains", "status-definitions", "file-types"]);
const PARAMETERIZATION_WORKING_FILES = new Set([
  "docs/e2e-preflight.md", "docs/governance/workspace/AGENTS.md", "docs/governance/workspace/PLAYWRIGHT_AGENTS.md",
  "domains/catalogs/address-types/index.ts", "domains/catalogs/attachment-categories/index.ts", "domains/catalogs/index.ts", "domains/catalogs/status-types/index.ts", "domains/catalogs/visit-status/index.ts",
  "domains/operations/clients/client-models.ts", "domains/operations/clients/client-utils.ts", "domains/operations/clients/clients-create.tsx", "domains/operations/clients/clients-details.tsx", "domains/operations/parameterization/parameterization-page.tsx", "domains/operations/visits/visit-hooks.ts", "domains/platform-admin/file-types/index.ts", "domains/workspace/workspace-menu-config.ts",
  "src/domains/catalogs/catalog-models.ts", "src/domains/operations/visits/visit-models.ts", "src/domains/operations/visits/visit-utils.ts",
  ...["address-types", "file-types", "status-types", "visit-status"].map((item) => `app/(workspace)/${item}/page.tsx`),
  ...["en-US", "es-ES", "pt-BR", "pt-PT"].map((item) => `locales/${item}/common.json`),
  "package-lock.json", "package.json", "scripts/e2e/capabilities.mjs", "scripts/e2e/mutating-capabilities.mjs", "scripts/e2e/mutating-capabilities.d.mts", "scripts/e2e/preflight.mjs", "scripts/e2e/run-capability.mjs", "scripts/e2e/select-capabilities.mjs", "scripts/e2e/parameterization-cleanup.mjs", "scripts/e2e/parameterization-cleanup.d.mts",
  "tests/e2e/helpers/parameterization-journey.ts", "tests/e2e/parameterization-cleanup.test.mjs", "tests/e2e/preflight.test.mjs", "tests/shared/parameterization.test.mjs",
  ...["address-types", "status-domains", "status-definitions", "file-types"].map((item) => `tests/e2e/${item}-journey.spec.ts`),
]);

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, "../..");
const expectedRepo = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const policy = JSON.parse(await readFile(resolve(scriptDir, "environment-policy.json"), "utf8"));
const DESIGN_SYSTEM_VISUAL_CAPABILITIES = new Set([
  "actions", "roles", "resources", "equipment-types", "equipments", "teams", "user-preferences", "users", "permissions", "design-system-completion",
]);
const DESIGN_SYSTEM_VISUAL_WORKING_FILES = new Set([
  "app/(workspace)/teamMembers/page.tsx",
  "app/globals.css",
  "components/ui/button.tsx",
  "docs/design-system-visual-homologation-2026-12-02.md",
  "docs/design-system-final-certification.md",
  "docs/design-system.md",
  "shared/hub-grid/hub-grid.tsx",
  "shared/layout/hub-nav.tsx",
  "shared/layout/hub-menu.tsx",
  "shared/layout/workspace-shell.tsx",
  "shared/layout/module-placeholder.tsx",
  "shared/ui/button.tsx",
  "shared/ui/alert-dialog.tsx",
  "shared/ui/hub-image.tsx",
  "scripts/e2e/preflight.mjs",
  "scripts/e2e/capabilities.mjs",
  "scripts/e2e/run-capability.mjs",
  "tests/e2e/design-system-read-only-visual-journey.spec.ts",
  "tests/e2e/helpers/visual-pointer.ts",
  "tests/e2e/users-form-header-journey.spec.ts",
  "playwright.config.ts",
  "tests/e2e/teams-journey.spec.ts",
  "tests/e2e/hub-image-journey.spec.ts",
  "tests/e2e/user-preferences-journey.spec.ts",
  "tests/e2e/preflight.test.mjs",
  "tests/actions/roles-ui-contract.test.mjs",
  "tests/preferences/user-preferences-layout.test.mjs",
  "tests/shared/hub-grid-accessibility.test.mjs",
  "domains/operations/actions/action-form-page.tsx",
  "domains/operations/actions/actions-page.tsx",
  "domains/operations/clients/clients-create.tsx",
  "domains/operations/clients/clients-details.tsx",
  "domains/operations/clients/clients-page.tsx",
  "domains/operations/clients/clients-v1.tsx",
  "domains/operations/clients/clients-v1-addresses.tsx",
  "domains/operations/clients/clients-v1-contacts.tsx",
  "domains/operations/equipment-types/equipment-type-form-page.tsx",
  "domains/operations/equipment-types/equipment-types-page.tsx",
  "domains/operations/equipments/equipments-page.tsx",
  "domains/operations/equipments/equipment-form-page.tsx",
  "domains/operations/equipments/equipments-contract.ts",
  "domains/operations/resources/resource-form-page.tsx",
  "domains/operations/resources/resources-page.tsx",
  "domains/operations/roles/role-form-page.tsx",
  "domains/operations/roles/roles-page.tsx",
  "domains/operations/index.ts",
  "domains/operations/team-members/index.ts",
  "domains/operations/team-members/team-members-page.tsx",
  "domains/operations/teams/team-form-page.tsx",
  "domains/operations/teams/teams-page.tsx",
  "domains/operations/users/user-form-page.tsx",
  "domains/operations/users/users-page.tsx",
  "domains/operations/vehicles/vehicles-page.tsx",
  "domains/workspace/dashboard/dashboard-insights.tsx",
  "domains/workspace/dashboard/gerit-dashboard-home.tsx",
  "domains/workspace/user-profile-menu.tsx",
  "domains/workspace/workspace-menu-config.ts",
  "domains/workspace/workspace-header-controls.tsx",
  "domains/identity/preferences/user-preferences-page.tsx",
  "platform/auth/login-screen.tsx",
  "platform/auth/login-visual-panel.tsx",
  "shared/hub-grid/hub-grid.tsx",
  "shared/ui/hub-switch.tsx",
  "shared/ui/input.tsx",
  "shared/ui/toast.tsx",
  "shared/layout/tenant-sidebar.tsx",
  "tailwind.config.js",
  "tests/shared/design-system-css.test.mjs",
  "tests/shared/design-tokens.test.mjs",
  "tests/shared/color-token-audit.test.mjs",
  "tests/shared/hub-grid-contract.test.mjs",
  "tests/shared/workspace-header.test.mjs",
  "app/(workspace)/permissions/page.tsx",
  "domains/identity/permissions/index.ts",
  "domains/operations/permissions/index.ts",
  "domains/operations/permissions/permissions-contract.ts",
  "domains/operations/permissions/permissions-page.tsx",
  "domains/operations/users/user-form-page.tsx",
  "domains/operations/users/user-permissions-panel.tsx",
  "scripts/e2e/mutating-capabilities.mjs",
  "scripts/e2e/select-capabilities.mjs",
  "tests/e2e/design-system-read-only-visual-journey.spec.ts",
  "tests/e2e/permissions-journey.spec.ts",
  "tests/e2e/users-journey.spec.ts",
  "tests/permissions/permissions-contract.test.mjs",
  "tests/users/user-permissions-contract.test.mjs",
  "tests/users/users-e2e-authorization.test.mjs",
  "locales/en-US/common.json",
  "locales/es-ES/common.json",
  "locales/pt-BR/common.json",
  "locales/pt-PT/common.json",
  "package.json",
]);
const DESIGN_SYSTEM_COMPLETION_ONLY_FILES = new Set([
  "next.config.mjs",
  "domains/identity/preferences/user-preferences-page.tsx",
  "domains/identity/preferences/use-user-preferences.ts",
  "domains/identity/preferences/user-preferences-contract.ts",
  "tests/preferences/user-preferences-contract.test.mjs",
]);

function parseEnvFile(text) {
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

function gitValue(args) {
  return execFileSync("git", args, { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
}

function inspectGit() {
  const root = gitValue(["rev-parse", "--show-toplevel"]);
  const branch = gitValue(["branch", "--show-current"]);
  const worktrees = gitValue(["worktree", "list", "--porcelain"]).split(/\r?\n(?=worktree )/).filter(Boolean);
  const status = execFileSync("git", ["status", "--porcelain=v1", "--untracked-files=all"], { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).replace(/\r?\n$/, "");
  const headSha = gitValue(["rev-parse", "HEAD"]);
  const changedFiles = status.split(/\r?\n/).filter(Boolean).map((line) => line.slice(3).split(" -> ").at(-1));
  return { root, branch, worktreeCount: worktrees.length, worktrees, headSha, dirty: status.length > 0, changedFiles, codexConfigSha256: getCodexConfigSha256() };
}

const PRESERVED_OPERATOR_CONFIG_PATH = ".codex/config.toml";

export function isValidSha256(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
}

export function getCodexConfigSha256() {
  const configPath = resolve(repoRoot, PRESERVED_OPERATOR_CONFIG_PATH);
  return createHash("sha256").update(readFileSync(configPath)).digest("hex");
}

export function matchesPreservedCodexConfigSha256(expectedSha256, actualSha256) {
  return isValidSha256(expectedSha256) && isValidSha256(actualSha256) && expectedSha256.toLowerCase() === actualSha256.toLowerCase();
}

export function getWorkingTreeSnapshotSha256() {
  const status = execFileSync("git", ["status", "--porcelain=v1", "-z"], { cwd: repoRoot, encoding: "buffer" });
  const entries = [];
  const paths = status.toString("utf8").split("\0").filter(Boolean).map((entry) => entry.slice(3));
  for (const relativePath of paths.sort()) {
    const absolutePath = resolve(repoRoot, relativePath);
    let content;
    try { content = readFileSync(absolutePath); } catch { content = Buffer.from("<deleted>"); }
    entries.push(Buffer.from(`${relativePath}\0`), content, Buffer.from("\0"));
  }
  return createHash("sha256").update(Buffer.concat(entries)).digest("hex");
}

function normalizePath(path) {
  return String(path || "").replaceAll("/", "\\").replace(/[\\]+$/, "").toLowerCase();
}

const CLIENT_E2E_WORKING_FILES = new Set([
  "domains/operations/clients/clients-v1-addresses.tsx",
  "domains/operations/clients/clients-v1-contacts.tsx",
  "package.json",
  "scripts/e2e/preflight.mjs",
  "scripts/e2e/run-capability.mjs",
  "scripts/e2e/select-capabilities.mjs",
  "scripts/e2e/run-lock.mjs",
  "tests/e2e/client-address-crud-journey.spec.ts",
  "tests/e2e/client-contact-person-journey.spec.ts",
  "tests/e2e/preflight.test.mjs",
  "tests/e2e/run-lock.test.mjs",
]);
const TEAMS_VISUAL_WORKING_FILES = new Set([
  "domains/operations/teams/team-form-page.tsx",
  "domains/operations/teams/teams-contract.ts",
  "domains/operations/teams/teams-page.tsx",
  "locales/en-US/common.json",
  "locales/es-ES/common.json",
  "locales/pt-BR/common.json",
  "locales/pt-PT/common.json",
  "package.json",
  "scripts/e2e/preflight.mjs",
  "scripts/e2e/run-capability.mjs",
  "scripts/e2e/select-capabilities.mjs",
  "tests/e2e/impact-classifier.test.mjs",
  "tests/e2e/preflight.test.mjs",
  "tests/e2e/run-capability.test.mjs",
  "tests/e2e/teams-form-mocked-journey.spec.ts",
  "tests/e2e/teams-journey.spec.ts",
  "tests/actions/teams-contract.test.mjs",
  "tests/teams/teams-ui-contract.test.mjs",
]);
const ACTIONS_WORKING_FILES = new Set([
  "scripts/e2e/actions-cleanup.d.mts",
  "scripts/e2e/actions-cleanup.mjs",
  "scripts/e2e/preflight.mjs",
  "scripts/e2e/run-capability.mjs",
  "scripts/e2e/select-capabilities.mjs",
  "tests/e2e/actions-journey.spec.ts",
  "tests/e2e/preflight.test.mjs",
]);
const MUTATING_AUTHORIZATION_WORKING_FILES = new Set([
  "docs/e2e-preflight.md",
  "scripts/e2e/mutating-capabilities.d.mts",
  "scripts/e2e/mutating-capabilities.mjs",
  "scripts/e2e/preflight.mjs",
  "scripts/e2e/run-capability.mjs",
  "tests/e2e/preflight.test.mjs",
  "tests/e2e/design-system-read-only-visual-journey.spec.ts",
  "tests/e2e/teams-journey.spec.ts",
  "tests/e2e/user-preferences-journey.spec.ts",
  "tests/e2e/users-journey.spec.ts",
  "tests/users/users-e2e-authorization.test.mjs",
  "tests/users/users-e2e-authorization.ts",
]);
const PERMISSIONS_MUTATING_WORKING_FILES = new Set([
  "shared/hub-grid/hub-grid.tsx",
  "shared/ui/hub-switch.tsx",
  "tests/shared/hub-grid-contract.test.mjs",
  "tests/shared/hub-grid-accessibility.test.mjs",
  "app/(workspace)/permissions/page.tsx",
  "domains/identity/permissions/index.ts",
  "domains/operations/permissions/permissions-page.tsx",
  "domains/operations/permissions/permissions-contract.ts",
  "domains/operations/permissions/index.ts",
  "domains/operations/users/user-form-page.tsx",
  "domains/operations/users/user-permissions-panel.tsx",
  "locales/en-US/common.json",
  "locales/es-ES/common.json",
  "locales/pt-BR/common.json",
  "locales/pt-PT/common.json",
  "package.json",
  "scripts/e2e/capabilities.mjs",
  "scripts/e2e/mutating-capabilities.mjs",
  "scripts/e2e/preflight.mjs",
  "scripts/e2e/run-capability.mjs",
  "scripts/e2e/select-capabilities.mjs",
  "tests/e2e/permissions-journey.spec.ts",
  "tests/e2e/design-system-read-only-visual-journey.spec.ts",
  "tests/e2e/preflight.test.mjs",
  "tests/e2e/users-journey.spec.ts",
  "tests/permissions/permissions-contract.test.mjs",
  "tests/users/user-permissions-contract.test.mjs",
  "tests/users/users-e2e-authorization.test.mjs",
]);
const USERS_MUTATING_WORKING_FILES = new Set([
  "app/(workspace)/permissions/page.tsx",
  "domains/identity/permissions/index.ts",
  "domains/operations/permissions/index.ts",
  "domains/operations/permissions/permissions-contract.ts",
  "domains/operations/permissions/permissions-page.tsx",
  "domains/operations/users/user-form-page.tsx",
  "domains/operations/users/user-permissions-panel.tsx",
  "domains/operations/users/user-permissions-contract.ts",
  "locales/en-US/common.json",
  "locales/es-ES/common.json",
  "locales/pt-BR/common.json",
  "locales/pt-PT/common.json",
  "shared/hub-grid/hub-grid.tsx",
  "tests/shared/hub-grid-contract.test.mjs",
  "tests/users/user-permissions-contract.test.mjs",
  "tests/users/users-e2e-cleanup.test.mjs",
  "tests/users/users-e2e-cleanup.ts",
  "domains/operations/users/users-contract.ts",
  "domains/operations/users/users-format.ts",
  "domains/operations/users/users-page.tsx",
  "package.json",
  "scripts/e2e/capabilities.mjs",
  "scripts/e2e/mutating-capabilities.mjs",
  "scripts/e2e/preflight.mjs",
  "scripts/e2e/run-capability.mjs",
  "scripts/e2e/select-capabilities.mjs",
  "tests/e2e/design-system-read-only-visual-journey.spec.ts",
  "tests/e2e/permissions-journey.spec.ts",
  "tests/e2e/preflight.test.mjs",
  "tests/e2e/users-journey.spec.ts",
  "tests/e2e/users-self-password.spec.ts",
  "tests/users/users-contract.test.mjs",
  "tests/users/users-e2e-authorization.test.mjs",
  "tests/users/users-e2e-authorization.ts",
  "tests/permissions/permissions-contract.test.mjs",
]);

const RESOURCES_WORKING_FILES = new Set([
  "app/(workspace)/resources/[resourceId]/page.tsx",
  "app/(workspace)/resources/new/page.tsx",
  "app/(workspace)/resources/page.tsx",
  "domains/operations/index.ts",
  "domains/operations/resources/index.ts",
  "domains/operations/resources/resource-contract.ts",
  "domains/operations/resources/resource-form-page.tsx",
  "domains/operations/resources/resources-page.tsx",
  "locales/en-US/common.json",
  "locales/es-ES/common.json",
  "locales/pt-BR/common.json",
  "locales/pt-PT/common.json",
  "package.json",
  "scripts/e2e/capabilities.mjs",
  "scripts/e2e/preflight.mjs",
  "scripts/e2e/resources-cleanup.d.mts",
  "scripts/e2e/resources-cleanup.mjs",
  "scripts/e2e/run-capability.mjs",
  "scripts/e2e/select-capabilities.mjs",
  "tests/e2e/resources-journey.spec.ts",
  "tests/resources/resource-contract.test.mjs",
  "tests/resources/resource-ui-contract.test.mjs",
  "tests/resources/resources-cleanup.test.mjs",
]);


const EQUIPMENTS_WORKING_FILES = new Set([
  "app/(workspace)/equipments/page.tsx", "app/(workspace)/equipments/new/page.tsx", "app/(workspace)/equipments/[equipmentId]/page.tsx",
  "domains/operations/equipments/equipments-page.tsx", "domains/operations/equipments/equipment-form-page.tsx", "domains/operations/equipments/equipments-contract.ts", "domains/operations/equipments/index.ts", "domains/operations/index.ts",
  "locales/en-US/common.json", "locales/es-ES/common.json", "locales/pt-BR/common.json", "locales/pt-PT/common.json",
  "scripts/e2e/capabilities.mjs", "scripts/e2e/mutating-capabilities.mjs", "scripts/e2e/equipments-cleanup.d.mts", "scripts/e2e/equipments-cleanup.mjs", "scripts/e2e/preflight.mjs", "scripts/e2e/run-capability.mjs", "scripts/e2e/select-capabilities.mjs",
  "tests/equipments/equipments-contract.test.mjs", "tests/e2e/equipments-journey.spec.ts", "tests/e2e/equipments-cleanup.test.mjs", "tests/e2e/preflight.test.mjs", "package.json",
]);

export function portIsAvailable(port = 3100, host = "127.0.0.1") {
  return new Promise((resolvePort) => {
    const server = createServer();
    server.once("error", () => resolvePort(false));
    server.listen(port, host, () => server.close(() => resolvePort(true)));
  });
}

function hasEquipmentTypesCleanupPlan(specText, cleanupText) {
  return specText.includes("beginEquipmentTypesCreate") &&
    specText.includes("registerOwnedEquipmentType") &&
    specText.includes("cleanupOwnedEquipmentTypes") &&
    specText.includes("finally") &&
    cleanupText.includes("createAttempted") &&
    cleanupText.includes("deleteAttempted") &&
    cleanupText.includes("followUpReadHttp");
}

function hasEquipmentsCleanupPlan(specText, cleanupText) {
  return specText.includes("beginEquipmentCreate") && specText.includes("registerOwnedEquipment") &&
    specText.includes("cleanupOwnedEquipments") && specText.includes("finally") && specText.includes("verifiedIdentity.tenantId") &&
    cleanupText.includes("createAttempted") && cleanupText.includes("deleteAttempted") &&
    cleanupText.includes("followUpReadHttp") && cleanupText.includes("record.tenantId !== session.tenantId");
}

function hasReadOnlyClientAddressPlan(specText) {
  return specText.includes("installReadOnlyApiGuard") &&
    specText.includes('page.context().route("**/*"') &&
    specText.includes("classifyReadOnlyApiRequest") &&
    specText.includes('route.abort("blockedbyclient")') &&
    specText.includes("allowedOrigin") &&
    specText.includes("E2E_READ_ONLY_HOMOLOGATION_STATUS") &&
    specText.includes("QA_READ_ONLY_HOMOLOGATION_INCOMPLETE_FIXTURE_UNAVAILABLE") &&
    specText.includes("blockedRequests") &&
    specText.includes("expect(blockedRequests).toEqual([])");
}

function hasDesignSystemReadOnlyVisualPlan(specText) {
  const required = [
    'page.context().route("**/*"',
    "classifyReadOnlyApiRequest",
    'route.abort("blockedbyclient")',
    "allow-authentication",
    "allow-business-read",
    "E2E_READ_ONLY_VISUAL_CAPABILITY",
    "authenticateFromLogin(page)",
    'getByTestId("theme-toggle")',
    "page.setViewportSize",
    "width: 1440, height: 900",
    "width: 390, height: 844",
    "page.waitForResponse",
    "blockedRequests.every",
    "synthetic business and preference writes are blocked before network",
    'actions: { href: "/actions/"',
    'roles: { href: "/roles/"',
    'resources: { href: "/resources/"',
    '"equipment-types": { href: "/equipment-types/"',
    'teams: { href: "/teams/"',
    '"user-preferences": { href: "/preferences/"',
    'users: { href: "/users/"',
    "const pendingOperationalSurfaces: PendingSurface[] = [",
    "async function runPendingOperationalMatrix(page: Page)",
    'if (activeCapability === "user-preferences")',
    'const sidebar = page.getByTestId("desktop-sidebar")',
    'reads.some((read) => read.path.startsWith(safePath(activeSurface.apiPath)) && read.status === 200)',
    'await expect.poll(() => reads.some((read) => read.path.startsWith(safePath(activeSurface.apiPath)) && read.status === 200)',
    'async function navigateThroughSidebar(page: Page, reads: SafeRequest[], activeSurface: VisualSurface = surface',
    'capturedScreenshots.push(fileName)',
    '    capturedScreenshots,',
  ];
  return required.every((marker) => specText.includes(marker));
}

function hasUsersHeaderReadOnlyVisualPlan(specText) {
  const required = [
    'page.context().route("**/*"',
    "classifyReadOnlyApiRequest",
    'route.abort("blockedbyclient")',
    "authenticateFromLogin(page)",
    'getByTestId("theme-toggle")',
    "E2E_READ_ONLY_HOMOLOGATION_STATUS",
    "attemptedBusinessWrites",
    "expect(attemptedBusinessWrites).toEqual([])",
    '"create", "own-user", "other-user"',
    "captures: 12",
  ];
  return required.every((marker) => specText.includes(marker));
}

function hasTeamsMockedVisualPlan(specText) {
  return specText.includes('page.route("**/api/**"') &&
    specText.includes('path === "/api/auth/login" && method === "POST"') &&
    specText.includes('path === "/api/gerit/v1/teams" && method === "POST"') &&
    specText.includes('path === "/api/gerit/v1/teams/" + teamId && method === "PUT"') &&
    specText.includes("unexpectedRequests.push") &&
    specText.includes("expect(unexpectedRequests).toEqual([])") &&
    !specText.includes("route.continue()");
}

function hasTeamsCleanupPlan(specText) {
  return specText.includes("const createdIds = new Set<number>()") &&
    specText.includes("reconcileTeamsRun(") && specText.includes("finally {") &&
    specText.includes("deleteById:") && specText.includes("getById:");
}

function hasUserPreferencesCleanupPlan(specText) {
  return specText.includes("let preferenceSnapshot") &&
    specText.includes("Restore original values") && specText.includes("safetyNetCleanup") &&
    specText.includes("apiRestored") && specText.includes("storageRestored") &&
    specText.includes("finally {");
}

function hasUsersCleanupPlan(specText, authorizationText) {
  return specText.includes("authorizeUsersQaMutations(") &&
    specText.includes("cleanupUsersInventory(") && specText.includes("finally {") &&
    specText.includes("cleanupResult.ok") &&
    authorizationText.includes("isValidUsersQaMutationApproval") &&
    authorizationText.includes("isExactQaApiTarget");
}

function hasPermissionsCleanupPlan(specText) {
  const required = [
    'evidence.initialGrantPresent).toBe(false)',
    'cancelDialog.getByRole("button", { name: /cancel|cancelar/i }).click()',
    "expect(writes).toHaveLength(cancelWritesBefore)",
    'response.request().method() === "POST"',
    "grantAttempted = true",
    'expect(grantResponse.status()).toBe(201)',
    "expect(records(granted.body).some((item) => Number(item.resourceId) === target!.resourceId && Number(item.actionId) === target!.actionId)).toBe(true)",
    'response.request().method() === "DELETE"',
    'new URL(response.url()).pathname.replace(/\\/+$/, "") === grantPath',
    "response.status() < 300 || response.status() >= 400",
    'expect([200, 204, 410]).toContain(revokeResponse.status())',
    'api(page, "GET", `/api/gerit/v1/role-permissions/role/${roleId}`)',
    "evidence.originalAbsentGrantRestoredAfterReload = true",
    "finally {",
    "if (grantAttempted)",
    'api(page, "DELETE", grantPath)',
    'if (![200, 204, 410].includes(cleanup.status)) throw new Error("Permissions cleanup DELETE did not remove the initially absent role grant.")',
    "records(verified.body).some((item) => Number(item.resourceId) === target!.resourceId && Number(item.actionId) === target!.actionId)",
    "evidence.cleanup = \"PASS\"",
    "Permissions cleanup verification failed",
  ];
  return required.every((marker) => specText.includes(marker));
}
function hasClientsCleanupPlan(specText) {
  return /const createdClientIds = new Set<number>\(\)/.test(specText) &&
    /createdClientIds\.add\(clientId\)/.test(specText) &&
    /for \(const id of createdClientIds\)/.test(specText) &&
    /finally\s*\{[\s\S]*cleanupCreatedClients\(page, createdClientIds\)/.test(specText) &&
    /api\(page, "DELETE", "\/api\/gerit\/v1\/clients\/" \+ id\)/.test(specText) &&
    /expect\(\[200, 410\]\)\.toContain\(cleanupDelete\.status\)/.test(specText) &&
    /api\(page, "GET", "\/api\/gerit\/v1\/clients\/" \+ id\)/.test(specText) &&
    /expect\(cleanupGone\.status\)\.toBe\(410\)/.test(specText) &&
    /expect\(deleteResponse\.status\(\)\)\.toBe\(200\)/.test(specText) &&
    /expect\(goneResponse\.status\(\)\)\.toBe\(410\)/.test(specText);
}

export async function evaluateGenericPreflight({
  mode = "read-only", stage = "execution", requiresCredentials = true, runId = "unassigned",
  platform = process.platform, git = inspectGit(), config = {},
  portAvailable = () => portIsAvailable(),
  buildCurrent = async () => (await validateE2EBuild(config.GERIT_API_BASE_URL || policy.apiOrigin, repoRoot)).current,
} = {}) {
  if (!["read-only", "mutating"].includes(mode)) throw new Error("Mode must be read-only or mutating.");
  if (!["prepare", "execution"].includes(stage)) throw new Error("Stage must be prepare or execution.");
  const checks = { windowsHost: platform === "win32", workspace: normalizePath(git.root) === normalizePath(expectedRepo), headShaValid: /^[0-9a-f]{40}$/i.test(git.headSha || ""), localBaseUrl: config.E2E_BASE_URL === policy.localE2EOrigin, qaApiOrigin: false, credentialsConfigured: !requiresCredentials || Boolean(config.E2E_USER_EMAIL && config.E2E_USER_PASSWORD), e2eDependenciesAvailable: existsSync(resolve(repoRoot, "node_modules/@playwright/test")) };
  checks.activeWorktreeRegistered = (git.worktrees || []).some((entry) => { const values = Object.fromEntries(String(entry).split(/\r?\n/).map((line) => { const separator = line.indexOf(" "); return separator < 0 ? [line, ""] : [line.slice(0, separator), line.slice(separator + 1)]; })); return normalizePath(values.worktree) === normalizePath(git.root) && values.HEAD === git.headSha && (!values.branch || !git.branch || values.branch === "refs/heads/" + git.branch); });
  try { checks.qaApiOrigin = new URL(config.GERIT_API_BASE_URL || "").origin === policy.apiOrigin; } catch {}
  checks.portAvailable = await portAvailable();
  const buildState = stage === "prepare" ? "will-refresh" : await buildCurrent();
  checks.buildCurrent = buildState;
  checks.workingTreeProvenance = stage === "prepare" ? "will-refresh" : (!git.dirty || buildState === true);
  const deferred = stage === "prepare" ? new Set(["buildCurrent", "workingTreeProvenance"]) : new Set();
  const pass = Object.entries(checks).filter(([key]) => !deferred.has(key)).every(([, value]) => value === true);
  return { pass, status: pass ? "PRECHECK_CONFIG_PASS" : "PREFLIGHT_BLOCKED", authorization: "GENERIC_PREFLIGHT_PASS", mode, stage, runId, checks, git: { branch: git.branch, worktreeCount: git.worktreeCount, workingTreeDirty: git.dirty, headSha: git.headSha, changedFiles: git.changedFiles || [] } };
}

export function combinePreflightResults(generic, journey) {
  const genericPass = generic?.pass === true && generic?.status === "PRECHECK_CONFIG_PASS" && generic?.authorization === "GENERIC_PREFLIGHT_PASS";
  const journeyPass = journey?.pass === true && journey?.status === "PRECHECK_CONFIG_PASS" && (journey?.authorization === "READ_ONLY_AUTHORIZED" || journey?.authorization === "MUTATING_AUTHORIZATION_CONFIRMED");
  return { genericPass, journeyPass, pass: genericPass && journeyPass, reason: !genericPass ? "generic-preflight-blocked" : !journeyPass ? "journey-guards-blocked" : "both-preflights-passed" };
}
export async function evaluatePreflight({
  capability,
  mode = "mutating",
  stage = "execution",
  mutatingApproved = false,
  clientMutationApproved = false,
  actionsMutationApproved = false,
  teamsMutationApproved = false,
  userPreferencesMutationApproved = false,
  usersMutationApproved = false,
  permissionsMutationApproved = false,
  equipmentsMutationApproved = false,
  parameterizationMutationApproved = false,
  parameterizationCleanupRecovery = false,
  equipmentsCleanupRecovery = false,
  preservedCodexConfigSha256 = null,
  preservedWorkingTreeSha256 = null,
  actionsCleanupRecovery = false,
  rolesMutationApproved = false,
  rolesCleanupRecovery = false,
  resourcesMutationApproved = false,
  resourcesCleanupRecovery = false,
  readOnlyVisual = false,
  mockedVisual = false,
  requiresCredentials = true,
  platform = process.platform,
  git = inspectGit(),
  config = {},
  portAvailable = () => portIsAvailable(),
  buildCurrent = async () => {
    const result = await validateE2EBuild(config.GERIT_API_BASE_URL || policy.apiOrigin, repoRoot);
    return result.current;
  },
  fileExists = existsSync,
  readText = (file) => readFile(file, "utf8"),
  readActionsCleanupState = readActionsCleanupManifest,
  readRolesCleanupState = readRolesCleanupManifest,
  readResourcesCleanupState = readResourcesCleanupManifest,
  readParameterizationCleanupState = readParameterizationManifest,
} = {}) {
  const checks = {};
  checks.windowsHost = platform === "win32";
  checks.workspace = normalizePath(git.root) === normalizePath(expectedRepo);
  const activeWorktree = (git.worktrees || []).some((entry) => {
    const lines = String(entry).split(/\r?\n/);
    const values = Object.fromEntries(lines.map((line) => {
      const separator = line.indexOf(" ");
      return separator < 0 ? [line, ""] : [line.slice(0, separator), line.slice(separator + 1)];
    }));
    return normalizePath(values.worktree) === normalizePath(git.root) &&
      values.HEAD === git.headSha &&
      (!values.branch || values.branch === `refs/heads/${git.branch}`);
  });
  checks.activeWorktreeRegistered = activeWorktree;
  checks.headShaValid = /^[0-9a-f]{40}$/i.test(git.headSha || "");
  checks.actionsIdentityConfigured = capability !== "actions" || mode !== "mutating" || (typeof config.E2E_USER_EMAIL === "string" && config.E2E_USER_EMAIL.trim().length > 0);
  checks.rolesIdentityConfigured = capability !== "roles" || mode !== "mutating" || (typeof config.E2E_USER_EMAIL === "string" && config.E2E_USER_EMAIL.trim().length > 0);
  checks.resourcesIdentityConfigured = capability !== "resources" || mode !== "mutating" || (typeof config.E2E_USER_EMAIL === "string" && config.E2E_USER_EMAIL.trim().length > 0);
  checks.equipmentsIdentityConfigured = capability !== "equipments" || mode !== "mutating" || (typeof config.E2E_USER_EMAIL === "string" && config.E2E_USER_EMAIL.trim().length > 0);
  checks.parameterizationIdentityConfigured = !PARAMETERIZATION_CAPABILITIES.has(capability) || mode !== "mutating" || (typeof config.E2E_USER_EMAIL === "string" && config.E2E_USER_EMAIL.trim().length > 0);
  checks.parameterizationQaEndpointExact = !PARAMETERIZATION_CAPABILITIES.has(capability) || mode !== "mutating" || isExactQaApiTarget(config.GERIT_API_BASE_URL);
  checks.teamsIdentityConfigured = capability !== "teams" || mode !== "mutating" || (typeof config.E2E_USER_EMAIL === "string" && config.E2E_USER_EMAIL.trim().length > 0);
  checks.userPreferencesIdentityConfigured = capability !== "user-preferences" || mode !== "mutating" || (typeof config.E2E_USER_EMAIL === "string" && config.E2E_USER_EMAIL.trim().length > 0);
  checks.usersIdentityConfigured = capability !== "users" || mode !== "mutating" || (typeof config.E2E_USER_EMAIL === "string" && config.E2E_USER_EMAIL.trim().length > 0);
  checks.permissionsIdentityConfigured = capability !== "permissions" || mode !== "mutating" || (typeof config.E2E_USER_EMAIL === "string" && config.E2E_USER_EMAIL.trim().length > 0);
  checks.permissionsQaEndpointExact = capability !== "permissions" || mode !== "mutating" || isExactQaApiTarget(config.GERIT_API_BASE_URL);
  checks.usersApprovalIdValid = capability !== "users" || mode !== "mutating" || isValidUsersQaMutationApproval(config.E2E_USERS_QA_MUTATION_APPROVAL);
  checks.usersQaEndpointExact = capability !== "users" || mode !== "mutating" || isExactQaApiTarget(config.GERIT_API_BASE_URL);
  const normalizedChangedFiles = Array.isArray(git.changedFiles)
    ? git.changedFiles.map((file) => String(file).replaceAll("\\", "/"))
    : [];
  const codexConfigChanged = normalizedChangedFiles.includes(PRESERVED_OPERATOR_CONFIG_PATH);
  checks.preservedCodexConfigSnapshot = preservedCodexConfigSha256 === null || preservedCodexConfigSha256 === undefined
    ? !codexConfigChanged
    : matchesPreservedCodexConfigSha256(preservedCodexConfigSha256, git.codexConfigSha256);
  const scopedClientVisualChanges = capability === "clients" && mode === "read-only" && normalizedChangedFiles.length > 0 &&
    normalizedChangedFiles.every((file) => CLIENT_E2E_WORKING_FILES.has(file));
  const scopedTeamsVisualChanges = capability === "teams" && mode === "read-only" && mockedVisual && normalizedChangedFiles.length > 0 &&
    normalizedChangedFiles.every((file) => TEAMS_VISUAL_WORKING_FILES.has(file));
  const scopedDesignSystemVisualChanges = mode === "read-only" && readOnlyVisual && normalizedChangedFiles.length > 0 &&
    normalizedChangedFiles.every((file) => DESIGN_SYSTEM_COMPLETION_ONLY_FILES.has(file)
      ? capability === "design-system-completion"
      : DESIGN_SYSTEM_VISUAL_WORKING_FILES.has(file));
  const scopedActionsMutationChanges = capability === "actions" && mode === "mutating" && normalizedChangedFiles.length > 0 &&
    normalizedChangedFiles.every((file) => ACTIONS_WORKING_FILES.has(file));
  const scopedResourcesMutationChanges = capability === "resources" && mode === "mutating" && normalizedChangedFiles.length > 0 &&
    normalizedChangedFiles.every((file) => RESOURCES_WORKING_FILES.has(file));
  const equipmentChangedFiles = normalizedChangedFiles.filter((file) => file !== PRESERVED_OPERATOR_CONFIG_PATH);
  const scopedEquipmentsMutationChanges = capability === "equipments" && mode === "mutating" && equipmentChangedFiles.length > 0 &&
    equipmentChangedFiles.every((file) => EQUIPMENTS_WORKING_FILES.has(file)) &&
    (!codexConfigChanged || checks.preservedCodexConfigSnapshot);
  const preservedCodexConfigMutationChanges = capability === "equipments" && mode === "mutating" && codexConfigChanged &&
    checks.preservedCodexConfigSnapshot && equipmentChangedFiles.every((file) => EQUIPMENTS_WORKING_FILES.has(file));
  const parameterizationChangedFiles = normalizedChangedFiles.filter((file) => file !== PRESERVED_OPERATOR_CONFIG_PATH);
  const scopedParameterizationMutationChanges = PARAMETERIZATION_CAPABILITIES.has(capability) && mode === "mutating" &&
    normalizedChangedFiles.length > 0 && parameterizationChangedFiles.every((file) => PARAMETERIZATION_WORKING_FILES.has(file)) &&
    (!codexConfigChanged || checks.preservedCodexConfigSnapshot);
  const scopedPermissionsMutationChanges = capability === "permissions" && mode === "mutating" && normalizedChangedFiles.length > 0 && normalizedChangedFiles.every((file) => PERMISSIONS_MUTATING_WORKING_FILES.has(file));
  const scopedAuthorizationMutationChanges = ["teams", "user-preferences", "users"].includes(capability) && mode === "mutating" && normalizedChangedFiles.length > 0 &&
    normalizedChangedFiles.every((file) => (capability === "users" ? USERS_MUTATING_WORKING_FILES : MUTATING_AUTHORIZATION_WORKING_FILES).has(file));
  const preservedWorkingTreeSnapshot = preservedWorkingTreeSha256 !== null && isValidSha256(preservedWorkingTreeSha256) && matchesPreservedCodexConfigSha256(preservedWorkingTreeSha256, getWorkingTreeSnapshotSha256());
  checks.workingTreePreserved = !git.dirty || scopedClientVisualChanges || scopedTeamsVisualChanges || scopedDesignSystemVisualChanges || scopedActionsMutationChanges || scopedResourcesMutationChanges || scopedEquipmentsMutationChanges || preservedCodexConfigMutationChanges || scopedParameterizationMutationChanges || scopedPermissionsMutationChanges || scopedAuthorizationMutationChanges || preservedWorkingTreeSnapshot;
  const parameterizationManifestPath = resolve(repoRoot, `.e2e-debug/${capability}-journey/cleanup-manifest.json`);
  const parameterizationManifest = PARAMETERIZATION_CAPABILITIES.has(capability) && mode === "mutating" ? await readParameterizationCleanupState(parameterizationManifestPath, capability) : { status: "clear" };
  checks.parameterizationCleanupManifestClear = parameterizationCleanupRecovery || parameterizationManifest.status === "clear";
  checks.parameterizationCleanupManifestRecoverable = parameterizationCleanupRecovery
    ? parameterizationManifest.status === "pending" && parameterizationManifest.manifest?.records.length === 1 && parameterizationManifest.manifest.records[0]?.status === "pending"
    : true;
  const equipmentTypesManifestPath = resolve(repoRoot, ".e2e-debug/equipment-types-journey/cleanup-manifest.json");
  if (capability === "equipment-types" && mode === "mutating" && fileExists(equipmentTypesManifestPath)) {
    try {
      const manifest = JSON.parse(await readText(equipmentTypesManifestPath));
      checks.equipmentTypesCleanupManifestClear = manifest?.schemaVersion === 1 && manifest.status === "verified" &&
        Array.isArray(manifest.records) && manifest.records.every((record) => record?.status === "verified" &&
          (record.id === null
            ? record.createHttp === 409 && record.noRecordConfirmed === true
            : Number.isSafeInteger(record.id) && record.id > 0 && record.deleteAttempted === true && record.deleteHttp === 200 && record.followUpReadHttp === 410));
    } catch { checks.equipmentTypesCleanupManifestClear = false; }
  } else checks.equipmentTypesCleanupManifestClear = true;
  const rolesManifestPath = resolve(repoRoot, ".e2e-debug/roles-journey/cleanup-manifest.json");
  if (capability === "roles" && mode === "mutating" && fileExists(rolesManifestPath)) {
    const manifestState = await readRolesCleanupState(rolesManifestPath);
    checks.rolesCleanupManifestClear = rolesCleanupRecovery || manifestState.status === "clear";
    checks.rolesCleanupManifestRecoverable = rolesCleanupRecovery ? manifestState.status === "pending" && Boolean(manifestState.manifest?.records.some((record) => record.status === "pending")) : true;
  } else {
    checks.rolesCleanupManifestClear = true;
    checks.rolesCleanupManifestRecoverable = !rolesCleanupRecovery;
  }
  const actionsManifestPath = resolve(repoRoot, ".e2e-debug/actions-journey/cleanup-manifest.json");
  if (capability === "actions" && mode === "mutating" && fileExists(actionsManifestPath)) {
    const manifestState = await readActionsCleanupState(actionsManifestPath);
    checks.actionsCleanupManifestClear = actionsCleanupRecovery || manifestState.status === "clear";
    checks.actionsCleanupManifestRecoverable = actionsCleanupRecovery
      ? manifestState.status === "pending" && Boolean(manifestState.manifest?.records.some((record) => record.status === "pending"))
      : true;
  } else {
    checks.actionsCleanupManifestClear = true;
    checks.actionsCleanupManifestRecoverable = !actionsCleanupRecovery;
  }
  const resourcesManifestPath = resolve(repoRoot, ".e2e-debug/resources-journey/cleanup-manifest.json");
  if (capability === "resources" && mode === "mutating" && fileExists(resourcesManifestPath)) {
    const manifestState = await readResourcesCleanupState(resourcesManifestPath);
    checks.resourcesCleanupManifestClear = resourcesCleanupRecovery || manifestState.status === "clear";
    checks.resourcesCleanupManifestRecoverable = resourcesCleanupRecovery ? manifestState.status === "pending" && Boolean(manifestState.manifest?.records.some((record) => record.status === "pending")) : true;
  } else {
    checks.resourcesCleanupManifestClear = true;
    checks.resourcesCleanupManifestRecoverable = !resourcesCleanupRecovery;
  }
  if (capability === "equipments" && mode === "mutating") {
    const equipmentManifest = await readEquipmentsCleanupManifest(resolve(repoRoot, ".e2e-debug/equipments-journey/cleanup-manifest.json"));
    checks.equipmentsCleanupManifestClear = equipmentsCleanupRecovery || equipmentManifest.status === "clear";
    const pending = equipmentManifest.manifest?.records.filter((record) => record.status === "pending") ?? [];
    checks.equipmentsCleanupManifestRecoverable = equipmentsCleanupRecovery && equipmentManifest.status === "pending" && pending.length === 1 &&
      pending.every((record) => record.executionId === equipmentManifest.manifest?.executionId && Number.isSafeInteger(record.id) && record.id > 0 && record.deleteAttempted === false && record.name === `E2E-EQUIP-${record.executionId}`) &&
      equipmentManifest.manifest?.records.every((record) => record.status === "verified" || pending.includes(record));
  } else checks.equipmentsCleanupManifestClear = true;
  if (!checks.equipmentsCleanupManifestRecoverable) checks.equipmentsCleanupManifestRecoverable = !equipmentsCleanupRecovery;
  checks.localBaseUrl = config.E2E_BASE_URL === policy.localE2EOrigin;
  let apiOrigin = "";
  try { apiOrigin = new URL(config.GERIT_API_BASE_URL || "").origin; } catch {}
  checks.qaApiOrigin = apiOrigin === policy.apiOrigin;
  checks.credentialsConfigured = !requiresCredentials || Boolean(config.E2E_USER_EMAIL && config.E2E_USER_PASSWORD);
  checks.capabilityAllowed = CAPABILITIES.includes(capability);

  const selectedSpec = readOnlyVisual
    ? capability === "clients" ? "client-address-read-only-journey.spec.ts" : capability === "users" ? "users-form-header-journey.spec.ts" : "design-system-read-only-visual-journey.spec.ts"
    : mockedVisual && capability === "teams"
      ? "teams-form-mocked-journey.spec.ts"
      : capability + "-journey.spec.ts";
  const spec = resolve(repoRoot, "tests", "e2e", selectedSpec);
  checks.canonicalSpec = checks.capabilityAllowed && fileExists(spec);
  if (readOnlyVisual) {
    const specText = checks.canonicalSpec ? await readText(spec) : "";
    checks.readOnlyMutationGuard = checks.canonicalSpec && (capability === "clients"
      ? hasReadOnlyClientAddressPlan(specText)
      : capability === "users"
        ? hasUsersHeaderReadOnlyVisualPlan(specText)
        : DESIGN_SYSTEM_VISUAL_CAPABILITIES.has(capability) && hasDesignSystemReadOnlyVisualPlan(specText));
    checks.cleanupPlan = checks.readOnlyMutationGuard;
  } else if (mockedVisual && capability === "teams" && checks.canonicalSpec) {
    checks.cleanupPlan = hasTeamsMockedVisualPlan(await readText(spec));
  } else if (capability === "teams" && mode === "mutating" && checks.canonicalSpec) {
    checks.cleanupPlan = hasTeamsCleanupPlan(await readText(spec));
  } else if (capability === "permissions" && mode === "mutating" && checks.canonicalSpec) {
    checks.cleanupPlan = hasPermissionsCleanupPlan(await readText(spec));
  } else if (capability === "user-preferences" && mode === "mutating" && checks.canonicalSpec) {
    checks.cleanupPlan = hasUserPreferencesCleanupPlan(await readText(spec));
  } else if (capability === "users" && mode === "mutating" && checks.canonicalSpec) {
    const authorizationPath = resolve(repoRoot, "tests/users/users-e2e-authorization.ts");
    checks.cleanupPlan = fileExists(authorizationPath) && hasUsersCleanupPlan(await readText(spec), await readText(authorizationPath));
  } else if (capability === "actions" && mode === "mutating" && checks.canonicalSpec) {
    const text = await readText(spec);
    const cleanupPath = resolve(scriptDir, "actions-cleanup.mjs");
    const cleanupText = fileExists(cleanupPath) ? await readText(cleanupPath) : "";
    checks.cleanupPlan = text.includes("beginActionsCreate") && text.includes("registerOwnedAction") &&
      text.includes("cleanupOwnedActions") && text.includes("finally") &&
      cleanupText.includes("deleteAttempted") && cleanupText.includes("followUpReadHttp") &&
      cleanupText.includes("createdBy") && cleanupText.includes("reconcileActionsCreate") &&
      cleanupText.includes("reconcileActionsConflict");
  } else if (capability === "roles" && mode === "mutating" && checks.canonicalSpec) {
    const text = await readText(spec);
    const cleanupPath = resolve(scriptDir, "roles-cleanup.mjs");
    const cleanupText = fileExists(cleanupPath) ? await readText(cleanupPath) : "";
    checks.cleanupPlan = text.includes("beginRolesCreate") && text.includes("registerOwnedRole") && text.includes("cleanupOwnedRoles") && text.includes("finally") && cleanupText.includes("deleteAttempted") && cleanupText.includes("followUpReadHttp");
  } else if (capability === "resources" && mode === "mutating" && checks.canonicalSpec) {
    const text = await readText(spec);
    const cleanupPath = resolve(scriptDir, "resources-cleanup.mjs");
    const cleanupText = fileExists(cleanupPath) ? await readText(cleanupPath) : "";
    checks.cleanupPlan = text.includes("beginResourcesCreate") && text.includes("beginResourcesBulkUpload") && text.includes("registerOwnedResource") && text.includes("registerOwnedBulkResource") && text.includes("cleanupOwnedResources") && text.includes("finally") && cleanupText.includes("deleteAttempted") && cleanupText.includes("followUpReadHttp") && cleanupText.includes("createdBy");
  } else if (capability === "equipment-types" && checks.canonicalSpec) {
    const cleanupModule = resolve(scriptDir, "equipment-types-cleanup.mjs");
    checks.cleanupPlan = fileExists(cleanupModule) && hasEquipmentTypesCleanupPlan(await readText(spec), await readText(cleanupModule));
  } else if (capability === "equipments" && mode === "mutating" && checks.canonicalSpec) {
    const cleanupModule = resolve(scriptDir, "equipments-cleanup.mjs");
    checks.cleanupPlan = fileExists(cleanupModule) && hasEquipmentsCleanupPlan(await readText(spec), await readText(cleanupModule));
  } else if (PARAMETERIZATION_CAPABILITIES.has(capability) && mode === "mutating" && checks.canonicalSpec) {
    const helper = resolve(repoRoot, "tests/e2e/helpers/parameterization-journey.ts");
    const cleanup = resolve(scriptDir, "parameterization-cleanup.mjs");
    const specText = await readText(spec);
    const helperText = fileExists(helper) ? await readText(helper) : "";
    const cleanupText = fileExists(cleanup) ? await readText(cleanup) : "";
    checks.cleanupPlan = specText.includes(`defineParameterizationJourney("${capability}")`) &&
      ["beginParameterizationCreate", "registerParameterizationCreate", "cleanupParameterizationRecord", "reconcileParameterizationCreate", "cleanup recovery", "finally"].every((item) => helperText.includes(item)) &&
      ["deleteAttempted", "followUpReadHttp", "tenantId", "marker"].every((item) => cleanupText.includes(item));
  } else if (capability === "clients" && checks.canonicalSpec) {
    checks.cleanupPlan = hasClientsCleanupPlan(await readText(spec));
  } else {
    checks.cleanupPlan = checks.canonicalSpec;
  }
  checks.portAvailable = await portAvailable();
  checks.buildCurrent = stage === "prepare" ? "will-refresh" : await buildCurrent();

  const technicalPass = Object.entries(checks)
    .filter(([key]) => !(key === "buildCurrent" && stage === "prepare"))
    .every(([, passed]) => passed === true);
  const authorization = mode === "read-only"
    ? (policy.readOnlySmokeAuthorized ? "READ_ONLY_AUTHORIZED" : "MUTATING_AUTHORIZATION_PENDING")
    : (mutatingApproved && policy.mutatingApprovalRequiredPerRun &&
      (MUTATING_QA_CAPABILITIES.includes(capability) && ((capability === "equipment-types" && checks.equipmentTypesCleanupManifestClear) || (capability === "equipments" && equipmentsMutationApproved && checks.equipmentsIdentityConfigured && (equipmentsCleanupRecovery ? checks.equipmentsCleanupManifestRecoverable : checks.equipmentsCleanupManifestClear) && checks.cleanupPlan) || (PARAMETERIZATION_CAPABILITIES.has(capability) && parameterizationMutationApproved && checks.parameterizationIdentityConfigured && checks.parameterizationQaEndpointExact && (parameterizationCleanupRecovery ? checks.parameterizationCleanupManifestRecoverable : checks.parameterizationCleanupManifestClear) && checks.cleanupPlan) || (capability === "actions" && actionsMutationApproved && checks.actionsIdentityConfigured && (actionsCleanupRecovery ? checks.actionsCleanupManifestRecoverable : checks.actionsCleanupManifestClear)) || (capability === "clients" && clientMutationApproved) || (capability === "roles" && rolesMutationApproved && checks.rolesIdentityConfigured && (rolesCleanupRecovery ? checks.rolesCleanupManifestRecoverable : checks.rolesCleanupManifestClear)) || (capability === "resources" && resourcesMutationApproved && checks.resourcesIdentityConfigured && (resourcesCleanupRecovery ? checks.resourcesCleanupManifestRecoverable : checks.resourcesCleanupManifestClear)) || (capability === "teams" && teamsMutationApproved && checks.teamsIdentityConfigured && checks.cleanupPlan) || (capability === "user-preferences" && userPreferencesMutationApproved && checks.userPreferencesIdentityConfigured && checks.cleanupPlan) || (capability === "users" && usersMutationApproved && checks.usersIdentityConfigured && checks.usersApprovalIdValid && checks.usersQaEndpointExact && checks.cleanupPlan) || (capability === "permissions" && permissionsMutationApproved && checks.permissionsIdentityConfigured && checks.permissionsQaEndpointExact && checks.cleanupPlan)))
      ? "MUTATING_AUTHORIZATION_CONFIRMED"
      : "MUTATING_AUTHORIZATION_PENDING");
  return {
    pass: technicalPass && (authorization === "READ_ONLY_AUTHORIZED" || authorization === "MUTATING_AUTHORIZATION_CONFIRMED"),
    status: technicalPass ? "PRECHECK_CONFIG_PASS" : "PREFLIGHT_BLOCKED",
    authorization,
    capability,
    mode,
    checks,
    git: {
      branch: git.branch,
      worktreeCount: git.worktreeCount,
      workingTreeDirty: git.dirty,
      headSha: git.headSha,
      changedFiles: git.changedFiles || [],
      codexConfigSha256: git.codexConfigSha256 || null,
    },
  };
}

function parseArgs(args) {
  const result = { capability: "", mode: "mutating", stage: "execution", mutatingApproved: false, actionsMutationApproved: false, teamsMutationApproved: false, userPreferencesMutationApproved: false, usersMutationApproved: false, permissionsMutationApproved: false, equipmentsMutationApproved: false, parameterizationMutationApproved: false, parameterizationCleanupRecovery: false, equipmentsCleanupRecovery: false, actionsCleanupRecovery: false, rolesMutationApproved: false, rolesCleanupRecovery: false, resourcesMutationApproved: false, resourcesCleanupRecovery: false, preservedCodexConfigSha256: null, preservedWorkingTreeSha256: null, readOnlyVisual: false };
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--mode") result.mode = args[++i] || "";
    else if (args[i] === "--stage") result.stage = args[++i] || "";
    else if (args[i] === "--mutating-approved") result.mutatingApproved = true;
    else if (args[i] === MUTATING_QA_APPROVAL_OPTIONS.actions) result.actionsMutationApproved = true;
    else if (args[i] === MUTATING_QA_APPROVAL_OPTIONS.teams) result.teamsMutationApproved = true;
    else if (args[i] === MUTATING_QA_APPROVAL_OPTIONS["user-preferences"]) result.userPreferencesMutationApproved = true;
    else if (args[i] === MUTATING_QA_APPROVAL_OPTIONS.users) result.usersMutationApproved = true;
    else if (args[i] === MUTATING_QA_APPROVAL_OPTIONS.permissions) result.permissionsMutationApproved = true;
    else if (args[i] === MUTATING_QA_APPROVAL_OPTIONS.equipments) result.equipmentsMutationApproved = true;
    else if (PARAMETERIZATION_CAPABILITIES.has(result.capability) && args[i] === MUTATING_QA_APPROVAL_OPTIONS[result.capability]) result.parameterizationMutationApproved = true;
    else if (args[i] === "--parameterization-cleanup-recovery") result.parameterizationCleanupRecovery = true;
    else if (args[i] === "--equipments-cleanup-recovery") result.equipmentsCleanupRecovery = true;
    else if (args[i] === "--preserve-codex-config-sha256") result.preservedCodexConfigSha256 = args[++i] || "";
    else if (args[i] === "--preserve-working-tree-sha256") result.preservedWorkingTreeSha256 = args[++i] || "";
    else if (args[i] === "--actions-cleanup-recovery") result.actionsCleanupRecovery = true;
    else if (args[i] === MUTATING_QA_APPROVAL_OPTIONS.roles) result.rolesMutationApproved = true;
    else if (args[i] === "--roles-cleanup-recovery") result.rolesCleanupRecovery = true;
    else if (args[i] === MUTATING_QA_APPROVAL_OPTIONS.resources) result.resourcesMutationApproved = true;
    else if (args[i] === "--resources-cleanup-recovery") result.resourcesCleanupRecovery = true;
    else if (args[i] === "--read-only-visual") result.readOnlyVisual = true;
    else if (args[i].startsWith("--")) throw new Error("Unknown preflight option.");
    else if (result.capability) throw new Error("Select exactly one E2E capability.");
    else result.capability = args[i];
  }
  if (!["read-only", "mutating"].includes(result.mode)) throw new Error("Mode must be read-only or mutating.");
  if (!["prepare", "execution"].includes(result.stage)) throw new Error("Stage must be prepare or execution.");
  if (result.actionsMutationApproved && (result.capability !== "actions" || result.mode !== "mutating" || !result.mutatingApproved)) throw new Error("Actions QA approval requires Actions mutating mode and --mutating-approved.");
  if (result.actionsCleanupRecovery && (!result.actionsMutationApproved || result.capability !== "actions" || result.mode !== "mutating")) throw new Error("Actions cleanup recovery requires Actions mutation approvals and mutating mode.");
  if (result.teamsMutationApproved && (result.capability !== "teams" || result.mode !== "mutating" || !result.mutatingApproved)) throw new Error("Teams QA approval requires Teams mutating mode and --mutating-approved.");
  if (result.userPreferencesMutationApproved && (result.capability !== "user-preferences" || result.mode !== "mutating" || !result.mutatingApproved)) throw new Error("UserPreferences QA approval requires UserPreferences mutating mode and --mutating-approved.");
  if (result.usersMutationApproved && (result.capability !== "users" || result.mode !== "mutating" || !result.mutatingApproved)) throw new Error("Users QA approval requires Users mutating mode and --mutating-approved.");
  if (result.permissionsMutationApproved && (result.capability !== "permissions" || result.mode !== "mutating" || !result.mutatingApproved)) throw new Error("Permissions QA approval requires Permissions mutating mode and --mutating-approved.");
  if (result.equipmentsMutationApproved && (result.capability !== "equipments" || result.mode !== "mutating" || !result.mutatingApproved)) throw new Error("Equipments QA approval requires Equipments mutating mode and --mutating-approved.");
  if (result.parameterizationMutationApproved && (!PARAMETERIZATION_CAPABILITIES.has(result.capability) || result.mode !== "mutating" || !result.mutatingApproved)) throw new Error("Parameterization QA approval requires its mutating mode and --mutating-approved.");
  if (result.parameterizationCleanupRecovery && (!result.parameterizationMutationApproved || !result.mutatingApproved || !PARAMETERIZATION_CAPABILITIES.has(result.capability))) throw new Error("Parameterization cleanup recovery requires dedicated mutating approvals.");
  if (result.equipmentsCleanupRecovery && (!result.equipmentsMutationApproved || result.capability !== "equipments" || result.mode !== "mutating")) throw new Error("Equipments cleanup recovery requires Equipments mutation approvals and mutating mode.");
  if (result.preservedCodexConfigSha256 !== null && (!isValidSha256(result.preservedCodexConfigSha256) || result.mode !== "mutating" || !result.mutatingApproved || !(result.capability === "equipments" && result.equipmentsMutationApproved || PARAMETERIZATION_CAPABILITIES.has(result.capability) && result.parameterizationMutationApproved))) {
    throw new Error("Preserving the operator Codex config requires a valid SHA-256 and dedicated mutating approvals.");
  }
  if (result.rolesMutationApproved && (result.capability !== "roles" || result.mode !== "mutating" || !result.mutatingApproved)) throw new Error("Roles QA approval requires Roles mutating mode and --mutating-approved.");
  if (result.rolesCleanupRecovery && (!result.rolesMutationApproved || result.capability !== "roles" || result.mode !== "mutating")) throw new Error("Roles cleanup recovery requires Roles mutation approvals and mutating mode.");
  if (result.resourcesMutationApproved && (result.capability !== "resources" || result.mode !== "mutating" || !result.mutatingApproved)) throw new Error("Resources QA approval requires Resources mutating mode and --mutating-approved.");
  if (result.resourcesCleanupRecovery && (!result.resourcesMutationApproved || result.capability !== "resources" || result.mode !== "mutating")) throw new Error("Resources cleanup recovery requires Resources mutation approvals and mutating mode.");
  if (result.readOnlyVisual && ((result.capability !== "clients" && !DESIGN_SYSTEM_VISUAL_CAPABILITIES.has(result.capability)) || result.mode !== "read-only" || result.mutatingApproved)) {
    throw new Error("Read-only visual preflight requires one explicitly supported capability without mutation approval.");
  }
  return result;
}

export async function loadConfig() {
  const localFile = resolve(repoRoot, ".env.e2e.local");
  const fromFile = existsSync(localFile) ? parseEnvFile(await readFile(localFile, "utf8")) : {};
  delete fromFile.E2E_USERS_QA_MUTATION_APPROVAL;
  return {
    ...fromFile,
    ...Object.fromEntries(["E2E_BASE_URL", "GERIT_API_BASE_URL", "E2E_USER_EMAIL", "E2E_USER_PASSWORD", "E2E_USERS_QA_MUTATION_APPROVAL"]
      .filter((key) => process.env[key] !== undefined && process.env[key] !== "")
      .map((key) => [key, process.env[key]])),
  };
}

async function selfTest() {
  const validGit = {
    root: expectedRepo,
    branch: "feature/equipment-types-crud",
    worktreeCount: 2,
    worktrees: [
      `worktree ${expectedRepo}\nHEAD ${"a".repeat(40)}\nbranch refs/heads/feature/equipment-types-crud`,
      "worktree C:/git/VianaHub.Global.Gerit.Web-client-address-layout\nHEAD " + "b".repeat(40) + "\nbranch refs/heads/feature/client-address-form-layout",
    ],
    headSha: "a".repeat(40),
    dirty: false,
    changedFiles: [],
  };
  const validConfig = {
    E2E_BASE_URL: policy.localE2EOrigin,
    GERIT_API_BASE_URL: policy.apiOrigin,
    E2E_USER_EMAIL: "configured",
    E2E_USER_PASSWORD: "configured",
  };
  const common = {
    capability: "equipment-types",
    mode: "mutating",
    mutatingApproved: true,
    platform: "win32",
    git: validGit,
    config: validConfig,
    portAvailable: async () => true,
    buildCurrent: async () => true,
    fileExists: (path) => !path.endsWith("cleanup-manifest.json"),
    readText: async (path) => path.endsWith("equipment-types-cleanup.mjs") ? await readFile(resolve(scriptDir, "equipment-types-cleanup.mjs"), "utf8") : "beginEquipmentTypesCreate registerOwnedEquipmentType cleanupOwnedEquipmentTypes finally createAttempted deleteAttempted followUpReadHttp",
  };
  const gitWithBranch = (branch) => ({
    ...validGit,
    branch,
    worktrees: [validGit.worktrees[0].replace(`refs/heads/${validGit.branch}`, `refs/heads/${branch}`), validGit.worktrees[1]],
  });
  const pass = await evaluatePreflight(common);
  assert.equal(pass.status, "PRECHECK_CONFIG_PASS");
  assert.equal(pass.authorization, "MUTATING_AUTHORIZATION_CONFIRMED");
  const hotfixBranch = await evaluatePreflight({
    ...common,
    git: gitWithBranch("hotfix/equipment-types-form-design"),
  });
  assert.equal(hotfixBranch.status, "PRECHECK_CONFIG_PASS");
  assert.equal(hotfixBranch.git.branch, "hotfix/equipment-types-form-design");
  const currentFeatureBranch = await evaluatePreflight({ ...common, git: gitWithBranch("feature/equipment-types-actions-standardization") });
  assert.equal(currentFeatureBranch.status, "PRECHECK_CONFIG_PASS");
  const arbitraryEquipmentBranch = await evaluatePreflight({ ...common, git: gitWithBranch("feature/equipment-types-other") });
  assert.equal(arbitraryEquipmentBranch.git.branch, "feature/equipment-types-other");
  assert.equal(arbitraryEquipmentBranch.authorization, "MUTATING_AUTHORIZATION_CONFIRMED");
  const wrongUrl = await evaluatePreflight({ ...common, config: { ...validConfig, E2E_BASE_URL: "http://localhost:3000" } });
  assert.equal(wrongUrl.status, "PREFLIGHT_BLOCKED");
  const unknown = await evaluatePreflight({ ...common, capability: "unknown" });
  assert.equal(unknown.checks.capabilityAllowed, false);
  const otherCapability = await evaluatePreflight({ ...common, capability: "users", git: { ...validGit, branch: "feature/users-crud" } });
  assert.equal(otherCapability.checks.capabilityAllowed, true);
  assert.equal(otherCapability.checks.canonicalSpec, true);
  const noCredentials = await evaluatePreflight({ ...common, config: { ...validConfig, E2E_USER_PASSWORD: "" } });
  assert.equal(noCredentials.checks.credentialsConfigured, false);
  const pending = await evaluatePreflight({ ...common, mutatingApproved: false });
  assert.equal(pending.authorization, "MUTATING_AUTHORIZATION_PENDING");
  const occupiedPort = await evaluatePreflight({ ...common, portAvailable: async () => false });
  assert.equal(occupiedPort.checks.portAvailable, false);
  const unsafeWorkingTree = await evaluatePreflight({
    ...common,
    capability: "clients",
    mode: "read-only",
    git: { ...gitWithBranch("feature/client-crud-v1"), dirty: true, changedFiles: [".env.e2e.local"] },
  });
  assert.equal(unsafeWorkingTree.status, "PREFLIGHT_BLOCKED");
  assert.equal(unsafeWorkingTree.checks.workingTreePreserved, false);
  const staleBuild = await evaluatePreflight({ ...common, buildCurrent: async () => false });
  assert.equal(staleBuild.checks.buildCurrent, false);
  const clientSpec = await readFile(resolve(repoRoot, "tests/e2e/clients-journey.spec.ts"), "utf8");
  const clientBase = {
    ...common,
    capability: "clients",
    git: gitWithBranch("feature/client-crud-v1"),
    stage: "prepare",
    buildCurrent: async () => true,
    fileExists: (path) => path.endsWith("clients-journey.spec.ts"),
    readText: async () => clientSpec,
  };
  const authorizedRefactorBranch = await evaluatePreflight({
    ...clientBase,
    mode: "read-only",
    mutatingApproved: false,
    clientMutationApproved: false,
    git: gitWithBranch("refactor/global-spa-ux-foundations"),
  });
  assert.equal(authorizedRefactorBranch.status, "PRECHECK_CONFIG_PASS");
  assert.equal(authorizedRefactorBranch.git.branch, "refactor/global-spa-ux-foundations");
  assert.equal(authorizedRefactorBranch.authorization, "READ_ONLY_AUTHORIZED");
  const clientNoOptIn = await evaluatePreflight({ ...clientBase, mutatingApproved: true, clientMutationApproved: false });
  assert.equal(clientNoOptIn.checks.canonicalSpec, true);
  assert.equal(clientNoOptIn.checks.cleanupPlan, true);
  assert.equal(clientNoOptIn.authorization, "MUTATING_AUTHORIZATION_PENDING");
  const clientNoFlag = await evaluatePreflight({ ...clientBase, mutatingApproved: false, clientMutationApproved: true });
  assert.equal(clientNoFlag.authorization, "MUTATING_AUTHORIZATION_PENDING");
  const clientApproved = await evaluatePreflight({ ...clientBase, mutatingApproved: true, clientMutationApproved: true });
  assert.equal(clientApproved.status, "PRECHECK_CONFIG_PASS");
  assert.equal(clientApproved.authorization, "MUTATING_AUTHORIZATION_CONFIRMED");
  const clientWithoutCleanup = await evaluatePreflight({ ...clientBase, readText: async () => "randomUUID DELETE finally" });
  assert.equal(clientWithoutCleanup.checks.cleanupPlan, false);
  const readOnlySpecText = await readFile(resolve(repoRoot, "tests/e2e/client-address-read-only-journey.spec.ts"), "utf8");
  const readOnlyClient = await evaluatePreflight({
    ...clientBase,
    mode: "read-only",
    mutatingApproved: false,
    readOnlyVisual: true,
    fileExists: (path) => path.endsWith("client-address-read-only-journey.spec.ts"),
    readText: async () => readOnlySpecText,
  });
  assert.equal(readOnlyClient.status, "PRECHECK_CONFIG_PASS");
  assert.equal(readOnlyClient.authorization, "READ_ONLY_AUTHORIZED");
  assert.equal(readOnlyClient.checks.readOnlyMutationGuard, true);
  const readOnlyWithoutGuard = await evaluatePreflight({
    ...clientBase,
    mode: "read-only",
    readOnlyVisual: true,
    fileExists: () => true,
    readText: async () => "no mutation guard",
  });
  assert.equal(readOnlyWithoutGuard.status, "PREFLIGHT_BLOCKED");
  assert.equal(readOnlyWithoutGuard.checks.readOnlyMutationGuard, false);
  assert.throws(() => parseArgs(["clients", "--read-only-visual"]), /explicitly supported capability/);
  const readOnly = await evaluatePreflight({ ...common, mode: "read-only", mutatingApproved: false });
  assert.equal(readOnly.authorization, "READ_ONLY_AUTHORIZED");
  const missingCleanup = await evaluatePreflight({ ...common, readText: async () => "randomUUID" });
  assert.equal(missingCleanup.checks.cleanupPlan, false);
  const actionsSpec = await readFile(resolve(repoRoot, "tests/e2e/actions-journey.spec.ts"), "utf8");
  const actionsCleanup = await readFile(resolve(scriptDir, "actions-cleanup.mjs"), "utf8");
  const actionsBase = { ...common, capability: "actions", git: gitWithBranch("feature/actions-e2e-new-files"), stage: "prepare", fileExists: (path) => !path.endsWith("cleanup-manifest.json"), readText: async (path) => path.endsWith("actions-cleanup.mjs") ? actionsCleanup : actionsSpec, readActionsCleanupState: async () => ({ status: "clear", manifest: { records: [] } }) };
  const actionsNoOptIn = await evaluatePreflight(actionsBase);
  assert.equal(actionsNoOptIn.checks.canonicalSpec, true);
  assert.equal(actionsNoOptIn.checks.cleanupPlan, true);
  assert.equal(actionsNoOptIn.authorization, "MUTATING_AUTHORIZATION_PENDING");
  const actionsApproved = await evaluatePreflight({ ...actionsBase, actionsMutationApproved: true });
  assert.equal(actionsApproved.status, "PRECHECK_CONFIG_PASS");
  assert.equal(actionsApproved.authorization, "MUTATING_AUTHORIZATION_CONFIRMED");
  const actionsRecovery = await evaluatePreflight({ ...actionsBase, actionsMutationApproved: true, actionsCleanupRecovery: true, fileExists: (path) => path.endsWith("cleanup-manifest.json"), readActionsCleanupState: async () => ({ status: "pending", manifest: { records: [{ status: "pending" }] } }) });
  assert.equal(actionsRecovery.authorization, "MUTATING_AUTHORIZATION_CONFIRMED");
  const actionsRecoveryWithoutManifest = await evaluatePreflight({ ...actionsBase, actionsMutationApproved: true, actionsCleanupRecovery: true });
  assert.equal(actionsRecoveryWithoutManifest.authorization, "MUTATING_AUTHORIZATION_PENDING");
  const actionsScopedDirtyTree = await evaluatePreflight({ ...actionsBase, actionsMutationApproved: true, git: { ...gitWithBranch("feature/actions-e2e-new-files"), dirty: true, changedFiles: ["tests/e2e/actions-journey.spec.ts", "scripts/e2e/actions-cleanup.mjs"] } });
  assert.equal(actionsScopedDirtyTree.checks.workingTreePreserved, true);
  const actionsUnrelatedDirtyTree = await evaluatePreflight({ ...actionsBase, actionsMutationApproved: true, git: { ...gitWithBranch("feature/actions-e2e-new-files"), dirty: true, changedFiles: ["AGENTS.md"] } });
  assert.equal(actionsUnrelatedDirtyTree.checks.workingTreePreserved, false);
  const authenticationReadOnly = await evaluatePreflight({
    ...common,
    capability: "authentication",
    mode: "read-only",
    mutatingApproved: false,
    git: gitWithBranch("hotfix/login-e2e-hydration"),
    stage: "prepare",
    fileExists: (path) => path.endsWith("authentication-journey.spec.ts"),
    readText: async () => await readFile(resolve(repoRoot, "tests/e2e/authentication-journey.spec.ts"), "utf8"),
  });
  assert.equal(authenticationReadOnly.status, "PRECHECK_CONFIG_PASS");
  assert.equal(authenticationReadOnly.authorization, "READ_ONLY_AUTHORIZED");
  assert.equal(authenticationReadOnly.checks.canonicalSpec, true);

  const rolesSpec = await readFile(resolve(repoRoot, "tests/e2e/roles-journey.spec.ts"), "utf8");
  const rolesCleanup = await readFile(resolve(scriptDir, "roles-cleanup.mjs"), "utf8");
  const rolesGit = gitWithBranch("feature/roles-crud");
  const rolesBase = { ...common, capability: "roles", mode: "mutating", mutatingApproved: true, git: rolesGit, stage: "prepare", fileExists: (path) => !path.endsWith("cleanup-manifest.json"), readText: async (path) => path.endsWith("roles-cleanup.mjs") ? rolesCleanup : rolesSpec, readRolesCleanupState: async () => ({ status: "clear", manifest: { records: [] } }) };
  const rolesNoOptIn = await evaluatePreflight({ ...rolesBase, rolesMutationApproved: false });
  assert.equal(rolesNoOptIn.status, "PRECHECK_CONFIG_PASS");
  assert.equal(rolesNoOptIn.authorization, "MUTATING_AUTHORIZATION_PENDING");
  const rolesApproved = await evaluatePreflight({ ...rolesBase, rolesMutationApproved: true });
  assert.equal(rolesApproved.status, "PRECHECK_CONFIG_PASS");
  assert.equal(rolesApproved.authorization, "MUTATING_AUTHORIZATION_CONFIRMED");
  const rolesRecovery = await evaluatePreflight({ ...rolesBase, rolesMutationApproved: true, rolesCleanupRecovery: true, fileExists: () => true, readRolesCleanupState: async () => ({ status: "pending", manifest: { records: [{ status: "pending" }] } }) });
  assert.equal(rolesRecovery.status, "PRECHECK_CONFIG_PASS");
  assert.equal(rolesRecovery.authorization, "MUTATING_AUTHORIZATION_CONFIRMED");
  const rolesRecoveryWithoutManifest = await evaluatePreflight({ ...rolesBase, rolesMutationApproved: true, rolesCleanupRecovery: true });
  assert.equal(rolesRecoveryWithoutManifest.authorization, "MUTATING_AUTHORIZATION_PENDING");
  assert.equal((await evaluatePreflight({ ...rolesBase, rolesMutationApproved: true, git: gitWithBranch("feature/other") })).authorization, "MUTATING_AUTHORIZATION_CONFIRMED");
  assert.equal((await evaluatePreflight({ ...rolesBase, rolesMutationApproved: true, config: { ...validConfig, E2E_USER_EMAIL: "" } })).checks.rolesIdentityConfigured, false);
  const resourcesSpec = await readFile(resolve(repoRoot, "tests/e2e/resources-journey.spec.ts"), "utf8");
  const resourcesCleanup = await readFile(resolve(scriptDir, "resources-cleanup.mjs"), "utf8");
  const resourcesBase = { ...common, capability: "resources", stage: "prepare", git: gitWithBranch("feature/resources-actions-standardization"), resourcesMutationApproved: false, readText: async (path) => path.endsWith("resources-cleanup.mjs") ? resourcesCleanup : resourcesSpec, readResourcesCleanupState: async () => ({ status: "clear", manifest: { records: [] } }) };
  const resourcesNoOptIn = await evaluatePreflight(resourcesBase);
  assert.equal(resourcesNoOptIn.status, "PRECHECK_CONFIG_PASS");
  assert.equal(resourcesNoOptIn.authorization, "MUTATING_AUTHORIZATION_PENDING");
  const resourcesApproved = await evaluatePreflight({ ...resourcesBase, resourcesMutationApproved: true });
  assert.equal(resourcesApproved.status, "PRECHECK_CONFIG_PASS");
  assert.equal(resourcesApproved.authorization, "MUTATING_AUTHORIZATION_CONFIRMED");
  assert.equal((await evaluatePreflight({ ...resourcesBase, resourcesMutationApproved: true, git: gitWithBranch("feature/resources-other") })).authorization, "MUTATING_AUTHORIZATION_CONFIRMED");
  assert.equal((await evaluatePreflight({ ...resourcesBase, config: { ...validConfig, E2E_USER_EMAIL: "" } })).checks.resourcesIdentityConfigured, false);
  const resourcesRecovery = await evaluatePreflight({ ...resourcesBase, resourcesMutationApproved: true, resourcesCleanupRecovery: true, fileExists: () => true, readResourcesCleanupState: async () => ({ status: "pending", manifest: { records: [{ status: "pending" }] } }) });
  assert.equal(resourcesRecovery.authorization, "MUTATING_AUTHORIZATION_CONFIRMED");
  const resourcesRecoveryWithoutManifest = await evaluatePreflight({ ...resourcesBase, resourcesMutationApproved: true, resourcesCleanupRecovery: true });
  assert.equal(resourcesRecoveryWithoutManifest.authorization, "MUTATING_AUTHORIZATION_PENDING");
  const resourcesScopedDirtyTree = await evaluatePreflight({ ...resourcesBase, git: { ...gitWithBranch("feature/resources-actions-standardization"), dirty: true, changedFiles: ["domains/operations/resources/resource-form-page.tsx", "tests/e2e/resources-journey.spec.ts"] } });
  assert.equal(resourcesScopedDirtyTree.checks.workingTreePreserved, true);
  const resourcesUnrelatedDirtyTree = await evaluatePreflight({ ...resourcesBase, git: { ...gitWithBranch("feature/resources-actions-standardization"), dirty: true, changedFiles: ["AGENTS.md"] } });
  assert.equal(resourcesUnrelatedDirtyTree.checks.workingTreePreserved, false);
  assert.throws(() => parseArgs(["roles", "--roles-qa-approved"]), /--mutating-approved/);
  assert.equal(parseArgs(["resources", "--mutating-approved", "--resources-qa-approved"]).resourcesMutationApproved, true);
  assert.throws(() => parseArgs(["resources", "--resources-qa-approved"]), /--mutating-approved/);
  assert.equal(parseArgs(["permissions", "--mutating-approved", MUTATING_QA_APPROVAL_OPTIONS.permissions]).permissionsMutationApproved, true);
  assert.throws(() => parseArgs(["permissions", MUTATING_QA_APPROVAL_OPTIONS.permissions]), /--mutating-approved/);
  assert.throws(() => parseArgs(["roles", "--mutating-approved", "--resources-qa-approved"]), /Resources mutating mode/);
  assert.equal(parseArgs(["roles", "--mutating-approved", "--roles-qa-approved"]).rolesMutationApproved, true);
  assert.throws(() => parseArgs(["roles", "--mutating-approved", "--roles-cleanup-recovery"]), /requires Roles mutation approvals/);
  assert.equal(parseArgs(["actions", "--mutating-approved", "--actions-qa-approved"]).actionsMutationApproved, true);
  assert.equal(parseArgs(["actions", "--mutating-approved", "--actions-qa-approved", "--actions-cleanup-recovery"]).actionsCleanupRecovery, true);
  assert.throws(() => parseArgs(["actions", "--actions-qa-approved"]), /--mutating-approved/);
  assert.throws(() => parseArgs(["roles", "--mutating-approved", "--actions-qa-approved"]), /Actions QA approval/);
  assert.throws(() => parseArgs(["actions", "--mutating-approved", "--actions-cleanup-recovery"]), /requires Actions mutation approvals/);
  console.log("E2E preflight self-tests passed.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv.includes("--self-test")) {
    await selfTest();
  } else {
    try {
      const args = parseArgs(process.argv.slice(2));
      const config = await loadConfig();
      const result = await evaluatePreflight({
        ...args,
        clientMutationApproved: process.env.E2E_CLIENT_QA_MUTATION_APPROVAL === "true",
        actionsMutationApproved: args.capability === "actions" && process.argv.includes("--actions-qa-approved"),
        actionsCleanupRecovery: args.actionsCleanupRecovery,
        rolesMutationApproved: args.capability === "roles" && process.argv.includes("--roles-qa-approved"),
        rolesCleanupRecovery: args.rolesCleanupRecovery,
        resourcesMutationApproved: args.capability === "resources" && process.argv.includes("--resources-qa-approved"),
        resourcesCleanupRecovery: args.resourcesCleanupRecovery,
        config,
        preservedWorkingTreeSha256: args.preservedWorkingTreeSha256,
      });
      process.stdout.write(JSON.stringify(result, null, 2) + "\n");
      if (result.status !== "PRECHECK_CONFIG_PASS" || result.authorization.endsWith("_PENDING")) process.exitCode = 2;
    } catch (error) {
      console.error("[E2E preflight] " + (error instanceof Error ? error.message : "preflight failed."));
      process.exitCode = 2;
    }
  }
}
