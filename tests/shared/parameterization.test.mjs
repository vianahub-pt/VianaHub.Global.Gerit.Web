import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("parameterization menu routes resolve to the four App Router pages", async () => {
  const menu = await read("../../domains/workspace/workspace-menu-config.ts");
  for (const [key, route] of [["addressTypes", "address-types"], ["statusTypes", "status-types"], ["visitStatus", "visit-status"], ["fileTypes", "file-types"]]) {
    const itemIndex = menu.indexOf(`key: "${key}"`);
    assert.ok(itemIndex >= 0);
    assert.ok(menu.slice(itemIndex, itemIndex + 180).includes(`href: "/${route}"`));
    assert.ok(await read(`../../app/(workspace)/${route}/page.tsx`));
  }
  assert.doesNotMatch(menu, /consentTypes|attachmentCategories|consent-types|attachment-categories/);
});

test("visit status resolves the VISIT code and filters by the API domain ID", async () => {
  const page = await read("../../domains/operations/parameterization/parameterization-page.tsx");
  const model = await read("../../src/domains/operations/visits/visit-models.ts");
  const utils = await read("../../src/domains/operations/visits/visit-utils.ts");
  assert.match(page, /hasPermission\("StatusDomains", "Read"\)/);
  assert.match(page, /status-domains\/\$\{Number\(item\.id\)\}/);
  assert.match(page, /item\.code === "VISIT"/);
  assert.match(page, /item\.statusDomainId === resolvedVisitDomainId/);
  assert.match(page, /StatusDomainId: visitDomainId/);
  assert.match(model, /statusDefinitionId: number/);
  assert.match(model, /statusDomainId: number/);
  assert.doesNotMatch(model, /"Scheduled"\s*\|\s*"InProgress"/);
  assert.match(utils, /candidate\.statusDefinitionId/);
});

test("parameterization CRUD uses existing grants and REST resources", async () => {
  const page = await read("../../domains/operations/parameterization/parameterization-page.tsx");
  for (const resource of ["AddressTypes", "StatusDomains", "StatusDefinitions", "FileTypes"]) assert.ok(page.includes(resource));
  for (const endpoint of ["/address-types", "/status-domains", "/status-definitions", "/file-types"]) assert.ok(page.includes(endpoint));
  for (const route of ["/address-types", "/status-types", "/visit-status", "/file-types"]) assert.ok(page.includes(`"${route}"`));
  assert.match(page, /const routes:/);
  assert.match(page, /const apiEndpoints:/);
  assert.match(page, /hasPermission\(resource, action\)/);
  assert.match(page, /can\("Update"\) && can\("Read"\)/);
  assert.match(page, /<HubGrid/);
  assert.match(page, /ConfirmDialog/);
  assert.match(page, /useToast/);
  assert.match(page, /router\.push\(`\$\{routes\[kind\]\}\/`\)/);
});
