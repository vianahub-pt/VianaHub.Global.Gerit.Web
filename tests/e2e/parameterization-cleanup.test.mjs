import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { beginParameterizationCreate, cleanupParameterizationRecord, confirmParameterizationDelete, markParameterizationDeleteAttempted, readParameterizationManifest, reconcileParameterizationCreate, registerParameterizationCreate } from "../../scripts/e2e/parameterization-cleanup.mjs";
import { authorizeCapabilityQaMutation, isParameterizationPageWriteAllowed } from "../../scripts/e2e/mutating-capabilities.mjs";

test("each parameterization capability requires its own opt-in and exact local QA target", () => {
  const base = { CI: "false", E2E_MUTATING_APPROVED: "true", E2E_BASE_URL: "http://127.0.0.1:3100", GERIT_API_BASE_URL: "https://gerit-api.vianahub.pt" };
  for (const capability of ["address-types", "status-domains", "status-definitions", "file-types"]) {
    const key = `E2E_${capability.toUpperCase().replaceAll("-", "_")}_QA_MUTATION_APPROVAL`;
    assert.throws(() => authorizeCapabilityQaMutation(capability, base), /opt-ins/);
    assert.deepEqual(authorizeCapabilityQaMutation(capability, { ...base, [key]: "true" }), { capability, apiOrigin: "https://gerit-api.vianahub.pt" });
    assert.throws(() => authorizeCapabilityQaMutation(capability, { ...base, [key]: "true", GERIT_API_BASE_URL: "https://example.invalid" }), /exact QA/);
    assert.throws(() => authorizeCapabilityQaMutation(capability, { ...base, [key]: "true", CI: "true" }), /opt-ins/);
  }
});

test("each parameterization allowlist permits only its exact CRUD and lifecycle paths", () => {
  for (const capability of ["address-types", "status-domains", "status-definitions", "file-types"]) {
    const root = `/api/gerit/v1/${capability}/`;
    assert.equal(isParameterizationPageWriteAllowed(capability, "POST", root), true);
    for (const method of ["PUT", "DELETE"]) assert.equal(isParameterizationPageWriteAllowed(capability, method, `${root}13/`), true);
    for (const action of ["activate", "deactivate"]) assert.equal(isParameterizationPageWriteAllowed(capability, "PATCH", `${root}13/${action}/`), true);
    for (const [method, path] of [["POST", `${root}13/`], ["DELETE", `${root}13/translations/1/`], ["PATCH", `${root}13/publish/`], ["PUT", `${root}0/`], ["DELETE", `/api/gerit/v1/users/13/`]]) {
      assert.equal(isParameterizationPageWriteAllowed(capability, method, path), false);
    }
  }
  assert.equal(isParameterizationPageWriteAllowed("address-types", "POST", "/api/gerit/v1/address-types/bulk-upload/"), true);
  for (const capability of ["status-domains", "status-definitions", "file-types"]) {
    assert.equal(isParameterizationPageWriteAllowed(capability, "POST", `/api/gerit/v1/${capability}/bulk-upload/`), false);
  }
  assert.equal(isParameterizationPageWriteAllowed("address-types", "POST", "/api/gerit/v1/address-types/bulk-upload"), false);
});

