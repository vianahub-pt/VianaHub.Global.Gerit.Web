import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { buildEquipmentsQuery, normalizeCreatedEquipmentId, normalizeEquipmentAssociation, normalizeEquipmentDetail, normalizeEquipmentPage, normalizeEquipmentRecord, resolveEquipmentStatusDomain, toEquipmentPayload, uniqueEquipmentAssociationsById, validateEquipment } from "../../domains/operations/equipments/equipments-contract.ts";

test("Equipment list normalizer follows the summary contract without requiring optional serial data", () => {
  assert.deepEqual(normalizeEquipmentRecord({ id: 8, name: "Projector", equipmentType: "AV", isActive: true }), { id: 8, name: "Projector", equipmentType: "AV", isActive: true });
  assert.deepEqual(normalizeEquipmentRecord({ id: 8, name: "Projector", equipmentType: { id: 2, name: "AV" }, isActive: true }), { id: 8, name: "Projector", equipmentType: "AV", isActive: true });
  assert.equal(normalizeEquipmentRecord({ id: 0, name: "bad", isActive: true }), null);
  assert.equal(normalizeEquipmentPage({ items: [{}], pageNumber: 1, pageSize: 10, totalItems: 1, totalPages: 1 }), null);
  assert.deepEqual(normalizeEquipmentPage({ items: [{ id: 8, name: "Projector", equipmentType: "AV", isActive: true }], pageNumber: 1, pageSize: 10, totalItems: 1, totalPages: 1 }), { items: [{ id: 8, name: "Projector", equipmentType: "AV", isActive: true }], pageNumber: 1, pageSize: 10, totalItems: 1, totalPages: 1 });
});

test("Equipment detail and associations validate dynamic numeric catalog IDs", () => {
  assert.deepEqual(normalizeEquipmentDetail({ id: 8, name: "Projector", equipmentType: "AV", isActive: true, equipmentTypeId: 2, statusDefinitionId: 4, statusDomainId: 3, serialNumber: null }), { id: 8, name: "Projector", equipmentType: "AV", isActive: true, equipmentTypeId: 2, statusDefinitionId: 4, statusDomainId: 3, serialNumber: "", urlImage: "" });
  assert.equal(normalizeEquipmentDetail({ id: 8, name: "Projector", equipmentTypeId: "2", statusDefinitionId: 4, statusDomainId: 3, isActive: true }), null);
  assert.deepEqual(normalizeEquipmentAssociation({ id: 3, name: "EQUIPMENT", isActive: true, code: "EQUIPMENT" }), { id: 3, name: "EQUIPMENT", isActive: true, statusDomainId: undefined, code: "EQUIPMENT" });
  assert.equal(normalizeEquipmentAssociation({ id: 3, name: "Equipment", isActive: true, statusDomainId: "bad" }), null);
});

test("Equipment domain resolution deduplicates repeated IDs and refuses distinct ambiguous matches", () => {
  const repeated = [
    { id: 21, name: "Equipo", isActive: true, code: "EQUIPMENT" },
    { id: 21, name: "Equipment", isActive: true, code: "EQUIPMENT" },
  ];
  assert.equal(uniqueEquipmentAssociationsById(repeated).length, 1);
  assert.deepEqual(resolveEquipmentStatusDomain(repeated), { status: "resolved", domain: repeated[0] });
  assert.deepEqual(resolveEquipmentStatusDomain([]), { status: "missing" });
  assert.deepEqual(resolveEquipmentStatusDomain([
    { id: 21, name: "Equipment", isActive: true, code: "EQUIPMENT" },
    { id: 22, name: "Equipment", isActive: true, code: "EQUIPMENT" },
  ]), { status: "ambiguous" });
  assert.deepEqual(resolveEquipmentStatusDomain([
    { id: 21, name: "Same translated name", isActive: true, code: "EQUIPMENT" },
    { id: 22, name: "Same translated name", isActive: true, code: "OTHER" },
  ]), { status: "resolved", domain: { id: 21, name: "Same translated name", isActive: true, code: "EQUIPMENT" } });
});

