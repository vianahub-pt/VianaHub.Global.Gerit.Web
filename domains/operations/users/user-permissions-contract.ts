export interface UserPermissionsRole { id: number; name: string; isActive: boolean }
export interface UserRoleAssociation { userId: number; roleId: number; roleName: string | null }
export interface InheritedPermission { id: number; roleId: number; resourceName: string; actionName: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function normalizeList<T>(value: unknown, isValid: (item: unknown) => item is T): T[] | null {
  return Array.isArray(value) && value.every(isValid) ? value : null;
}
export function normalizePermissionRoles(value: unknown): UserPermissionsRole[] | null {
  return normalizeList(value, (item): item is UserPermissionsRole =>
    isRecord(item) && Number.isInteger(item.id) && Number(item.id) > 0 &&
    typeof item.name === "string" && typeof item.isActive === "boolean");
}
export function normalizeUserRoleAssociations(value: unknown): UserRoleAssociation[] | null {
  return normalizeList(value, (item): item is UserRoleAssociation =>
    isRecord(item) && Number.isInteger(item.userId) && Number(item.userId) > 0 &&
    Number.isInteger(item.roleId) && Number(item.roleId) > 0 &&
    (item.roleName === null || typeof item.roleName === "string"));
}
export function normalizeInheritedPermissions(value: unknown): InheritedPermission[] | null {
  return normalizeList(value, (item): item is InheritedPermission =>
    isRecord(item) && Number.isInteger(item.id) && Number(item.id) > 0 &&
    Number.isInteger(item.roleId) && Number(item.roleId) > 0 &&
    typeof item.resourceName === "string" && !!item.resourceName.trim() &&
    typeof item.actionName === "string" && !!item.actionName.trim());
}
export function classifyUserRoleAssociations(value: readonly UserRoleAssociation[]): "none" | "single" | "multiple" {
  if (value.length === 0) return "none";
  if (value.length === 1) return "single";
  return "multiple";
}
