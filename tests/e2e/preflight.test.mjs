import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { combinePreflightResults, evaluateGenericPreflight, evaluatePreflight, matchesPreservedCodexConfigSha256 } from "../../scripts/e2e/preflight.mjs";
import { MUTATING_QA_CAPABILITIES } from "../../scripts/e2e/mutating-capabilities.mjs";
import { runCapabilityLifecycle } from "../../scripts/e2e/runner-core.mjs";

const git = {
  root: "C:\\git\\Gerit\\VianaHub.Global.Gerit.Web",
  branch: "feature/equipment-types-crud",
  worktreeCount: 2,
  headSha: "a".repeat(40),
  worktrees: [
    `worktree C:\\git\\Gerit\\VianaHub.Global.Gerit.Web\nHEAD ${"a".repeat(40)}\nbranch refs/heads/feature/equipment-types-crud`,
    `worktree C:\\git\\Gerit\\VianaHub.Global.Gerit.Web-client-address-layout\nHEAD ${"b".repeat(40)}\nbranch refs/heads/feature/client-address-form-layout`,
  ],
  dirty: false,
  changedFiles: [],
};
const config = {
  E2E_BASE_URL: "http://127.0.0.1:3100",
  GERIT_API_BASE_URL: "https://gerit-api.vianahub.pt",
  E2E_USER_EMAIL: "configured",
  E2E_USER_PASSWORD: "configured",
};
const clientsCleanupSpec = await readFile("tests/e2e/clients-journey.spec.ts", "utf8");
const designSystemReadOnlyVisualSpec = await readFile("tests/e2e/design-system-read-only-visual-journey.spec.ts", "utf8");
const usersHeaderReadOnlyVisualSpec = await readFile("tests/e2e/users-form-header-journey.spec.ts", "utf8");
const workspaceMenuConfig = await readFile("domains/workspace/workspace-menu-config.ts", "utf8");
const workspaceShell = await readFile("shared/layout/workspace-shell.tsx", "utf8");
const valid = {
  capability: "equipment-types",
  mode: "mutating",
  mutatingApproved: true,
  platform: "win32",
  git,
  config,
  portAvailable: async () => true,
  buildCurrent: async () => true,
  fileExists: (path) => !String(path).endsWith("cleanup-manifest.json"),
  readText: async (path) => String(path).endsWith("equipment-types-cleanup.mjs")
    ? await readFile("scripts/e2e/equipment-types-cleanup.mjs", "utf8")
    : String(path).endsWith("equipment-types-journey.spec.ts")
      ? await readFile("tests/e2e/equipment-types-journey.spec.ts", "utf8")
      : "finally randomUUID DELETE 410",
};
const withBranch = (branch) => ({
  ...git,
  branch,
  worktrees: [git.worktrees[0].replace(`refs/heads/${git.branch}`, `refs/heads/${branch}`), git.worktrees[1]],
});

test("generic preflight accepts main, develop and feature with published or unpublished SHAs", async () => {
  for (const [branch, sha] of [["main", "f".repeat(40)], ["develop", "e".repeat(40)], ["feature/manual-smoke", "d".repeat(40)]]) {
    const gitAtRef = { ...git, branch, headSha: sha, worktrees: [git.worktrees[0].replace("a".repeat(40), sha).replace("feature/equipment-types-crud", branch), git.worktrees[1]] };
    const result = await evaluateGenericPreflight({ mode: "read-only", platform: "win32", git: gitAtRef, config, portAvailable: async () => true, buildCurrent: async () => true, runId: "test-run" });
    assert.equal(result.pass, true, branch); assert.equal(result.git.branch, branch); assert.equal(result.git.headSha, sha); assert.equal(result.runId, "test-run");
    assert.equal("capability" in result, false);
  }
});

test("generic preflight blocks invalid host, workspace, URL, credentials, port and stale fingerprint", async () => {
  const base = { mode: "read-only", platform: "win32", git, config, portAvailable: async () => true, buildCurrent: async () => true };
  assert.equal((await evaluateGenericPreflight({ ...base, platform: "linux" })).pass, false);
  assert.equal((await evaluateGenericPreflight({ ...base, git: { ...git, root: "C:\\other" } })).pass, false);
  assert.equal((await evaluateGenericPreflight({ ...base, config: { ...config, GERIT_API_BASE_URL: "https://example.invalid" } })).pass, false);
  assert.equal((await evaluateGenericPreflight({ ...base, config: { ...config, E2E_USER_PASSWORD: "" } })).pass, false);
  assert.equal((await evaluateGenericPreflight({ ...base, portAvailable: async () => false })).pass, false);
  const dirtyStale = await evaluateGenericPreflight({ ...base, git: { ...git, dirty: true }, buildCurrent: async () => false });
  assert.equal(dirtyStale.checks.workingTreeProvenance, false); assert.equal(dirtyStale.pass, false);
});

test("prepare defers fingerprint only until the subsequent fresh build", async () => {
  const result = await evaluateGenericPreflight({ mode: "mutating", stage: "prepare", platform: "win32", git: { ...git, dirty: true }, config, portAvailable: async () => true, buildCurrent: async () => false });
  assert.equal(result.pass, true); assert.equal(result.checks.buildCurrent, "will-refresh"); assert.equal(result.checks.workingTreeProvenance, "will-refresh");
});

test("cumulative gate fails unless both generic and journey pass", async () => {
  const journeyPass = await evaluatePreflight(valid);
  const genericPass = await evaluateGenericPreflight({ mode: "mutating", platform: "win32", git, config, portAvailable: async () => true, buildCurrent: async () => true });
  assert.equal(journeyPass.pass, true);
  assert.equal(combinePreflightResults(genericPass, journeyPass).pass, true);
  assert.equal(combinePreflightResults(genericPass, { ...journeyPass, authorization: "MUTATING_AUTHORIZATION_PENDING" }).pass, false);
  assert.equal(combinePreflightResults(genericPass, { ...journeyPass, pass: false }).pass, false);
  assert.equal(combinePreflightResults({ ...genericPass, pass: false, status: "PREFLIGHT_BLOCKED" }, journeyPass).pass, false);
  assert.equal(combinePreflightResults({ ...genericPass, pass: false }, { ...journeyPass, status: "PREFLIGHT_BLOCKED" }).pass, false);
  assert.equal(combinePreflightResults(undefined, journeyPass).pass, false);
});
test("preflight accepts official local E2E configuration on a clean worktree", async () => {
  const result = await evaluatePreflight(valid);
  assert.equal(result.status, "PRECHECK_CONFIG_PASS");
  assert.equal(result.authorization, "MUTATING_AUTHORIZATION_CONFIRMED");
  assert.equal(result.git.workingTreeDirty, false);
});

test("preflight accepts only scoped dirty Client files for local mocked visual validation", async () => {
  const result = await evaluatePreflight({
    ...valid,
    capability: "clients",
    mode: "read-only",
    git: { ...withBranch("feature/client-crud-v1"), dirty: true, changedFiles: ["domains/operations/clients/clients-v1-addresses.tsx"] },
    readText: async () => clientsCleanupSpec,
  });
  assert.equal(result.status, "PRECHECK_CONFIG_PASS");
  assert.equal(result.authorization, "READ_ONLY_AUTHORIZED");
});

