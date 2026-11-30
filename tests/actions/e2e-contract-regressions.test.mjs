import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const actionsJourney = read("../../tests/e2e/actions-journey.spec.ts");
const actionsLegacy = read("../../tests/e2e/actions.spec.ts");
const rolesJourney = read("../../tests/e2e/roles-journey.spec.ts");
const resourcesJourney = read("../../tests/e2e/resources-journey.spec.ts");
const actionsCleanup = read("../../tests/e2e/actions-cleanup.test.mjs");
const rolesCleanup = read("../../tests/e2e/roles-cleanup.test.mjs");
const resourcesCleanup = read("../resources/resources-cleanup.test.mjs");

test("readOnly names remain selectable and Locator.evaluate receives expected lengths explicitly", () => {
  for (const [name, source, expected] of [
    ["Actions canonical", actionsJourney, "action.name.length"],
    ["Actions legacy", actionsLegacy, "actionName.length"],
    ["Roles", rolesJourney, "marker.length"],
    ["Resources", resourcesJourney, "marker.length"],
  ]) {
    assert.match(source, /\.selectText\(\)/, `${name} must keep selecting the immutable name`);
    assert.match(source, /toHaveAttribute\("readonly", ""\)/, `${name} must keep the name readOnly`);
    assert.match(source, new RegExp(`evaluate\\(\\(element, expectedLength\\).*expectedLength, ${expected.replaceAll(".", "\\.")}\\)`), `${name} must pass the expected selection length into the browser callback`);
  }
  assert.doesNotMatch(actionsLegacy, /selectionEnd\s*===\s*actionName\.length/);
  assert.doesNotMatch(rolesJourney, /selectionEnd\s*===\s*marker\.length/);
  assert.doesNotMatch(resourcesJourney, /selectionEnd\s*===\s*marker\.length/);
});

test("Roles keeps authenticated tenant consistency checks", () => {
  assert.match(rolesJourney, /record\.tenantId !== owner\.tenantId/);
  assert.match(rolesJourney, /identityMatches/);
  assert.doesNotMatch(rolesJourney, /tenantId\s*:\s*process\.env\.[A-Z0-9_]+/);
});

test("Actions retains independent expected QA identity and tenant guards", () => {
  assert.match(actionsJourney, /E2E_ACTIONS_QA_EXPECTED_USER_ID/);
  assert.match(actionsJourney, /E2E_ACTIONS_QA_EXPECTED_TENANT_ID/);
  assert.match(actionsJourney, /authenticatedCleanupSession\.userId !== expectedUserId/);
  assert.match(actionsJourney, /authenticatedCleanupSession\.tenantId !== expectedTenantId/);
  assert.doesNotMatch(actionsJourney, /expected(?:UserId|TenantId)\s*\?\?\s*authenticatedCleanupSession/);
});

test("all real QA journeys require explicit per-capability approval and a clear cleanup manifest", () => {
  for (const [name, source, approval] of [
    ["Actions", actionsJourney, "E2E_ACTIONS_QA_MUTATION_APPROVAL"],
    ["Roles", rolesJourney, "E2E_ROLES_QA_MUTATION_APPROVAL"],
    ["Resources", resourcesJourney, "E2E_RESOURCES_QA_MUTATION_APPROVAL"],
  ]) {
    assert.match(source, /process\.env\.CI === "true"/i, `${name} must remain nonmutating in CI`);
    assert.match(source, new RegExp(`${approval} !== "true"`));
    assert.match(source, /test\.afterEach|finally\s*\{/i, `${name} must keep teardown cleanup`);
    assert.match(source, /status !== "clear"/, `${name} must block on a non-clear manifest`);
  }
  assert.match(actionsCleanup, /cleanup verifies ownership, performs one DELETE, then requires GET 410/);
  assert.match(rolesCleanup, /Roles cleanup verifies owner, exact marker, DELETE 200 and GET 410 without retry/);
  assert.match(resourcesCleanup, /Resources cleanup deletes only the owned record and verifies HTTP 410/);
});
