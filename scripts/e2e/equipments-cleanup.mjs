import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const VERSION = 1;

async function save(path, manifest) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = path + ".tmp";
  await writeFile(temporary, JSON.stringify(manifest, null, 2), { encoding: "utf8", flag: "w" });
  await rename(temporary, path);
}

export async function readEquipmentsCleanupManifest(path) {
  try {
    const manifest = JSON.parse(await readFile(path, "utf8"));
    if (manifest.schemaVersion !== VERSION || !Array.isArray(manifest.records) || !["pending", "verified"].includes(manifest.status)) return { status: "invalid", manifest: null };
    if (manifest.status === "verified" && manifest.records.some((record) => record.status !== "verified")) return { status: "invalid", manifest };
    return { status: manifest.status === "verified" ? "clear" : "pending", manifest };
  } catch (error) {
    if (error?.code === "ENOENT") return { status: "clear", manifest: { schemaVersion: VERSION, status: "verified", records: [] } };
    return { status: "invalid", manifest: null };
  }
}

async function mutate(path, operation) {
  const state = await readEquipmentsCleanupManifest(path);
  if (!state.manifest || state.status === "invalid") throw new Error("Equipments cleanup manifest is invalid; QA mutation is blocked.");
  const manifest = structuredClone(state.manifest);
  await operation(manifest);
  manifest.status = manifest.records.every((record) => record.status === "verified") ? "verified" : "pending";
  await save(path, manifest);
  return manifest;
}

export async function beginEquipmentCreate(path, { name, executionId, userId, tenantId }) {
  if (!name || !executionId || !Number.isSafeInteger(userId) || userId <= 0 || !Number.isSafeInteger(tenantId) || tenantId <= 0) throw new Error("Equipments ownership intent is incomplete.");
  return mutate(path, (manifest) => {
    const outstanding = manifest.records.some((record) => record.status === "pending" && (record.executionId !== executionId || record.id === null));
    if (outstanding || (manifest.status !== "verified" && manifest.executionId !== executionId)) throw new Error("Pending or ambiguous Equipments cleanup blocks this execution.");
    manifest.executionId = executionId;
    manifest.status = "pending";
    manifest.records.push({ name, executionId, userId, tenantId, id: null, createAttempted: true, createHttp: null, deleteAttempted: false, deleteHttp: null, followUpReadHttp: null, status: "pending" });
  });
}

export async function registerOwnedEquipment(path, { name, executionId, userId, tenantId, id, createHttp }) {
  if (!Number.isSafeInteger(id) || id <= 0 || createHttp !== 201) throw new Error("Equipments created identity is invalid.");
  return mutate(path, (manifest) => {
    const record = manifest.records.find((item) => item.name === name && item.executionId === executionId && item.id === null && item.status === "pending");
    if (!record || record.userId !== userId || record.tenantId !== tenantId) throw new Error("No matching persisted Equipments ownership intent exists.");
    Object.assign(record, { id, createHttp, status: "pending" });
  });
}

export async function recordOwnedEquipmentRename(path, { id, executionId, updatedName }) {
  return mutate(path, (manifest) => {
    const record = manifest.records.find((item) => item.id === id && item.executionId === executionId && item.status === "pending");
    if (!record || record.deleteAttempted || updatedName !== `${record.name}-edited`) throw new Error("Equipment rename is not the exact same-run update expected by the cleanup record.");
    record.currentName = updatedName;
  });
}

export async function markEquipmentDeleteAttempted(path, id) {
  return mutate(path, (manifest) => {
    const record = manifest.records.find((item) => item.id === id && item.status === "pending");
    if (!record || record.deleteAttempted) throw new Error("Equipment DELETE is not safe to retry.");
    record.deleteAttempted = true;
  });
}

export async function confirmEquipmentDeleted(path, { id, executionId, deleteHttp, followUpReadHttp }) {
  return mutate(path, (manifest) => {
    const record = manifest.records.find((item) => item.id === id && item.executionId === executionId && item.deleteAttempted && item.status === "pending");
    if (!record || deleteHttp !== 200 || followUpReadHttp !== 410) throw new Error("Equipment cleanup requires DELETE 200 and follow-up GET 410.");
    Object.assign(record, { deleteHttp, followUpReadHttp, status: "verified" });
  });
}

export async function resolveRejectedEquipmentCreate(path, { name, executionId, userId, tenantId, httpStatus }) {
  return mutate(path, (manifest) => {
    const record = manifest.records.find((item) => item.name === name && item.executionId === executionId && item.id === null && item.status === "pending");
    if (!record || record.userId !== userId || record.tenantId !== tenantId || ![400, 409, 422].includes(httpStatus)) throw new Error("Equipment create was not conclusively rejected; cleanup remains pending.");
    Object.assign(record, { createHttp: httpStatus, noRecordConfirmed: true, status: "verified" });
  });
}

export async function reconcileEquipmentCreates(path, { executionId, tenantId, names, listExact, getById }) {
  const state = await readEquipmentsCleanupManifest(path);
  if (state.status !== "pending" || state.manifest?.executionId !== executionId) throw new Error("No pending Equipments execution can be reconciled.");
  const foundByName = new Map();
  for (const name of names) {
    const results = await listExact(name);
    const matches = results.filter((item) => item.name === name);
    if (matches.length !== 1) throw new Error("Equipments create reconciliation is ambiguous or incomplete.");
    const item = matches[0];
    const detail = await getById(item.id);
    if (detail.status !== 200 || detail.body?.id !== item.id || detail.body?.name !== name || detail.body?.tenantId !== tenantId) throw new Error("Equipments reconciliation could not prove exact record and tenant ownership.");
    foundByName.set(name, item.id);
  }
  for (const name of names) await registerOwnedEquipment(path, { name, executionId, userId: state.manifest.records.find((r) => r.name === name && r.executionId === executionId)?.userId, tenantId, id: foundByName.get(name), createHttp: 201 });
  return foundByName;
}

export async function cleanupOwnedEquipments({ path, executionId, session, getById, deleteById }) {
  const state = await readEquipmentsCleanupManifest(path);
  if (state.status !== "pending" || state.manifest?.executionId !== executionId) throw new Error("Equipments cleanup has no matching pending execution.");
  for (const record of state.manifest.records.filter((item) => item.executionId === executionId && item.status === "pending")) {
    if (!record.id) throw new Error("Equipment create outcome is ambiguous; cleanup cannot guess a record ID.");
    const detail = await getById(record.id);
    if (detail.status !== 200 || detail.body?.id !== record.id || detail.body?.name !== (record.currentName ?? record.name) || detail.body?.tenantId !== record.tenantId || record.tenantId !== session.tenantId || record.userId !== session.userId) throw new Error("Cleanup refused: equipment is not the exact record owned by this execution and tenant.");
    if (record.deleteAttempted) throw new Error("A previous equipment DELETE attempt is ambiguous and will not be retried.");
    await markEquipmentDeleteAttempted(path, record.id);
    const deleted = await deleteById(record.id);
    const followUp = await getById(record.id);
    await confirmEquipmentDeleted(path, { id: record.id, executionId, deleteHttp: deleted.status, followUpReadHttp: followUp.status });
  }
  return (await readEquipmentsCleanupManifest(path)).manifest;
}
