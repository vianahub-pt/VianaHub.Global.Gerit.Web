export interface PermissionCatalogItem { id: number; name: string; isActive?: boolean }
export interface RolePermissionGrant { id: number; roleId: number; resourceId: number; actionId: number; resourceName: string; actionName: string }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
export function unwrapCollection(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (!isRecord(value)) return null;
  if (Array.isArray(value.items)) return value.items;
  if (Array.isArray(value.data)) return value.data;
  return null;
}
export function normalizePermissionCatalog(value: unknown): PermissionCatalogItem[] | null {
  const rows = unwrapCollection(value);
  if (!rows) return null;
  const result: PermissionCatalogItem[] = [];
  const ids = new Set<number>();
  for (const row of rows) {
    if (!isRecord(row) || !Number.isSafeInteger(row.id) || Number(row.id) <= 0 || typeof row.name !== "string" || !row.name.trim()) return null;
    const id = Number(row.id);
    if (ids.has(id)) return null;
    ids.add(id);
    result.push({ id, name: row.name, ...(typeof row.isActive === "boolean" ? { isActive: row.isActive } : {}) });
  }
  return result;
}
export function normalizeRolePermissionGrants(value: unknown, roleId: number): RolePermissionGrant[] | null {
  const rows = unwrapCollection(value);
  if (!rows) return null;
  const result: RolePermissionGrant[] = [];
  const keys = new Set<string>();
  for (const row of rows) {
    if (!isRecord(row) || !["id", "roleId", "resourceId", "actionId"].every((key) => Number.isSafeInteger(row[key]) && Number(row[key]) > 0) ||
      typeof row.resourceName !== "string" || typeof row.actionName !== "string" || Number(row.roleId) !== roleId) return null;
    const key = `${row.resourceId}:${row.actionId}`;
    if (keys.has(key)) return null;
    keys.add(key);
    result.push({ id: Number(row.id), roleId, resourceId: Number(row.resourceId), actionId: Number(row.actionId), resourceName: row.resourceName, actionName: row.actionName });
  }
  return result;
}
export function permissionKey(resourceId: number, actionId: number): string { return `${resourceId}:${actionId}`; }
export function collectMissingCatalogGrants(grants: RolePermissionGrant[], resources: PermissionCatalogItem[], actions: PermissionCatalogItem[]): RolePermissionGrant[] {
  const resourceIds = new Set(resources.map((item) => item.id));
  const actionIds = new Set(actions.map((item) => item.id));
  return grants.filter((grant) => !resourceIds.has(grant.resourceId) || !actionIds.has(grant.actionId));
}