for (const capability of ["address-types", "status-domains", "status-definitions", "file-types"]) {
  test(`${capability} persists create intent, proves owner and marker, then verifies DELETE 200 and GET 410`, async () => {
    const dir = await mkdtemp(join(tmpdir(), "gerit-parameterization-"));
    const path = join(dir, "manifest.json");
    const marker = "E2E-PARAM-run";
    const record = { capability, executionId: "run", marker, userId: 7, tenantId: 11 };
    const matches = (item, expected) => item.name === expected;
    let deleted = false;
    const calls = [];
    const get = async (id) => { calls.push("GET"); return deleted ? { status: 410, body: null } : { status: 200, body: { id, name: marker, tenantId: 11 } }; };
    const list = async () => [{ id: 13, name: marker, tenantId: 11 }];
    try {
      assert.equal((await readParameterizationManifest(path, capability)).status, "clear");
      await beginParameterizationCreate(path, record);
      assert.equal((await readParameterizationManifest(path, capability)).status, "pending");
      await assert.rejects(() => beginParameterizationCreate(path, record), /clear manifest/);
      await registerParameterizationCreate(path, { ...record, id: 13, createHttp: 201 });
      await assert.rejects(() => cleanupParameterizationRecord(path, { ...record, tenantId: 12, get, list, remove: async () => ({ status: 200 }), matches }), /owner or record/);
      const result = await cleanupParameterizationRecord(path, { ...record, get, list, remove: async () => { calls.push("DELETE"); deleted = true; return { status: 200 }; }, matches });
      assert.equal(result.status, "verified");
      assert.deepEqual(calls, ["GET", "DELETE", "GET"]);
      assert.equal((await readParameterizationManifest(path, capability)).status, "clear");
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
}

test("an unresolved create remains pending unless exact list and tenant detail identify one record", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gerit-parameterization-"));
  const path = join(dir, "manifest.json");
  const record = { capability: "address-types", executionId: "run", marker: "E2E-PARAM-run", userId: 7, tenantId: 11 };
  const matches = (item, marker) => item.name === marker;
  try {
    await beginParameterizationCreate(path, record);
    await assert.rejects(() => reconcileParameterizationCreate(path, { ...record, list: async () => [{ id: 13, name: record.marker }, { id: 14, name: record.marker }], get: async () => ({ status: 200, body: {} }), matches }), /ambiguous/);
    await assert.rejects(() => reconcileParameterizationCreate(path, { ...record, list: async () => [{ id: 13, name: record.marker }], get: async () => ({ status: 200, body: { id: 13, name: record.marker, tenantId: 12 } }), matches }), /tenant/);
    assert.equal((await readParameterizationManifest(path, record.capability)).status, "pending");
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("ambiguous DELETE is never repeated", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gerit-parameterization-"));
  const path = join(dir, "manifest.json");
  const record = { capability: "file-types", executionId: "run", marker: "E2E-PARAM-run", userId: 7, tenantId: 11 };
  const options = { ...record, get: async (id) => ({ status: 200, body: { id, name: record.marker, tenantId: 11 } }), list: async () => [{ id: 13, name: record.marker }], remove: async () => ({ status: 500 }), matches: (item, marker) => item.name === marker };
  try {
    await beginParameterizationCreate(path, record);
    await registerParameterizationCreate(path, { ...record, id: 13, createHttp: 201 });
    await assert.rejects(() => cleanupParameterizationRecord(path, options), /no retry/);
    await assert.rejects(() => cleanupParameterizationRecord(path, options), /will not be retried/);
    assert.equal((await readParameterizationManifest(path, record.capability)).status, "pending");
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("UI delete intent must be persisted before confirmation and cannot be repeated", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gerit-parameterization-"));
  const path = join(dir, "manifest.json");
  const record = { capability: "address-types", executionId: "run", marker: "E2E-PARAM-run", userId: 7, tenantId: 11 };
  try {
    await beginParameterizationCreate(path, record);
    await registerParameterizationCreate(path, { ...record, id: 13, createHttp: 201 });
    await markParameterizationDeleteAttempted(path, { capability: record.capability, executionId: "run", id: 13 });
    await assert.rejects(() => markParameterizationDeleteAttempted(path, { capability: record.capability, executionId: "run", id: 13 }), /cannot safely/);
    await assert.rejects(() => confirmParameterizationDelete(path, { capability: record.capability, executionId: "run", id: 13, deleteHttp: 200, followUpReadHttp: 200 }), /follow-up/);
    await confirmParameterizationDelete(path, { capability: record.capability, executionId: "run", id: 13, deleteHttp: 200, followUpReadHttp: 410 });
    assert.equal((await readParameterizationManifest(path, record.capability)).status, "clear");
  } finally { await rm(dir, { recursive: true, force: true }); }
});
