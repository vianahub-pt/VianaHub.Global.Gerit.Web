export interface EquipmentsCleanupRecord { id: number | null; name: string; executionId: string; userId: number; tenantId: number; createAttempted: boolean; createHttp: number | null; deleteAttempted: boolean; deleteHttp: number | null; followUpReadHttp: number | null; status: "pending" | "verified"; currentName?: string; noRecordConfirmed?: boolean; }
export interface EquipmentsCleanupState { status: "clear" | "pending" | "invalid"; manifest: { schemaVersion: number; status: "pending" | "verified"; executionId?: string; records: EquipmentsCleanupRecord[] } | null }
export function readEquipmentsCleanupManifest(path: string): Promise<EquipmentsCleanupState>;
export function beginEquipmentCreate(path: string, value: { name: string; executionId: string; userId: number; tenantId: number }): Promise<unknown>;
export function registerOwnedEquipment(path: string, value: { name: string; executionId: string; userId: number; tenantId: number; id: number; createHttp: number }): Promise<unknown>;
export function recordOwnedEquipmentRename(path: string, value: { id: number; executionId: string; updatedName: string }): Promise<unknown>;
export function markEquipmentDeleteAttempted(path: string, id: number): Promise<unknown>;
export function confirmEquipmentDeleted(path: string, value: { id: number; executionId: string; deleteHttp: number; followUpReadHttp: number }): Promise<unknown>;
export function resolveRejectedEquipmentCreate(path: string, value: { name: string; executionId: string; userId: number; tenantId: number; httpStatus: number }): Promise<unknown>;
export function cleanupOwnedEquipments(value: { path: string; executionId: string; session: { userId: number; tenantId: number }; getById: (id: number) => Promise<{ status: number; body?: Record<string, unknown> | null }>; deleteById: (id: number) => Promise<{ status: number }> }): Promise<{ status: string; records: Array<Record<string, unknown>> }>;
