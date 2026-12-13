import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

const capabilities = new Set(["address-types", "status-domains", "status-definitions", "file-types"]);
const validId = (id) => Number.isSafeInteger(id) && id > 0;

export async function readParameterizationManifest(path, capability) {
  if (!capabilities.has(capability)) throw new Error("Unknown parameterization capability.");
  let manifest;
  try { manifest = JSON.parse(await readFile(path, "utf8")); }
  catch (error) {
    if (error?.code === "ENOENT") return { status: "clear", manifest: null };
    return { status: "invalid", manifest: null };
  }
  const valid = manifest?.schemaVersion === 1 && manifest.capability === capability &&
    ["pending", "verified"].includes(manifest.status) && Array.isArray(manifest.records) &&
    manifest.records.every((record) => record?.capability === capability &&
      typeof record.executionId === "string" && record.executionId.length > 0 &&
      record.marker === `E2E-PARAM-${record.executionId}` &&
      validId(record.userId) && validId(record.tenantId) &&
      (record.id === null || validId(record.id)) &&
      ["pending", "verified"].includes(record.status) &&
      (record.status !== "verified" || (validId(record.id) && record.deleteAttempted === true && record.deleteHttp === 200 && record.followUpReadHttp === 410)));
  if (!valid) return { status: "invalid", manifest: null };
  return { status: manifest.status === "verified" && manifest.records.every((record) => record.status === "verified") ? "clear" : "pending", manifest };
}

async function persist(path, manifest) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(manifest, null, 2) + "\n", "utf8");
}

export async function beginParameterizationCreate(path, record) {
  const state = await readParameterizationManifest(path, record.capability);
  if (state.status !== "clear" || record.marker !== `E2E-PARAM-${record.executionId}` || !validId(record.userId) || !validId(record.tenantId) || !record.executionId) throw new Error("Parameterization create requires a clear manifest and exact owner marker.");
  await persist(path, { schemaVersion: 1, capability: record.capability, status: "pending", records: [{ ...record, id: null, status: "pending", createAttempted: true, deleteAttempted: false }] });
}

export async function registerParameterizationCreate(path, record) {
  const state = await readParameterizationManifest(path, record.capability);
  const item = state.manifest?.records[0];
  if (state.status !== "pending" || !item || item.id !== null || !validId(record.id) || record.createHttp !== 201 ||
      item.executionId !== record.executionId || item.marker !== record.marker || item.userId !== record.userId || item.tenantId !== record.tenantId) throw new Error("Created record does not match the persisted intent and HTTP 201 response.");
  Object.assign(item, { id: record.id, createHttp: 201 });
  await persist(path, state.manifest);
}

export async function reconcileParameterizationCreate(path, { capability, executionId, marker, userId, tenantId, list, get, matches }) {
  const state = await readParameterizationManifest(path, capability);
  const item = state.manifest?.records[0];
  if (state.status !== "pending" || !item || item.id !== null || item.deleteAttempted || item.executionId !== executionId || item.marker !== marker || item.userId !== userId || item.tenantId !== tenantId) throw new Error("Create intent is not recoverable by this execution.");
  const candidates = (await list()).filter((value) => matches(value, marker));
  if (candidates.length !== 1 || !validId(candidates[0].id)) throw new Error("Create result is absent or ambiguous; manual reconciliation is required.");
  const detail = await get(candidates[0].id);
  if (detail.status !== 200 || detail.body?.id !== candidates[0].id || !matches(detail.body, marker) || (validId(detail.body.tenantId) && detail.body.tenantId !== tenantId)) throw new Error("Recovered record identity or tenant does not match.");
  item.id = candidates[0].id;
  item.reconciled = true;
  await persist(path, state.manifest);
}

export async function markParameterizationDeleteAttempted(path, { capability, executionId, id }) {
  const state = await readParameterizationManifest(path, capability);
  const item = state.manifest?.records[0];
  if (state.status !== "pending" || !item || item.executionId !== executionId || item.id !== id || item.deleteAttempted) throw new Error("UI DELETE cannot safely be initiated or repeated.");
  item.deleteAttempted = true;
  await persist(path, state.manifest);
}

export async function confirmParameterizationDelete(path, { capability, executionId, id, deleteHttp, followUpReadHttp }) {
  const state = await readParameterizationManifest(path, capability);
  const item = state.manifest?.records[0];
  if (state.status !== "pending" || !item || item.executionId !== executionId || item.id !== id || !item.deleteAttempted || deleteHttp !== 200 || followUpReadHttp !== 410) throw new Error("UI DELETE requires owned ID, HTTP 200 and follow-up GET 410.");
  Object.assign(item, { status: "verified", deleteHttp, followUpReadHttp });
  state.manifest.status = "verified";
  await persist(path, state.manifest);
}

export async function cleanupParameterizationRecord(path, { capability, executionId, marker, userId, tenantId, get, list, remove, matches }) {
  const state = await readParameterizationManifest(path, capability);
  const item = state.manifest?.records[0];
  if (state.status !== "pending" || !item || item.executionId !== executionId || item.marker !== marker || item.userId !== userId || item.tenantId !== tenantId || !validId(item.id)) throw new Error("Cleanup owner or record is unverified.");
  const before = await get(item.id);
  if (item.deleteAttempted) {
    if (item.deleteHttp !== 200 || before.status !== 410) throw new Error("An ambiguous DELETE will not be retried.");
  } else {
    if (before.status !== 200 || before.body?.id !== item.id || !matches(before.body, marker) || (validId(before.body.tenantId) && before.body.tenantId !== tenantId)) throw new Error("Cleanup pre-read does not prove exact record ownership.");
    const candidates = (await list()).filter((value) => matches(value, marker));
    if (candidates.length !== 1 || candidates[0].id !== item.id) throw new Error("Cleanup marker is not unique in the authorized tenant list.");
    item.deleteAttempted = true;
    await persist(path, state.manifest);
    const deletion = await remove(item.id);
    if (deletion.status !== 200) throw new Error("Cleanup DELETE did not return HTTP 200; no retry is permitted.");
    item.deleteHttp = 200;
    await persist(path, state.manifest);
    const after = await get(item.id);
    if (after.status !== 410) throw new Error("Cleanup GET did not return HTTP 410.");
  }
  item.status = "verified";
  item.followUpReadHttp = 410;
  state.manifest.status = "verified";
  await persist(path, state.manifest);
  return state.manifest;
}
