import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const rolesJourney = read("../../tests/e2e/roles-journey.spec.ts");
const resourcesJourney = read("../../tests/e2e/resources-journey.spec.ts");
const rolesCleanup = read("../../tests/e2e/roles-cleanup.test.mjs");
const resourcesCleanup = read("../resources/resources-cleanup.test.mjs");

test("Roles and Resources preserve selectable readOnly names and serialized Locator.evaluate arguments", () => {
  for (const [name, source] of [["Roles", rolesJourney], ["Resources", resourcesJourney]]) {
    assert.match(source, /\.selectText\(\)/, name + " must keep selecting the immutable name");
    assert.match(source, /toHaveAttribute\("readonly", ""\)/, name + " must keep the name readOnly");
    assert.match(source, /evaluate\(\(element, expectedLength\).*expectedLength, marker\.length\)/, name + " must pass expected length into the browser callback");
    assert.doesNotMatch(source, /selectionEnd\s*===\s*marker\.length/);
  }
});

test("Roles retains tenant consistency and mutative cleanup guards", () => {
  assert.match(rolesJourney, /record\.tenantId !== owner\.tenantId/);
  assert.match(rolesJourney, /identityMatches/);
  assert.doesNotMatch(rolesJourney, /tenantId\s*:\s*process\.env\.[A-Z0-9_]+/);
  assert.match(rolesJourney, /E2E_ROLES_QA_MUTATION_APPROVAL !== "true"/);
  assert.match(rolesJourney, /test\.afterEach|finally\s*\{/i);
  assert.match(rolesJourney, /status !== "clear"/);
  assert.match(rolesCleanup, /Roles cleanup verifies owner, exact marker, DELETE 200 and GET 410 without retry/);
});

test("Resources retains mutative cleanup guards", () => {
  assert.match(resourcesJourney, /E2E_RESOURCES_QA_MUTATION_APPROVAL !== "true"/);
  assert.match(resourcesJourney, /test\.afterEach|finally\s*\{/i);
  assert.match(resourcesJourney, /status !== "clear"/);
  assert.match(resourcesCleanup, /Resources cleanup deletes only the owned record and verifies HTTP 410/);
});
