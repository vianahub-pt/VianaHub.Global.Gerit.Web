import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beginEquipmentCreate, cleanupOwnedEquipments, confirmEquipmentDeleted, markEquipmentDeleteAttempted, readEquipmentsCleanupManifest, recordOwnedEquipmentRename, registerOwnedEquipment, resolveRejectedEquipmentCreate } from "../../scripts/e2e/equipments-cleanup.mjs";

test("Equipments records intent before write and permits only same-run sequential owned creates", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gerit-equipments-cleanup-")); const path = join(dir, "manifest.json");
  try {
    await beginEquipmentCreate(path, { name: "E2E-one", executionId: "run-1", userId: 4, tenantId: 9 });
    await assert.rejects(() => beginEquipmentCreate(path, { name: "E2E-other", executionId: "run-2", userId: 4, tenantId: 9 }), /blocks this execution/);
    await registerOwnedEquipment(path, { name: "E2E-one", executionId: "run-1", userId: 4, tenantId: 9, id: 41, createHttp: 201 });
    await beginEquipmentCreate(path, { name: "E2E-two", executionId: "run-1", userId: 4, tenantId: 9 });
    assert.equal((await readEquipmentsCleanupManifest(path)).status, "pending");
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("Equipments cleanup requires exact ID, marker, user, tenant, DELETE 200 and GET 410", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gerit-equipments-cleanup-")); const path = join(dir, "manifest.json"); const calls = [];
  try {
    await beginEquipmentCreate(path, { name: "E2E-owned", executionId: "run-1", userId: 4, tenantId: 9 });
    await registerOwnedEquipment(path, { name: "E2E-owned", executionId: "run-1", userId: 4, tenantId: 9, id: 42, createHttp: 201 });
    const manifest = await cleanupOwnedEquipments({ path, executionId: "run-1", session: { userId: 4, tenantId: 9 }, getById: async () => { calls.push("GET"); return calls.length === 1 ? { status: 200, body: { id: 42, name: "E2E-owned", tenantId: 9 } } : { status: 410 }; }, deleteById: async () => { calls.push("DELETE"); return { status: 200 }; } });
    assert.deepEqual(calls, ["GET", "DELETE", "GET"]); assert.equal(manifest.status, "verified"); assert.equal((await readEquipmentsCleanupManifest(path)).status, "clear");
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("Equipments cleanup refuses a record from another tenant and never retries ambiguous DELETE", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gerit-equipments-cleanup-")); const path = join(dir, "manifest.json");
  try {
    await beginEquipmentCreate(path, { name: "E2E-owned", executionId: "run-1", userId: 4, tenantId: 9 });
    await registerOwnedEquipment(path, { name: "E2E-owned", executionId: "run-1", userId: 4, tenantId: 9, id: 43, createHttp: 201 });
    await assert.rejects(() => cleanupOwnedEquipments({ path, executionId: "run-1", session: { userId: 4, tenantId: 9 }, getById: async () => ({ status: 200, body: { id: 43, name: "E2E-owned", tenantId: 10 } }), deleteById: async () => ({ status: 200 }) }), /exact record owned/);
    await markEquipmentDeleteAttempted(path, 43);
    await assert.rejects(() => cleanupOwnedEquipments({ path, executionId: "run-1", session: { userId: 4, tenantId: 9 }, getById: async () => ({ status: 200, body: { id: 43, name: "E2E-owned", tenantId: 9 } }), deleteById: async () => ({ status: 200 }) }), /will not be retried/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("Equipments cleanup tracks only the exact deterministic same-run rename", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gerit-equipments-cleanup-")); const path = join(dir, "manifest.json");
  try {
    await beginEquipmentCreate(path, { name: "E2E-owned", executionId: "run-1", userId: 4, tenantId: 9 });
    await registerOwnedEquipment(path, { name: "E2E-owned", executionId: "run-1", userId: 4, tenantId: 9, id: 44, createHttp: 201 });
    await assert.rejects(() => recordOwnedEquipmentRename(path, { id: 44, executionId: "run-1", updatedName: "E2E-owned-other" }), /exact same-run update/);
    await recordOwnedEquipmentRename(path, { id: 44, executionId: "run-1", updatedName: "E2E-owned-edited" });
    const calls = [];
    const manifest = await cleanupOwnedEquipments({ path, executionId: "run-1", session: { userId: 4, tenantId: 9 }, getById: async () => { calls.push("GET"); return calls.length === 1 ? { status: 200, body: { id: 44, name: "E2E-owned-edited", tenantId: 9 } } : { status: 410 }; }, deleteById: async () => { calls.push("DELETE"); return { status: 200 }; } });
    assert.deepEqual(calls, ["GET", "DELETE", "GET"]); assert.equal(manifest.status, "verified");
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("Equipments rejected create can be cleared only on a definitive rejection", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gerit-equipments-cleanup-")); const path = join(dir, "manifest.json");
  try {
    await beginEquipmentCreate(path, { name: "E2E-rejected", executionId: "run-1", userId: 4, tenantId: 9 });
    await assert.rejects(() => resolveRejectedEquipmentCreate(path, { name: "E2E-rejected", executionId: "run-1", userId: 4, tenantId: 9, httpStatus: 500 }));
    await resolveRejectedEquipmentCreate(path, { name: "E2E-rejected", executionId: "run-1", userId: 4, tenantId: 9, httpStatus: 409 });
    assert.equal((await readEquipmentsCleanupManifest(path)).status, "clear");
    await assert.rejects(() => confirmEquipmentDeleted(path, { id: 99, executionId: "run-1", deleteHttp: 200, followUpReadHttp: 410 }));
  } finally { await rm(dir, { recursive: true, force: true }); }
});