test("Equipment form uses HubImage, hides internal domain, and follows approved layout", async () => {
  const source = await readFile(new URL("../../domains/operations/equipments/equipment-form-page.tsx", import.meta.url), "utf8");
  assert.match(source, /<HubImage urlImage=\{form\.urlImage\}/);
  assert.doesNotMatch(source, /equipment-url-image|equipment-status-domain-select|<HubSelect[^>]+statusDomain/);
  assert.match(source, /catalogDetail\(fetchWithAuth, "status-domains", candidate\.id\)/);
  assert.match(source, /resolveEquipmentStatusDomain\(/);
  assert.match(source, /statusDomainId !== equipmentDomain\.id/);
  assert.match(source, /equipment-operational-status-field/);
  assert.match(source, /equipment-image-field[^>]+md:col-span-2[^>]+md:col-start-5[^>]+md:row-span-3[^>]+lg:col-span-4[^>]+lg:col-start-9/);
  assert.match(source, /equipment-serial-number-field[^>]+mt-6 w-full/);
  assert.match(source, /maxLength=\{100\}/);
  assert.match(source, /checkedLabel=\{t\("equipments\.status\.active"\)\} uncheckedLabel=\{t\("equipments\.status\.inactive"\)\}/);
  assert.match(source, /Boolean\(pendingImageFile\)/);
  assert.match(source, /if \(pendingImageFile\)/);
});

test("Equipment creation and editing navigate to the refreshed list only after their successful contracts", async () => {
  const source = await readFile(new URL("../../domains/operations/equipments/equipment-form-page.tsx", import.meta.url), "utf8");
  assert.match(source, /if \(response\.status !== 201\)[\s\S]*?normalizeCreatedEquipmentId\(body\)[\s\S]*?toast\(\{ title: t\("equipments\.toasts\.successTitle"\), description: t\("equipments\.toasts\.created"\) \}\); router\.push\("\/equipments\/"\)/);
  assert.match(source, /const body = response\.status === 204 \? null : await response\.json\(\)\.catch\(\(\) => null\) as unknown/);
  assert.match(source, /if \(response\.status !== 204\) throw new Error\(errorMessage\(body, t\("equipments\.errors\.save"\)\)\);[\s\S]*?toast\(\{ title: t\("equipments\.toasts\.successTitle"\), description: t\("equipments\.toasts\.updated"\) \}\); router\.push\("\/equipments\/"\)/);
  assert.doesNotMatch(source, /router\.push\(`\/equipments\/\$\{id\}\/`\)|description: t\("equipments\.toasts\.updated"\) \}\); await load\(\)/);
  assert.match(source, /catch \(error\) \{ toast\(\{ title: t\("equipments\.toasts\.errorTitle"\)[\s\S]*?finally \{ submitLock\.current = false; setSubmitting\(false\); \}/);
});

test("Equipment search and sort use only the API allowlist", () => {
  const query = buildEquipmentsQuery({ search: "  projector ", status: "inactive", page: 2, pageSize: 20, sortBy: "EquipmentType.Name", sortDirection: "desc" });
  assert.equal(query.get("Search"), "projector"); assert.equal(query.get("PageNumber"), "2"); assert.equal(query.get("PageSize"), "20"); assert.equal(query.get("IsActive"), "false"); assert.equal(query.get("SortBy"), "EquipmentType.Name");
  assert.equal(buildEquipmentsQuery({ search: "", status: "all", page: 1, pageSize: 10, sortBy: "Name", sortDirection: "asc" }).has("IsActive"), false);
});

test("Equipment HubGrid exposes all API-supported server sort keys", async () => {
  const source = await readFile(new URL("../../domains/operations/equipments/equipments-page.tsx", import.meta.url), "utf8");
  for (const key of ["Name", "EquipmentType.Name", "IsActive"]) assert.match(source, new RegExp(`key: \\\"${key.replaceAll(".", "\\.")}\\\"`));
  assert.match(source, /onSort=\{\(key\) => \{ if \(key !== "Name" && key !== "IsActive" && key !== "EquipmentType\.Name"\) return;/);
});

test("Equipment BulkUpload requires true, refreshes after failure, and localizes partial-write notice", async () => {
  const source = await readFile(new URL("../../domains/operations/equipments/equipments-page.tsx", import.meta.url), "utf8");
  assert.match(source, /if \(!response\.ok \|\| payload !== true\)/);
  assert.match(source, /catch \(error\) \{\s*await loadItems\(\);\s*const message = error instanceof Error \? error\.message : t\("equipments\.errors\.bulkUpload"\);\s*toast\([\s\S]*t\("equipments\.bulk\.partialFailure"\)/);
  assert.doesNotMatch(source, /file\.size > 10 \* 1024 \* 1024/);
  for (const locale of ["pt-PT", "pt-BR", "en-US", "es-ES"]) {
    const messages = JSON.parse(await readFile(new URL(`../../locales/${locale}/common.json`, import.meta.url), "utf8"));
    assert.ok(messages["equipments.bulk.partialFailure"], `${locale} has the partial-write notice`);
    assert.ok(messages["equipments.bulk.template"].includes("EquipmentTypeId;StatusDefinitionId;StatusDomainId;Name;SerialNumber;UrlImage"), `${locale} documents the exact CSV header`);
  }
});

test("Equipment payload uses backend IDs, nullable optional fields and no tenant input", () => {
  const payload = toEquipmentPayload({ name: " Projector ", equipmentTypeId: 2, statusDefinitionId: 4, statusDomainId: 3, serialNumber: " ", urlImage: "", isActive: true });
  assert.deepEqual(payload, { name: "Projector", equipmentTypeId: 2, statusDefinitionId: 4, statusDomainId: 3, serialNumber: null, urlImage: null, isActive: true });
  assert.equal("tenantId" in payload, false); assert.equal("TenantId" in payload, false);
  assert.equal(normalizeCreatedEquipmentId({ id: 54 }), 54); assert.equal(normalizeCreatedEquipmentId({ id: "54" }), null);
  assert.equal(validateEquipment({ name: "Projector", equipmentTypeId: 2, statusDefinitionId: 4, statusDomainId: 3, serialNumber: "", urlImage: "" }), true);
  assert.equal(validateEquipment({ name: " ", equipmentTypeId: 2, statusDefinitionId: 4, statusDomainId: 3, serialNumber: "", urlImage: "" }), false);
  assert.equal(validateEquipment({ name: "x".repeat(151), equipmentTypeId: 2, statusDefinitionId: 4, statusDomainId: 3, serialNumber: "", urlImage: "" }), false);
  assert.equal(validateEquipment({ name: "x", equipmentTypeId: null, statusDefinitionId: 4, statusDomainId: 3, serialNumber: "", urlImage: "" }), false);
});

test("All static Equipments translation keys exist in the four supported locales", async () => {
  const sources = await Promise.all([
    readFile(new URL("../../domains/operations/equipments/equipments-page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../../domains/operations/equipments/equipment-form-page.tsx", import.meta.url), "utf8"),
  ]);
  const keys = new Set(sources.flatMap((source) => [...source.matchAll(/\bt\("(equipments\.[^"]+)"/g)].map((match) => match[1])));
  for (const locale of ["pt-PT", "pt-BR", "en-US", "es-ES"]) {
    const messages = JSON.parse(await readFile(new URL(`../../locales/${locale}/common.json`, import.meta.url), "utf8"));
    for (const key of keys) assert.ok(key in messages, `${locale} defines ${key}`);
  }
});
