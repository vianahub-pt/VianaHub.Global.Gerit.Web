export interface EquipmentRecord {
  id: number;
  name: string;
  equipmentType: string;
  isActive: boolean;
}

export interface EquipmentDetail extends EquipmentRecord {
  equipmentTypeId: number;
  statusDefinitionId: number;
  statusDomainId: number;
  serialNumber: string;
  urlImage: string;
}

export interface EquipmentPage {
  items: EquipmentRecord[];
  pageNumber: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface EquipmentAssociation {
  id: number;
  name: string;
  isActive: boolean;
  statusDomainId?: number;
  code?: string;
}

export type EquipmentDomainResolution =
  | { status: "resolved"; domain: EquipmentAssociation }
  | { status: "missing" }
  | { status: "ambiguous" };

export type EquipmentSortField = "Name" | "IsActive" | "EquipmentType.Name";
export type EquipmentStatusFilter = "active" | "inactive" | "all";

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveInt(value: unknown): number | null {
  return Number.isSafeInteger(value) && Number(value) > 0 ? Number(value) : null;
}

export function normalizeEquipmentRecord(value: unknown): EquipmentRecord | null {
  if (!object(value)) return null;
  const id = positiveInt(value.id);
  if (!id || typeof value.name !== "string" || typeof value.isActive !== "boolean") return null;
  const rawType = value.equipmentType;
  const equipmentType = typeof rawType === "string" ? rawType : object(rawType) && typeof rawType.name === "string" ? rawType.name : "";
  return { id, name: value.name, equipmentType, isActive: value.isActive };
}

export function normalizeEquipmentDetail(value: unknown): EquipmentDetail | null {
  if (!object(value)) return null;
  const record = normalizeEquipmentRecord(value);
  const equipmentTypeId = positiveInt(value.equipmentTypeId);
  const statusDefinitionId = positiveInt(value.statusDefinitionId);
  const statusDomainId = positiveInt(value.statusDomainId);
  if (!record || !equipmentTypeId || !statusDefinitionId || !statusDomainId) return null;
  return {
    ...record,
    equipmentTypeId,
    statusDefinitionId,
    statusDomainId,
    serialNumber: typeof value.serialNumber === "string" ? value.serialNumber : "",
    urlImage: typeof value.urlImage === "string" ? value.urlImage : "",
  };
}

export function normalizeEquipmentPage(value: unknown): EquipmentPage | null {
  if (!object(value) || !Array.isArray(value.items)) return null;
  const numbers = [value.pageNumber, value.pageSize, value.totalItems, value.totalPages];
  if (!numbers.every((entry) => Number.isSafeInteger(entry) && Number(entry) >= 0)) return null;
  const items = value.items.map(normalizeEquipmentRecord);
  if (items.some((item) => item === null)) return null;
  return { items: items as EquipmentRecord[], pageNumber: Number(value.pageNumber), pageSize: Number(value.pageSize), totalItems: Number(value.totalItems), totalPages: Number(value.totalPages) };
}

export function normalizeEquipmentAssociation(value: unknown): EquipmentAssociation | null {
  if (!object(value)) return null;
  const id = positiveInt(value.id);
  if (!id || typeof value.name !== "string" || typeof value.isActive !== "boolean") return null;
  const statusDomainId = value.statusDomainId === undefined ? undefined : positiveInt(value.statusDomainId) ?? undefined;
  if (value.statusDomainId !== undefined && !statusDomainId) return null;
  const code = typeof value.code === "string" ? value.code : undefined;
  return { id, name: value.name, isActive: value.isActive, statusDomainId, code };
}

/** Deduplicates repeated representations of one catalog record without conflating distinct IDs. */
export function uniqueEquipmentAssociationsById(values: EquipmentAssociation[]): EquipmentAssociation[] {
  const seen = new Set<number>();
  return values.filter((value) => {
    if (seen.has(value.id)) return false;
    seen.add(value.id);
    return true;
  });
}

/** Accepts only an exact functional code and refuses multiple distinct catalog IDs. */
export function resolveEquipmentStatusDomain(values: EquipmentAssociation[]): EquipmentDomainResolution {
  const matches = uniqueEquipmentAssociationsById(values.filter((value) => value.code === "EQUIPMENT"));
  if (matches.length === 0) return { status: "missing" };
  if (matches.length > 1) return { status: "ambiguous" };
  return { status: "resolved", domain: matches[0] };
}

export function buildEquipmentsQuery(input: { search: string; status: EquipmentStatusFilter; page: number; pageSize: number; sortBy: EquipmentSortField; sortDirection: "asc" | "desc" }): URLSearchParams {
  const query = new URLSearchParams({ Search: input.search.trim(), PageNumber: String(input.page), PageSize: String(input.pageSize), SortBy: input.sortBy, SortDirection: input.sortDirection });
  if (input.status !== "all") query.set("IsActive", input.status === "active" ? "true" : "false");
  return query;
}

export function toEquipmentPayload(input: { name: string; equipmentTypeId: number; statusDefinitionId: number; statusDomainId: number; serialNumber: string; urlImage: string; isActive: boolean }) {
  return { name: input.name.trim(), equipmentTypeId: input.equipmentTypeId, statusDefinitionId: input.statusDefinitionId, statusDomainId: input.statusDomainId, serialNumber: input.serialNumber.trim() || null, urlImage: input.urlImage.trim() || null, isActive: input.isActive };
}

export function normalizeCreatedEquipmentId(value: unknown): number | null {
  return object(value) ? positiveInt(value.id) : null;
}

export function validateEquipment(input: { name: string; equipmentTypeId: number | null; statusDefinitionId: number | null; statusDomainId: number | null; serialNumber: string; urlImage: string }): boolean {
  return input.name.trim().length > 0 && input.name.trim().length <= 150 && input.equipmentTypeId !== null && input.statusDefinitionId !== null && input.statusDomainId !== null && input.serialNumber.length <= 100 && input.urlImage.length <= 500;
}