test("read-only visual preflight selects guarded journeys for design-system capabilities and Users", async () => {
  const capabilities = ["actions", "roles", "resources", "equipment-types", "equipments", "teams", "user-preferences", "users", "design-system-completion"];
  for (const capability of capabilities) {
    const isUsers = capability === "users";
    const selectedSpec = isUsers ? "users-form-header-journey.spec.ts" : "design-system-read-only-visual-journey.spec.ts";
    const result = await evaluatePreflight({
      ...valid,
      capability,
      mode: "read-only",
      readOnlyVisual: true,
      mutatingApproved: false,
      stage: "prepare",
      git: withBranch(isUsers ? "fix/users-form-header-standardization" : "feature/design-system-seven-visual-readonly"),
      fileExists: (candidate) => String(candidate).endsWith(selectedSpec),
      readText: async () => isUsers ? usersHeaderReadOnlyVisualSpec : designSystemReadOnlyVisualSpec,
    });
    assert.equal(result.status, "PRECHECK_CONFIG_PASS", capability);
    assert.equal(result.authorization, "READ_ONLY_AUTHORIZED", capability);
    assert.equal(result.checks.readOnlyMutationGuard, true, capability);
    assert.equal(result.checks.cleanupPlan, true, capability);
  }

  const shared = {
    ...valid,
    capability: "actions",
    mode: "read-only",
    readOnlyVisual: true,
    mutatingApproved: false,
    stage: "prepare",
    git: withBranch("feature/design-system-seven-visual-readonly"),
    fileExists: (candidate) => String(candidate).endsWith("design-system-read-only-visual-journey.spec.ts"),
    readText: async () => designSystemReadOnlyVisualSpec.replace('route.abort("blockedbyclient")', 'route.continue()'),
  };
  const weakenedGuard = await evaluatePreflight(shared);
  assert.equal(weakenedGuard.status, "PREFLIGHT_BLOCKED");
  assert.equal(weakenedGuard.checks.readOnlyMutationGuard, false);

  const scopedVisualChanges = await evaluatePreflight({
    ...shared,
    capability: "design-system-completion",
    readText: async () => designSystemReadOnlyVisualSpec,
    git: {
      ...withBranch("feature/design-system-seven-visual-readonly"),
      dirty: true,
      changedFiles: [
        "app/globals.css",
        "components/ui/button.tsx",
        "docs/design-system-visual-homologation-2026-12-02.md",
        "docs/design-system-final-certification.md",
        "docs/design-system.md",
        "shared/hub-grid/hub-grid.tsx",
        "shared/layout/hub-nav.tsx",
        "shared/layout/hub-menu.tsx",
        "shared/layout/workspace-shell.tsx",
        "shared/ui/hub-image.tsx",
        "shared/ui/button.tsx",
        "shared/ui/alert-dialog.tsx",
        "scripts/e2e/preflight.mjs",
        "scripts/e2e/capabilities.mjs",
        "scripts/e2e/run-capability.mjs",
        "tests/e2e/design-system-read-only-visual-journey.spec.ts",
        "tests/e2e/hub-image-journey.spec.ts",
        "tests/e2e/user-preferences-journey.spec.ts",
        "tests/e2e/preflight.test.mjs",
        "tests/shared/hub-grid-accessibility.test.mjs",
        "tests/shared/design-system-css.test.mjs",
        "tests/actions/roles-ui-contract.test.mjs",
        "tests/preferences/user-preferences-layout.test.mjs",
        "tests/shared/design-tokens.test.mjs",
        "tests/shared/color-token-audit.test.mjs",
        "domains/workspace/dashboard/gerit-dashboard-home.tsx",
        "domains/workspace/user-profile-menu.tsx",
        "domains/workspace/workspace-header-controls.tsx",
        "platform/auth/login-visual-panel.tsx",
        "shared/ui/hub-switch.tsx",
        "tailwind.config.js",
        "domains/identity/preferences/user-preferences-page.tsx",
        "domains/identity/preferences/use-user-preferences.ts",
        "domains/identity/preferences/user-preferences-contract.ts",
        "tests/preferences/user-preferences-contract.test.mjs",
      ],
    },
  });
  assert.equal(scopedVisualChanges.status, "PRECHECK_CONFIG_PASS", JSON.stringify(scopedVisualChanges.checks));
  assert.equal(scopedVisualChanges.checks.workingTreePreserved, true);

  const scopedVaralNavigationAndPointerChanges = await evaluatePreflight({
    ...shared,
    capability: "design-system-completion",
    readText: async () => designSystemReadOnlyVisualSpec,
    git: {
      ...withBranch("feature/design-system-varal-palette"),
      dirty: true,
      changedFiles: [
        "app/(workspace)/teamMembers/page.tsx",
        "domains/operations/index.ts",
        "domains/operations/team-members/index.ts",
        "domains/operations/team-members/team-members-page.tsx",
        "domains/workspace/workspace-menu-config.ts",
        "domains/identity/preferences/user-preferences-page.tsx",
        "domains/operations/clients/clients-v1-addresses.tsx",
        "domains/operations/clients/clients-v1-contacts.tsx",
        "shared/layout/module-placeholder.tsx",
        "tests/shared/design-system-css.test.mjs",
        "shared/ui/input.tsx",
        "shared/ui/toast.tsx",
        "tests/e2e/helpers/visual-pointer.ts",
        "playwright.config.ts",
        "tests/e2e/teams-journey.spec.ts",
        "tests/shared/hub-grid-contract.test.mjs",
        "tests/shared/workspace-header.test.mjs",
      ],
    },
  });
  assert.equal(scopedVaralNavigationAndPointerChanges.status, "PRECHECK_CONFIG_PASS", JSON.stringify(scopedVaralNavigationAndPointerChanges.checks));
  assert.equal(scopedVaralNavigationAndPointerChanges.checks.workingTreePreserved, true);
  assert.equal(scopedVaralNavigationAndPointerChanges.checks.readOnlyMutationGuard, true);
  assert.equal(scopedVaralNavigationAndPointerChanges.checks.cleanupPlan, true);

  const protectedAgentsChange = await evaluatePreflight({
    ...shared,
    capability: "design-system-completion",
    readText: async () => designSystemReadOnlyVisualSpec,
    git: {
      ...withBranch("feature/design-system-varal-palette"),
      dirty: true,
      changedFiles: ["tests/e2e/helpers/visual-pointer.ts", "AGENTS.md"],
    },
  });
  assert.equal(protectedAgentsChange.status, "PREFLIGHT_BLOCKED");
  assert.equal(protectedAgentsChange.checks.workingTreePreserved, false);
  assert.equal(protectedAgentsChange.checks.readOnlyMutationGuard, true);

  const unrelatedVaralScopeChange = await evaluatePreflight({
    ...shared,
    capability: "design-system-completion",
    readText: async () => designSystemReadOnlyVisualSpec,
    git: {
      ...withBranch("feature/design-system-varal-palette"),
      dirty: true,
      changedFiles: ["tests/e2e/helpers/visual-pointer.ts", "app/api/unrelated-route/route.ts"],
    },
  });
  assert.equal(unrelatedVaralScopeChange.status, "PREFLIGHT_BLOCKED");
  assert.equal(unrelatedVaralScopeChange.checks.workingTreePreserved, false);
  assert.equal(unrelatedVaralScopeChange.checks.readOnlyMutationGuard, true);

  const scopedNextConfigChange = await evaluatePreflight({
    ...shared,
    capability: "design-system-completion",
    readText: async () => designSystemReadOnlyVisualSpec,
    git: { ...withBranch("feature/design-system-seven-visual-readonly"), dirty: true, changedFiles: ["next.config.mjs", "tests/e2e/design-system-read-only-visual-journey.spec.ts"] },
  });
  assert.equal(scopedNextConfigChange.status, "PRECHECK_CONFIG_PASS");
  assert.equal(scopedNextConfigChange.checks.workingTreePreserved, true);

  const nextConfigOutsideCompletionScope = await evaluatePreflight({
    ...shared,
    capability: "users",
    readText: async () => designSystemReadOnlyVisualSpec,
    git: { ...withBranch("feature/design-system-seven-visual-readonly"), dirty: true, changedFiles: ["next.config.mjs", "tests/e2e/design-system-read-only-visual-journey.spec.ts"] },
  });
  assert.equal(nextConfigOutsideCompletionScope.status, "PREFLIGHT_BLOCKED");
  assert.equal(nextConfigOutsideCompletionScope.checks.workingTreePreserved, false);

  const preferencesFixOutsideCompletionScope = await evaluatePreflight({
    ...shared,
    capability: "users",
    readText: async () => designSystemReadOnlyVisualSpec,
    git: { ...withBranch("feature/design-system-seven-visual-readonly"), dirty: true, changedFiles: ["domains/identity/preferences/use-user-preferences.ts", "tests/preferences/user-preferences-contract.test.mjs", "tests/e2e/design-system-read-only-visual-journey.spec.ts"] },
  });
  assert.equal(preferencesFixOutsideCompletionScope.status, "PREFLIGHT_BLOCKED");
  assert.equal(preferencesFixOutsideCompletionScope.checks.workingTreePreserved, false);

  const unrelatedDirtyTree = await evaluatePreflight({
    ...shared,
    readText: async () => designSystemReadOnlyVisualSpec,
    git: { ...withBranch("feature/design-system-seven-visual-readonly"), dirty: true, changedFiles: [".env.e2e.example"] },
  });
  assert.equal(unrelatedDirtyTree.status, "PREFLIGHT_BLOCKED");
  assert.equal(unrelatedDirtyTree.checks.workingTreePreserved, false);

  const unsupported = await evaluatePreflight({
    ...shared,
    capability: "authentication",
    readText: async () => designSystemReadOnlyVisualSpec,
  });
  assert.equal(unsupported.status, "PREFLIGHT_BLOCKED");
  assert.equal(unsupported.checks.readOnlyMutationGuard, false);
});

