export interface ActionsCleanupRecord {
  id: number | null;
  name: string;
  userId: number;
  tenantId: number;
  executionId: string;
  operation: "create" | "conflict";
  createAttempted: boolean;
  deleteAttempted: boolean;
  status: "pending" | "verified";
  createHttp?: number;
  deleteHttp?: number;
  followUpReadHttp?: number;
  expectedExistingId?: number;
  noRecordConfirmed?: boolean;
  reconciled?: boolean;
}

export interface ActionsCleanupManifest {
  schemaVersion: 1;
  status: "pending" | "verified";
  records: ActionsCleanupRecord[];
}

export interface ActionsCleanupResult {
  status: "clear" | "pending" | "invalid";
  manifest: ActionsCleanupManifest | null;
}

export interface ActionsApiResult {
  status: number;
  body: any;
}

export function readActionsCleanupManifest(path: string): Promise<ActionsCleanupResult>;
export function beginActionsCreate(path: string, record: Pick<ActionsCleanupRecord, "name" | "userId" | "tenantId" | "executionId">): Promise<void>;
export function registerOwnedAction(path: string, record: Omit<Pick<ActionsCleanupRecord, "id" | "name" | "userId" | "tenantId" | "executionId" | "createHttp">, "id"> & { id: number }): Promise<void>;
export function beginActionsConflict(path: string, record: Pick<ActionsCleanupRecord, "name" | "userId" | "tenantId" | "executionId" | "expectedExistingId">): Promise<void>;
export function resolveActionsConflict(path: string, record: { name: string; executionId: string; expectedExistingId: number; observedHttp: number; exactMatchIds: number[] }): Promise<void>;
export function reconcileActionsCreate(path: string, options: { executionId: string; list: (name: string) => Promise<ActionsApiResult>; get: (id: number) => Promise<ActionsApiResult> }): Promise<ActionsCleanupRecord[]>;
export function reconcileActionsConflict(path: string, options: { executionId: string; list: (name: string) => Promise<ActionsApiResult>; get: (id: number) => Promise<ActionsApiResult> }): Promise<ActionsCleanupManifest>;
export function markActionsDeleteAttempted(path: string, id: number, executionId: string): Promise<void>;
export function confirmActionsDelete(path: string, record: { id: number; executionId: string; deleteHttp: number; followUpReadHttp: number }): Promise<ActionsCleanupRecord>;
export function cleanupOwnedActions(options: { path: string; executionId: string; session: { userId: number; tenantId: number; accessToken: string }; api: (method: "GET" | "DELETE", id: number, token: string) => Promise<ActionsApiResult>; reconcile?: () => Promise<unknown> }): Promise<ActionsCleanupManifest>;