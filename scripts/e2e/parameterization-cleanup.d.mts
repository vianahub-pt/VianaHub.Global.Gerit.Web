export interface ParameterizationRecord { capability: string; executionId: string; marker: string; userId: number; tenantId: number; id?: number; createHttp?: number }
export interface ParameterizationDetail { id: number; tenantId?: number; name?: string; mimeType?: string; extension?: string }
export interface ParameterizationResult { status: number; body: ParameterizationDetail | null }
export function readParameterizationManifest(path: string, capability: string): Promise<{ status: "clear" | "pending" | "invalid"; manifest: { records: Array<ParameterizationRecord & { status: string }> } | null }>;
export function beginParameterizationCreate(path: string, record: ParameterizationRecord): Promise<void>;
export function registerParameterizationCreate(path: string, record: ParameterizationRecord): Promise<void>;
export function markParameterizationDeleteAttempted(path: string, options: { capability: string; executionId: string; id: number }): Promise<void>;
export function confirmParameterizationDelete(path: string, options: { capability: string; executionId: string; id: number; deleteHttp: number; followUpReadHttp: number }): Promise<void>;
export function reconcileParameterizationCreate(path: string, options: { capability: string; executionId: string; marker: string; userId: number; tenantId: number; list: () => Promise<ParameterizationDetail[]>; get: (id: number) => Promise<ParameterizationResult>; matches: (item: ParameterizationDetail, marker: string) => boolean }): Promise<void>;
export function cleanupParameterizationRecord(path: string, options: { capability: string; executionId: string; marker: string; userId: number; tenantId: number; list: () => Promise<ParameterizationDetail[]>; get: (id: number) => Promise<ParameterizationResult>; remove: (id: number) => Promise<ParameterizationResult>; matches: (item: ParameterizationDetail, marker: string) => boolean }): Promise<unknown>;