test("Users header read-only visual preflight accepts only its scoped form and guard spec", async () => {
  const result = await evaluatePreflight({
    ...valid,
    capability: "users",
    mode: "read-only",
    readOnlyVisual: true,
    mutatingApproved: false,
    stage: "prepare",
    git: {
      ...withBranch("fix/users-form-header-standardization"),
      dirty: true,
      changedFiles: ["domains/operations/users/user-form-page.tsx", "tests/e2e/users-form-header-journey.spec.ts"],
    },
    fileExists: (candidate) => String(candidate).endsWith("users-form-header-journey.spec.ts"),
    readText: async () => usersHeaderReadOnlyVisualSpec,
  });
  assert.equal(result.status, "PRECHECK_CONFIG_PASS");
  assert.equal(result.authorization, "READ_ONLY_AUTHORIZED");
  assert.equal(result.checks.readOnlyMutationGuard, true);
  assert.equal(result.checks.workingTreePreserved, true);

  const weakenedGuard = await evaluatePreflight({
    ...valid,
    capability: "users",
    mode: "read-only",
    readOnlyVisual: true,
    mutatingApproved: false,
    stage: "prepare",
    git: { ...withBranch("fix/users-form-header-standardization"), dirty: false },
    fileExists: (candidate) => String(candidate).endsWith("users-form-header-journey.spec.ts"),
    readText: async () => usersHeaderReadOnlyVisualSpec.replaceAll('route.abort("blockedbyclient")', "route.continue()"),
  });
  assert.equal(weakenedGuard.status, "PREFLIGHT_BLOCKED");
  assert.equal(weakenedGuard.checks.readOnlyMutationGuard, false);
});

test("visual matrix rejects uncaptured combinations instead of waiving unsupported surfaces", () => {
  assert.match(designSystemReadOnlyVisualSpec, /uncaptured,\s*"all selected combinations must pass"/);
  assert.doesNotMatch(designSystemReadOnlyVisualSpec, /team-members-list|knownExternalBlocker/);
});

test("visual captures dismiss the expected blocked-theme toast and sanitize the Clients detail heading", () => {
  assert.match(designSystemReadOnlyVisualSpec, /read-only preference write failure must be dismissed before screenshot capture/);
  assert.match(designSystemReadOnlyVisualSpec, /blockedPreferenceWritesAfter > blockedPreferenceWritesBefore/);
  assert.match(designSystemReadOnlyVisualSpec, /toastClose\.evaluate\(\(button\) => \(button as HTMLButtonElement\)\.click\(\)\)/);
  assert.match(designSystemReadOnlyVisualSpec, /clientTitle\.textContent = "Cliente de teste"/);
  assert.match(designSystemReadOnlyVisualSpec, /client detail heading replaced with a synthetic label/);
  assert.match(designSystemReadOnlyVisualSpec, /await expect\(toastCloses\)\.toHaveCount\(0\)/);
});

test("UserPreferences read-only visual journey follows its configured sidebar entry and authenticated API read", () => {
  assert.match(workspaceMenuConfig, /key: "preferences"[\s\S]*?href: "\/preferences"/);
  assert.ok(workspaceShell.includes('import { useWorkspaceMenuConfig } from "@/domains/workspace/workspace-menu-config"'));
  assert.ok(workspaceShell.includes("const menuSections = useWorkspaceMenuConfig()"));
  assert.ok(workspaceShell.includes("<HubMenu"));
  assert.ok(designSystemReadOnlyVisualSpec.includes('"user-preferences": { href: "/preferences/"'));
  assert.ok(designSystemReadOnlyVisualSpec.includes('const sidebar = page.getByTestId("desktop-sidebar")'));
  assert.ok(designSystemReadOnlyVisualSpec.includes('reads.some((read) => read.path.startsWith(safePath(activeSurface.apiPath)) && read.status === 200)'));
  assert.ok(designSystemReadOnlyVisualSpec.includes("async function navigateThroughSidebar(page: Page, reads: SafeRequest[], activeSurface"));
  assert.equal(designSystemReadOnlyVisualSpec.includes('const profileMenu = page.getByTestId("user-profile-menu-root")'), false);
  assert.equal(designSystemReadOnlyVisualSpec.includes("page.goto(surface.href)"), false);
});


test("visual sidebar navigation restores the desktop viewport after mobile captures", async () => {
  const spec = await readFile("tests/e2e/design-system-read-only-visual-journey.spec.ts", "utf8");
  const start = spec.indexOf("async function navigateThroughSidebar(");
  const end = spec.indexOf("async function applyCaptureTheme(", start);
  assert.ok(start >= 0 && end > start);
  const navigation = spec.slice(start, end);
  const reset = navigation.indexOf("page.setViewportSize({ width: 1440, height: 900 })");
  const desktopSidebar = navigation.indexOf('page.getByTestId("desktop-sidebar")');
  assert.ok(reset >= 0 && desktopSidebar > reset, "desktop navigation must reset the viewport before reading the desktop sidebar");
});
test("visual navigation reuses the loaded route when consecutive surfaces share the same page", async () => {
  const spec = await readFile("tests/e2e/design-system-read-only-visual-journey.spec.ts", "utf8");
  const start = spec.indexOf("async function navigateThroughSidebar(");
  const end = spec.indexOf("async function applyCaptureTheme(", start);
  assert.ok(start >= 0 && end > start);
  const navigation = spec.slice(start, end);
  const currentPath = navigation.indexOf("const currentPath = new URL(page.url()).pathname");
  const sameRoute = navigation.indexOf("if (currentPath === targetPath)");
  const pageRequest = navigation.indexOf("const pageResponse = page.waitForResponse");
  assert.ok(currentPath >= 0 && sameRoute > currentPath && pageRequest > sameRoute);
  assert.ok(navigation.slice(sameRoute, pageRequest).includes("reads.some((read) => read.path.startsWith(safePath(activeSurface.apiPath)) && read.status === 200)"));
});
test("visual capture preserves components while sanitizing sensitive values and using real theme controls", async () => {
  const spec = await readFile("tests/e2e/design-system-read-only-visual-journey.spec.ts", "utf8");
  assert.match(spec, /async function sanitizeCaptureData\(page: Page, activeCapability: ApplicationCapability, activeSurface: VisualSurface\)/);
  assert.match(spec, /async function assertCaptureSafety\(page: Page, activeSurface: VisualSurface = surface, activeCapability: ApplicationCapability = capability\)/);
  assert.match(spec, /await assertCaptureSafety\(page, activeSurface, activeCapability\)/);
  assert.match(spec, /profile\.textContent = "DV"/);
  assert.match(spec, /example\.test/);
  assert.match(spec, /Registo de teste/);
  assert.match(spec, /input:not\(\[type=hidden\]\):not\(\[type=password\]\):not\(\[type=file\]\)/);
  assert.match(spec, /document\.fonts\.ready/);
  assert.match(spec, /image\.decode\(\)/);
  assert.match(spec, /page\.getByTestId\("theme-toggle"\)\.click\(\)/);
  assert.doesNotMatch(spec, /classList\.toggle\("dark"/);
  assert.doesNotMatch(spec, /table tbody td, table tbody th \{ color: transparent/);
  assert.match(spec, /main \[role=combobox\]/);
  assert.doesNotMatch(spec, /mask: \[/);
  assert.match(spec, /captureEvidence\.push\(\{/);
  assert.match(spec, /createHash\("sha256"\)/);
  assert.match(spec, /resolution: \{ width: pngWidth, height: pngHeight \}/);
  assert.match(spec, /readiness: \{ surfaceVisible: true, fontsReady: true, imagesDecoded: true, themeApplied: actualTheme \}/);
  assert.match(spec, /protectedElements:/);
  assert.match(spec, /captureEvidence,/);
});

test("Varal navigation uses surface-specific tokens and opens collapsed sections without tooltips", async () => {
  const menu = await readFile("shared/layout/hub-menu.tsx", "utf8");
  const shell = await readFile("shared/layout/workspace-shell.tsx", "utf8");
  const styles = await readFile("app/globals.css", "utf8");
  const profile = await readFile("domains/workspace/user-profile-menu.tsx", "utf8");
  assert.match(menu, /text-sidebar-muted-foreground[\s\S]*?onMouseEnter=/);
  assert.match(menu, /onFocus=\{/);
  assert.match(menu, /event\.key === "ArrowRight"/);
  assert.match(menu, /tooltip=\{floating \? undefined : item\.label\}/);
  assert.match(menu, /bg-sidebar-submenu/);
  assert.match(shell, /onMouseLeave=\{/);
  assert.match(shell, /event\.key !== "Escape"/);
  assert.match(shell, /document\.getElementById\(`desktop-sidebar-/);
  assert.match(shell, /hover:bg-sidebar-accent/);
  assert.doesNotMatch(shell, /hover:bg-secondary/);
  assert.doesNotMatch(styles, /\[data-testid="hub-nav-root"\] \.text-(?:muted-)?foreground/);
  assert.match(profile, /data-testid="user-profile-name"/);
  assert.match(profile, /data-testid="user-profile-email"/);
});
test("read-only visual report lists only screenshots successfully written by capture", () => {
  const captureStart = designSystemReadOnlyVisualSpec.indexOf("async function capture(");
  const reportStart = designSystemReadOnlyVisualSpec.indexOf("const report = {");
  const reportEnd = designSystemReadOnlyVisualSpec.indexOf('await writeFile(resolve(directory, "read-only-visual-report.json")');
  assert.ok(captureStart >= 0 && reportStart > captureStart && reportEnd > reportStart);
  const captureBlock = designSystemReadOnlyVisualSpec.slice(captureStart, reportStart);
  const reportBlock = designSystemReadOnlyVisualSpec.slice(reportStart, reportEnd);
  const writeIndex = captureBlock.indexOf("await page.screenshot(");
  const manifestIndex = captureBlock.indexOf("capturedScreenshots.push(fileName)");
  assert.ok(writeIndex >= 0 && manifestIndex > writeIndex, "manifest entry must be recorded only after the screenshot write succeeds");
  assert.ok(captureBlock.includes('const screenshotPath = resolve(directory, fileName)'));
  assert.match(reportBlock, /matrix, captures: captureEvidence, interactions, accessibility, integrity, contactSheets, failures/);
  assert.equal(reportBlock.includes("flatMap"), false, "report must not synthesize screenshot filenames");
});
test("Actions preflight requires the canonical cleanup journey and both explicit mutation approvals", async () => {
  const spec = await readFile("tests/e2e/actions-journey.spec.ts", "utf8");
  const cleanup = await readFile("scripts/e2e/actions-cleanup.mjs", "utf8");
  const actionsBase = {
    ...valid,
    capability: "actions",
    git: { ...git, branch: "feature/actions-e2e-new-files", worktrees: [git.worktrees[0].replace("feature/equipment-types-crud", "feature/actions-e2e-new-files"), ...git.worktrees.slice(1)] },
    actionsMutationApproved: false,
    readText: async (path) => String(path).endsWith("actions-cleanup.mjs") ? cleanup : spec,
  };
  const noOptIn = await evaluatePreflight(actionsBase);
  assert.equal(noOptIn.checks.canonicalSpec, true);
  assert.equal(noOptIn.checks.cleanupPlan, true);
  assert.equal(noOptIn.authorization, "MUTATING_AUTHORIZATION_PENDING");
  const approved = await evaluatePreflight({ ...actionsBase, actionsMutationApproved: true });
  assert.equal(approved.status, "PRECHECK_CONFIG_PASS");
  assert.equal(approved.authorization, "MUTATING_AUTHORIZATION_CONFIRMED");
  assert.equal(approved.checks.actionsIdentityConfigured, true);
  const missingJourney = await evaluatePreflight({ ...actionsBase, fileExists: (path) => !String(path).endsWith("actions-journey.spec.ts") });
  assert.equal(missingJourney.checks.canonicalSpec, false);
  assert.equal(missingJourney.status, "PREFLIGHT_BLOCKED");
  const unsafeDirtyTree = await evaluatePreflight({ ...actionsBase, actionsMutationApproved: true, git: { ...actionsBase.git, dirty: true, changedFiles: [".env.e2e.local"] } });
  assert.equal(unsafeDirtyTree.checks.workingTreePreserved, false);
});

test("EquipmentTypes preflight blocks a persistent cleanup manifest with unresolved records", async () => {
  const result = await evaluatePreflight({
    ...valid,
    fileExists: (path) => String(path).includes("equipment-types-journey") && String(path).endsWith("cleanup-manifest.json"),
    readText: async (path) => String(path).endsWith("cleanup-manifest.json")
      ? JSON.stringify({ schemaVersion: 1, status: "pending", records: [{ id: null, status: "pending" }] })
      : String(path).endsWith("equipment-types-cleanup.mjs")
        ? await readFile("scripts/e2e/equipment-types-cleanup.mjs", "utf8")
        : await readFile("tests/e2e/equipment-types-journey.spec.ts", "utf8"),
  });
  assert.equal(result.checks.equipmentTypesCleanupManifestClear, false);
  assert.equal(result.authorization, "MUTATING_AUTHORIZATION_PENDING");
  assert.equal(result.status, "PREFLIGHT_BLOCKED");
});
test("EquipmentTypes preflight rejects a verified manifest without DELETE and follow-up GET proof", async () => {
  const result = await evaluatePreflight({
    ...valid,
    fileExists: (path) => String(path).endsWith("cleanup-manifest.json"),
    readText: async (path) => String(path).endsWith("cleanup-manifest.json")
      ? JSON.stringify({ schemaVersion: 1, status: "verified", records: [{ id: 77, name: "synthetic", status: "verified", deleteAttempted: false, followUpReadHttp: 410 }] })
      : String(path).endsWith("equipment-types-cleanup.mjs")
        ? await readFile("scripts/e2e/equipment-types-cleanup.mjs", "utf8")
        : await readFile("tests/e2e/equipment-types-journey.spec.ts", "utf8"),
  });
  assert.equal(result.checks.equipmentTypesCleanupManifestClear, false);
  assert.equal(result.authorization, "MUTATING_AUTHORIZATION_PENDING");
  assert.equal(result.status, "PREFLIGHT_BLOCKED");
});

test("journey authorization does not depend on EquipmentTypes branch names", async () => {
  for (const branch of ["feature/equipment-types-crud", "hotfix/equipment-types-form-design", "feature/equipment-types-actions-standardization"]) {
    const result = await evaluatePreflight({ ...valid, git: withBranch(branch) });
    assert.equal(result.status, "PRECHECK_CONFIG_PASS", branch);
    assert.equal(result.git.branch, branch);
    assert.equal(result.authorization, "MUTATING_AUTHORIZATION_CONFIRMED", branch);
  }
  const arbitrary = await evaluatePreflight({ ...valid, git: withBranch("feature/equipment-types-other") });
  assert.equal(arbitrary.git.branch, "feature/equipment-types-other");
  assert.equal(arbitrary.authorization, "MUTATING_AUTHORIZATION_CONFIRMED");
});

test("preflight blocks wrong local URL, unknown capability, missing credentials and stale build", async () => {
  assert.equal((await evaluatePreflight({ ...valid, config: { ...config, E2E_BASE_URL: "http://localhost:3000" } })).status, "PREFLIGHT_BLOCKED");
  assert.equal((await evaluatePreflight({ ...valid, capability: "unknown" })).checks.capabilityAllowed, false);
  assert.equal((await evaluatePreflight({ ...valid, config: { ...config, E2E_USER_PASSWORD: "" } })).checks.credentialsConfigured, false);
  assert.equal((await evaluatePreflight({ ...valid, buildCurrent: async () => false })).checks.buildCurrent, false);
});

test("preflight allows separate worktrees but blocks an unregistered checkout, wrong branch, SHA or workspace", async () => {
  assert.equal((await evaluatePreflight({ ...valid, config: { ...config, GERIT_API_BASE_URL: "https://example.invalid" } })).checks.qaApiOrigin, false);
  assert.equal((await evaluatePreflight({ ...valid, git: { ...git, branch: "develop" } })).git.branch, "develop");
  assert.equal((await evaluatePreflight({ ...valid, git: { ...git, root: "C:\\other" } })).checks.workspace, false);
  assert.equal((await evaluatePreflight(valid)).checks.activeWorktreeRegistered, true);
  assert.equal((await evaluatePreflight({ ...valid, git: { ...git, worktreeCount: 1 } })).status, "PRECHECK_CONFIG_PASS");
  assert.equal((await evaluatePreflight({ ...valid, git: { ...git, worktrees: [git.worktrees[1]] } })).checks.activeWorktreeRegistered, false);
  assert.equal((await evaluatePreflight({ ...valid, git: { ...git, headSha: "invalid" } })).checks.headShaValid, false);
  assert.equal((await evaluatePreflight({ ...valid, git: { ...git, worktrees: [git.worktrees[0].replace("HEAD " + "a".repeat(40), "HEAD " + "c".repeat(40)), git.worktrees[1]] } })).checks.activeWorktreeRegistered, false);
});

test("preflight blocks missing spec, missing cleanup plan, and an occupied port", async () => {
  assert.equal((await evaluatePreflight({ ...valid, fileExists: () => false })).checks.canonicalSpec, false);
  assert.equal((await evaluatePreflight({ ...valid, readText: async () => "randomUUID" })).checks.cleanupPlan, false);
  assert.equal((await evaluatePreflight({ ...valid, portAvailable: async () => false })).checks.portAvailable, false);
});

test("preflight blocks when another E2E run owns the shared port", async () => {
  const result = await evaluatePreflight({ ...valid, portAvailable: async () => false });
  assert.equal(result.status, "PREFLIGHT_BLOCKED");
  assert.equal(result.checks.portAvailable, false);
});

test("journey guards block dirty files outside selected scope while generic provenance verifies build fingerprint", async () => {
  const result = await evaluatePreflight({
    ...valid,
    capability: "clients",
    mode: "read-only",
    git: { ...withBranch("feature/client-crud-v1"), dirty: true, changedFiles: [".env.e2e.local"] },
    readText: async () => clientsCleanupSpec,
  });
  assert.equal(result.status, "PREFLIGHT_BLOCKED");
  assert.equal(result.checks.workingTreePreserved, false);
});

test("Equipments preflight preserves only the exact operator Codex config snapshot and still rejects unexpected changes", async () => {
  const spec = await readFile("tests/e2e/equipments-journey.spec.ts", "utf8");
  const cleanup = await readFile("scripts/e2e/equipments-cleanup.mjs", "utf8");
  const configSha256 = "c".repeat(64);
  const base = {
    ...valid,
    capability: "equipments",
    equipmentsMutationApproved: true,
    stage: "prepare",
    preservedCodexConfigSha256: configSha256,
    git: { ...git, dirty: true, changedFiles: [".codex/config.toml"], codexConfigSha256: configSha256 },
    readText: async (path) => String(path).endsWith("equipments-cleanup.mjs") ? cleanup : spec,
  };
  const preserved = await evaluatePreflight(base);
  assert.equal(preserved.checks.preservedCodexConfigSnapshot, true);
  assert.equal(preserved.checks.workingTreePreserved, true);
  assert.equal(preserved.status, "PRECHECK_CONFIG_PASS");

  const changedConfig = await evaluatePreflight({ ...base, git: { ...base.git, codexConfigSha256: "d".repeat(64) } });
  assert.equal(changedConfig.checks.preservedCodexConfigSnapshot, false);
  assert.equal(changedConfig.checks.workingTreePreserved, false);
  assert.equal(changedConfig.status, "PREFLIGHT_BLOCKED");

  const unexpectedFile = await evaluatePreflight({ ...base, git: { ...base.git, changedFiles: [".codex/config.toml", "AGENTS.md"] } });
  assert.equal(unexpectedFile.checks.preservedCodexConfigSnapshot, true);
  assert.equal(unexpectedFile.checks.workingTreePreserved, false);
  assert.equal(unexpectedFile.status, "PREFLIGHT_BLOCKED");

  const unapprovedConfig = await evaluatePreflight({ ...base, preservedCodexConfigSha256: null });
  assert.equal(unapprovedConfig.checks.workingTreePreserved, false);
  assert.equal(matchesPreservedCodexConfigSha256(configSha256, configSha256), true);
  assert.equal(matchesPreservedCodexConfigSha256(configSha256, "d".repeat(64)), false);
  assert.equal(matchesPreservedCodexConfigSha256("invalid", configSha256), false);
});

test("mutating capability contracts authorize only explicit per-capability QA opt-ins", async () => {
  assert.deepEqual(new Set(MUTATING_QA_CAPABILITIES), new Set(["actions", "clients", "equipment-types", "equipments", "address-types", "status-domains", "status-definitions", "file-types", "permissions", "resources", "roles", "teams", "user-preferences", "users"]));
  const specs = {
    teams: await readFile("tests/e2e/teams-journey.spec.ts", "utf8"),
    "user-preferences": await readFile("tests/e2e/user-preferences-journey.spec.ts", "utf8"),
    users: await readFile("tests/e2e/users-journey.spec.ts", "utf8"),
    permissions: await readFile("tests/e2e/permissions-journey.spec.ts", "utf8"),
  };
  const usersAuthorization = await readFile("tests/users/users-e2e-authorization.ts", "utf8");
  const approvals = { teamsMutationApproved: false, userPreferencesMutationApproved: false, usersMutationApproved: false, permissionsMutationApproved: false };
  const options = {
    teams: { teamsMutationApproved: true },
    "user-preferences": { userPreferencesMutationApproved: true },
    users: { usersMutationApproved: true, config: { ...config, E2E_USERS_QA_MUTATION_APPROVAL: "11111111-1111-4111-8111-111111111111" } },
    permissions: { permissionsMutationApproved: true },
  };
  for (const capability of ["teams", "user-preferences", "users", "permissions"]) {
    const common = {
      ...valid, capability, mutatingApproved: true, stage: "prepare",
      config: { ...config, E2E_USERS_QA_MUTATION_APPROVAL: "11111111-1111-4111-8111-111111111111" },
      readText: async (path) => {
        if (String(path).endsWith("users-e2e-authorization.ts")) return usersAuthorization;
        for (const [slug, specText] of Object.entries(specs)) if (String(path).endsWith(slug + "-journey.spec.ts")) return specText;
        return "missing fixture";
      },
    };
    const pending = await evaluatePreflight({ ...common, ...approvals });
    assert.equal(pending.authorization, "MUTATING_AUTHORIZATION_PENDING", capability);
    const approved = await evaluatePreflight({ ...common, ...options[capability] });
    assert.equal(approved.status, "PRECHECK_CONFIG_PASS", capability);
    assert.equal(approved.authorization, "MUTATING_AUTHORIZATION_CONFIRMED", capability);
    assert.equal(approved.checks.cleanupPlan, true, capability);
  }
  const permissionsDirtyWithVisualSpec = await evaluatePreflight({
    ...valid,
    capability: "permissions",
    mode: "mutating",
    mutatingApproved: true,
    permissionsMutationApproved: true,
    git: { ...git, dirty: true, changedFiles: ["tests/e2e/design-system-read-only-visual-journey.spec.ts"] },
    readText: async () => specs.permissions,
  });
  assert.equal(permissionsDirtyWithVisualSpec.checks.workingTreePreserved, true);
  assert.equal(permissionsDirtyWithVisualSpec.checks.cleanupPlan, true);
  const permissionsSharedUiChanges = await evaluatePreflight({
    ...valid, capability: "permissions", mode: "mutating", mutatingApproved: true, permissionsMutationApproved: true,
    git: { ...git, dirty: true, changedFiles: ["domains/operations/permissions/permissions-page.tsx", "shared/hub-grid/hub-grid.tsx", "shared/ui/hub-switch.tsx", "tests/shared/hub-grid-contract.test.mjs", "tests/shared/hub-grid-accessibility.test.mjs"] },
    readText: async () => specs.permissions,
  });
  assert.equal(permissionsSharedUiChanges.checks.workingTreePreserved, true);
  assert.equal(permissionsSharedUiChanges.checks.cleanupPlan, true);
  const permissionsDirtyWithUnrelatedFile = await evaluatePreflight({
    ...valid,
    capability: "permissions",
    mode: "mutating",
    mutatingApproved: true,
    permissionsMutationApproved: true,
    git: { ...git, dirty: true, changedFiles: ["app/api/unrelated/route.ts"] },
    readText: async () => specs.permissions,
  });
  assert.equal(permissionsDirtyWithUnrelatedFile.checks.workingTreePreserved, false);
  const permissionsWithoutFinallyRestore = await evaluatePreflight({
    ...valid,
    capability: "permissions",
    mode: "mutating",
    mutatingApproved: true,
    permissionsMutationApproved: true,
    stage: "prepare",
    readText: async () => specs.permissions.replace('api(page, "DELETE", grantPath)', 'throw new Error("cleanup restoration removed")'),
  });
  assert.equal(permissionsWithoutFinallyRestore.checks.cleanupPlan, false);
  assert.equal(permissionsWithoutFinallyRestore.authorization, "MUTATING_AUTHORIZATION_PENDING");
  const visualCaptureFiles = [
    "tests/e2e/design-system-read-only-visual-journey.spec.ts",
    "scripts/e2e/preflight.mjs",
    "tests/e2e/preflight.test.mjs",
  ];
  const userPreferencesVisualDirtyTree = await evaluatePreflight({
    ...valid,
    capability: "user-preferences",
    mode: "mutating",
    mutatingApproved: true,
    userPreferencesMutationApproved: true,
    git: { ...git, dirty: true, changedFiles: visualCaptureFiles },
    readText: async (path) => String(path).endsWith("user-preferences-journey.spec.ts") ? specs["user-preferences"] : "fixture unavailable",
  });
  assert.equal(userPreferencesVisualDirtyTree.checks.workingTreePreserved, true);
  const userPreferencesUnrelatedDirtyTree = await evaluatePreflight({
    ...valid,
    capability: "user-preferences",
    mode: "mutating",
    mutatingApproved: true,
    userPreferencesMutationApproved: true,
    git: { ...git, dirty: true, changedFiles: [...visualCaptureFiles, "package.json"] },
    readText: async (path) => String(path).endsWith("user-preferences-journey.spec.ts") ? specs["user-preferences"] : "fixture unavailable",
  });
  assert.equal(userPreferencesUnrelatedDirtyTree.checks.workingTreePreserved, false);
  const usersImplementationFiles = [
    "domains/operations/users/user-permissions-contract.ts",
    "domains/operations/users/user-permissions-panel.tsx",
    "locales/en-US/common.json",
    "locales/es-ES/common.json",
    "locales/pt-BR/common.json",
    "locales/pt-PT/common.json",
    "shared/hub-grid/hub-grid.tsx",
    "tests/shared/hub-grid-contract.test.mjs",
    "tests/users/user-permissions-contract.test.mjs",
    "tests/users/users-e2e-cleanup.test.mjs",
    "tests/users/users-e2e-cleanup.ts",
    "domains/operations/users/user-form-page.tsx",
    "domains/operations/users/users-contract.ts",
    "domains/operations/users/users-format.ts",
    "domains/operations/users/users-page.tsx",
    "scripts/e2e/preflight.mjs",
    "tests/e2e/preflight.test.mjs",
    "tests/e2e/users-journey.spec.ts",
    "tests/e2e/users-self-password.spec.ts",
    "tests/users/users-contract.test.mjs",
  ];
  const usersScopedDirtyTree = await evaluatePreflight({
    ...valid,
    capability: "users",
    mode: "mutating",
    mutatingApproved: true,
    usersMutationApproved: true,
    config: { ...config, E2E_USERS_QA_MUTATION_APPROVAL: "11111111-1111-4111-8111-111111111111" },
    git: { ...git, dirty: true, changedFiles: usersImplementationFiles },
    readText: async (path) => String(path).endsWith("users-e2e-authorization.ts") ? usersAuthorization : specs.users,
  });
  assert.equal(usersScopedDirtyTree.checks.workingTreePreserved, true);
  const usersUnrelatedDirtyTree = await evaluatePreflight({
    ...valid,
    capability: "users",
    mode: "mutating",
    mutatingApproved: true,
    usersMutationApproved: true,
    config: { ...config, E2E_USERS_QA_MUTATION_APPROVAL: "11111111-1111-4111-8111-111111111111" },
    git: { ...git, dirty: true, changedFiles: [...usersImplementationFiles, "app/api/unrelated/route.ts"] },
    readText: async (path) => String(path).endsWith("users-e2e-authorization.ts") ? usersAuthorization : specs.users,
  });
  assert.equal(usersUnrelatedDirtyTree.checks.workingTreePreserved, false);
  const usersWithoutId = await evaluatePreflight({
    ...valid, capability: "users", mutatingApproved: true, usersMutationApproved: true, stage: "prepare",
    config: { ...config }, readText: async (path) => String(path).endsWith("users-e2e-authorization.ts") ? usersAuthorization : specs.users,
  });
  assert.equal(usersWithoutId.checks.usersApprovalIdValid, false);
  assert.equal(usersWithoutId.authorization, "MUTATING_AUTHORIZATION_PENDING");
  const usersInvalidId = await evaluatePreflight({
    ...valid, capability: "users", mutatingApproved: true, usersMutationApproved: true, stage: "prepare",
    config: { ...config, E2E_USERS_QA_MUTATION_APPROVAL: "invalid" }, readText: async (path) => String(path).endsWith("users-e2e-authorization.ts") ? usersAuthorization : specs.users,
  });
  assert.equal(usersInvalidId.checks.usersApprovalIdValid, false);
  const usersWrongEndpoint = await evaluatePreflight({
    ...valid, capability: "users", mutatingApproved: true, usersMutationApproved: true, stage: "prepare",
    config: { ...config, E2E_USERS_QA_MUTATION_APPROVAL: "11111111-1111-4111-8111-111111111111", GERIT_API_BASE_URL: "https://gerit-api.vianahub.pt/v1" },
    readText: async (path) => String(path).endsWith("users-e2e-authorization.ts") ? usersAuthorization : specs.users,
  });
  assert.equal(usersWrongEndpoint.checks.usersQaEndpointExact, false);
  assert.equal(usersWrongEndpoint.authorization, "MUTATING_AUTHORIZATION_PENDING");
  const unknown = await evaluatePreflight({ ...valid, capability: "unknown", mutatingApproved: true });
  assert.equal(unknown.checks.capabilityAllowed, false);
  assert.equal(unknown.authorization, "MUTATING_AUTHORIZATION_PENDING");
});

test("parameterization preflight binds each journey to its own opt-in, manifest and exact QA target", async () => {
  for (const capability of ["address-types", "status-domains", "status-definitions", "file-types"]) {
    const options = { ...valid, capability, mutatingApproved: true, parameterizationMutationApproved: false,
      readText: async (path) => readFile(String(path), "utf8") };
    const pending = await evaluatePreflight(options);
    assert.equal(pending.authorization, "MUTATING_AUTHORIZATION_PENDING", capability);
    const approved = await evaluatePreflight({ ...options, parameterizationMutationApproved: true });
    assert.equal(approved.authorization, "MUTATING_AUTHORIZATION_CONFIRMED", capability);
    assert.equal(approved.checks.cleanupPlan, true, capability);
    assert.equal((await evaluatePreflight({ ...options, parameterizationMutationApproved: true, config: { ...config, GERIT_API_BASE_URL: "https://example.invalid" } })).authorization, "MUTATING_AUTHORIZATION_PENDING", capability);
    const dirty = await evaluatePreflight({ ...options, parameterizationMutationApproved: true,
      git: { ...git, dirty: true, changedFiles: ["domains/workspace/dashboard/gerit-dashboard-home.tsx"] } });
    assert.equal(dirty.checks.workingTreePreserved, false, capability);
    const snapshot = "b".repeat(64);
    const preserved = await evaluatePreflight({ ...options, parameterizationMutationApproved: true,
      preservedCodexConfigSha256: snapshot,
      git: { ...git, dirty: true, codexConfigSha256: snapshot, changedFiles: [".codex/config.toml", "tests/e2e/helpers/parameterization-journey.ts"] } });
    assert.equal(preserved.checks.preservedCodexConfigSnapshot, true, capability);
    assert.equal(preserved.checks.workingTreePreserved, true, capability);
    const changed = await evaluatePreflight({ ...options, parameterizationMutationApproved: true,
      preservedCodexConfigSha256: snapshot,
      git: { ...git, dirty: true, codexConfigSha256: "c".repeat(64), changedFiles: [".codex/config.toml", "tests/e2e/helpers/parameterization-journey.ts"] } });
    assert.equal(changed.checks.preservedCodexConfigSnapshot, false, capability);
    assert.equal(changed.checks.workingTreePreserved, false, capability);
    const pendingState = { status: "pending", manifest: { records: [{ status: "pending" }] } };
    const ordinaryWithPending = await evaluatePreflight({ ...options, parameterizationMutationApproved: true, readParameterizationCleanupState: async () => pendingState });
    assert.equal(ordinaryWithPending.authorization, "MUTATING_AUTHORIZATION_PENDING", capability);
    const recovery = await evaluatePreflight({ ...options, parameterizationMutationApproved: true, parameterizationCleanupRecovery: true, readParameterizationCleanupState: async () => pendingState });
    assert.equal(recovery.authorization, "MUTATING_AUTHORIZATION_CONFIRMED", capability);
    const recoveryWithoutPending = await evaluatePreflight({ ...options, parameterizationMutationApproved: true, parameterizationCleanupRecovery: true });
    assert.equal(recoveryWithoutPending.authorization, "MUTATING_AUTHORIZATION_PENDING", capability);
  }
});

test("preflight separates read-only authorization from pending mutating authorization", async () => {
  const readOnly = await evaluatePreflight({ ...valid, mode: "read-only", mutatingApproved: false });
  const pending = await evaluatePreflight({ ...valid, mutatingApproved: false });
  const otherCapability = await evaluatePreflight({
    ...valid,
    capability: "users",
    git: { ...git, branch: "feature/users-crud" },
    mutatingApproved: true,
  });
  assert.equal(readOnly.authorization, "READ_ONLY_AUTHORIZED");
  assert.equal(pending.authorization, "MUTATING_AUTHORIZATION_PENDING");
  assert.equal(otherCapability.authorization, "MUTATING_AUTHORIZATION_PENDING");
  const clientWithoutOptIn = await evaluatePreflight({
    ...valid,
    capability: "clients",
    git: withBranch("feature/client-crud-v1"),
    clientMutationApproved: false,
  });
  const clientWithoutFlag = await evaluatePreflight({
    ...valid,
    capability: "clients",
    git: withBranch("feature/client-crud-v1"),
    mutatingApproved: false,
    clientMutationApproved: true,
  });
  const clientApproved = await evaluatePreflight({
    ...valid,
    capability: "clients",
    git: withBranch("feature/client-crud-v1"),
    clientMutationApproved: true,
  });
  assert.equal(clientWithoutOptIn.authorization, "MUTATING_AUTHORIZATION_PENDING");
  assert.equal(clientWithoutFlag.authorization, "MUTATING_AUTHORIZATION_PENDING");
  assert.equal(clientApproved.authorization, "MUTATING_AUTHORIZATION_CONFIRMED");
});

test("runner blocks before build when preflight fails and still invokes cleanup", async () => {
  let cleanupCalls = 0;
  let buildCalls = 0;
  const result = await runCapabilityLifecycle({
    preflight: async () => ({ pass: false, reason: "occupied-port" }),
    prepareBuild: async () => { buildCalls += 1; return 0; },
    runPlaywright: async () => ({ code: 0 }),
    cleanup: async () => { cleanupCalls += 1; return true; },
    isPortFree: async () => true,
  });
  assert.equal(result.status, "PREFLIGHT_BLOCKED");
  assert.equal(buildCalls, 0);
  assert.equal(cleanupCalls, 1);
});

test("runner blocks Playwright when execution-phase journey guards fail after prepare passes", async () => {
  let stages = 0, playwrightCalls = 0, buildCalls = 0;
  const result = await runCapabilityLifecycle({
    preflight: async () => { stages += 1; return stages === 1 ? { pass: true } : { pass: false, reason: "journey-guards-blocked" }; },
    prepareBuild: async () => { buildCalls += 1; return 0; },
    runPlaywright: async () => { playwrightCalls += 1; return { code: 0 }; },
    cleanup: async () => true, isPortFree: async () => true,
  });
  assert.equal(result.status, "PREFLIGHT_BLOCKED");
  assert.equal(buildCalls, 1);
  assert.equal(playwrightCalls, 0);
});

test("runner fails closed when either validator throws in either phase", async () => {
  for (const failedStage of ["prepare", "execution"]) {
    let stages = 0, playwrightCalls = 0;
    const result = await runCapabilityLifecycle({
      preflight: async () => { stages += 1; if (failedStage === "prepare" || stages === 2) throw new Error("preflight validator failed"); return { pass: true }; },
      prepareBuild: async () => 0,
      runPlaywright: async () => { playwrightCalls += 1; return { code: 0 }; },
      cleanup: async () => true, isPortFree: async () => true,
    });
    assert.equal(result.status, "E2E_FAIL");
    assert.equal(playwrightCalls, 0);
  }
});
test("runner reports build failure and runs cleanup without starting Playwright", async () => {
  let cleanupCalls = 0;
  let playwrightCalls = 0;
  const result = await runCapabilityLifecycle({
    preflight: async () => ({ pass: true }),
    prepareBuild: async () => 1,
    runPlaywright: async () => { playwrightCalls += 1; return { code: 0 }; },
    cleanup: async () => { cleanupCalls += 1; return true; },
    isPortFree: async () => true,
  });
  assert.equal(result.status, "E2E_FAIL");
  assert.equal(playwrightCalls, 0);
  assert.equal(cleanupCalls, 1);
});

test("runner reports Playwright failure and verifies owned process cleanup", async () => {
  let cleanupCalls = 0;
  let portChecks = 0;
  const result = await runCapabilityLifecycle({
    preflight: async () => ({ pass: true }),
    prepareBuild: async () => 0,
    runPlaywright: async () => ({ code: 1 }),
    cleanup: async () => { cleanupCalls += 1; return true; },
    isPortFree: async () => { portChecks += 1; return true; },
  });
  assert.equal(result.status, "E2E_FAIL");
  assert.equal(cleanupCalls, 1);
  assert.equal(portChecks, 1);
});

test("runner reports E2E pass only after cleanup and a free local port", async () => {
  let cleanupCalls = 0;
  const result = await runCapabilityLifecycle({
    preflight: async () => ({ pass: true }),
    prepareBuild: async () => 0,
    runPlaywright: async () => ({ code: 0 }),
    cleanup: async () => { cleanupCalls += 1; return true; },
    isPortFree: async () => true,
  });
  assert.equal(result.status, "E2E_PASS");
  assert.equal(cleanupCalls, 1);
});

test("runner reports missing QA fixtures as incomplete, never as E2E pass", async () => {
  const result = await runCapabilityLifecycle({
    preflight: async () => ({ pass: true }),
    prepareBuild: async () => 0,
    runPlaywright: async () => ({ code: 0, incomplete: "QA_READ_ONLY_HOMOLOGATION_INCOMPLETE_FIXTURE_UNAVAILABLE" }),
    cleanup: async () => true,
    isPortFree: async () => true,
  });
  assert.equal(result.status, "E2E_INCOMPLETE");
  assert.equal(result.reason, "QA_READ_ONLY_HOMOLOGATION_INCOMPLETE_FIXTURE_UNAVAILABLE");
});
test("runner preserves Playwright failures when fixture status is incomplete", async () => {
  const result = await runCapabilityLifecycle({
    preflight: async () => ({ pass: true }),
    prepareBuild: async () => 0,
    runPlaywright: async () => ({ code: 1, incomplete: "QA_READ_ONLY_HOMOLOGATION_INCOMPLETE_FIXTURE_UNAVAILABLE" }),
    cleanup: async () => true,
    isPortFree: async () => true,
  });
  assert.equal(result.status, "E2E_FAIL");
});
test("runner reports incomplete cleanup when process cleanup or port verification fails", async () => {
  const processFailure = await runCapabilityLifecycle({
    preflight: async () => ({ pass: true }),
    prepareBuild: async () => 0,
    runPlaywright: async () => ({ code: 0 }),
    cleanup: async () => false,
    isPortFree: async () => true,
  });
  const portFailure = await runCapabilityLifecycle({
    preflight: async () => ({ pass: true }),
    prepareBuild: async () => 0,
    runPlaywright: async () => ({ code: 1 }),
    cleanup: async () => true,
    isPortFree: async () => false,
  });
  assert.equal(processFailure.status, "CLEANUP_INCOMPLETE");
  assert.equal(portFailure.status, "CLEANUP_INCOMPLETE");
});

test("Teams mocked visual mode permits only scoped local changes and requires API interception", async () => {
  const teamsSpec = await readFile("tests/e2e/teams-form-mocked-journey.spec.ts", "utf8");
  const teamsBase = {
    ...valid,
    capability: "teams",
    mode: "read-only",
    mockedVisual: true,
    mutatingApproved: false,
    git: { ...withBranch("feature/teams-crud"), dirty: true, changedFiles: ["domains/operations/teams/team-form-page.tsx", "tests/e2e/teams-form-mocked-journey.spec.ts"] },
    stage: "prepare",
    fileExists: (path) => path.endsWith("teams-form-mocked-journey.spec.ts"),
    readText: async () => teamsSpec,
  };
  const pass = await evaluatePreflight(teamsBase);
  assert.equal(pass.status, "PRECHECK_CONFIG_PASS");
  assert.equal(pass.authorization, "READ_ONLY_AUTHORIZED");
  assert.equal(pass.checks.cleanupPlan, true);
  const unsafe = await evaluatePreflight({ ...teamsBase, git: { ...teamsBase.git, changedFiles: [".env.e2e.local"] } });
  assert.equal(unsafe.status, "PREFLIGHT_BLOCKED");
  assert.equal(unsafe.checks.workingTreePreserved, false);
  const missingInterception = await evaluatePreflight({ ...teamsBase, readText: async () => "POST PUT" });
  assert.equal(missingInterception.checks.cleanupPlan, false);
});
