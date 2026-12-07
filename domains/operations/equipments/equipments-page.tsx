"use client";

import clsx from "clsx";
import { Loader2, Power, PowerOff, SquarePen, Trash2, Upload, Wrench } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/platform/auth";
import { useTranslation } from "@/platform/i18n";
import { useToast } from "@/shared/feedback";
import { HubGrid, type HubGridColumn, type RowDensity } from "@/shared/hub-grid";
import { HubConfirmDialog } from "@/shared/ui/hub-confirm-dialog";
import { buildEquipmentsQuery, normalizeEquipmentPage, type EquipmentRecord, type EquipmentSortField, type EquipmentStatusFilter } from "@/domains/operations/equipments/equipments-contract";

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100, 500, 1000] as const;
type PageSize = (typeof PAGE_SIZE_OPTIONS)[number];
const MANAGER_ROLES = ["admin", "backoffice", "manager"];

function errorMessage(payload: unknown, fallback: string) {
  if (typeof payload !== "object" || payload === null) return fallback;
  const body = payload as { message?: unknown; error?: unknown; title?: unknown; errors?: unknown };
  for (const value of [body.message, body.error, body.title]) if (typeof value === "string" && value.trim()) return value;
  if (typeof body.errors === "object" && body.errors !== null) for (const messages of Object.values(body.errors as Record<string, unknown>)) if (Array.isArray(messages) && typeof messages[0] === "string") return messages[0];
  return fallback;
}

export function EquipmentsPage() {
  const { fetchWithAuth, hasPermission, isAuthenticated, isHydrating, roles } = useAuth();
  const { t } = useTranslation();
  const { toast } = useToast();
  const router = useRouter();
  const canManage = roles.some((role) => MANAGER_ROLES.includes(role.trim().toLowerCase()));
  const canCreate = canManage && hasPermission("Equipments", "Create");
  const canUpdate = canManage && hasPermission("Equipments", "Update");
  const canActivate = canManage && hasPermission("Equipments", "Activate");
  const canDeactivate = canManage && hasPermission("Equipments", "Deactivate");
  const canDelete = canManage && hasPermission("Equipments", "Delete");
  const canBulkUpload = canManage && hasPermission("Equipments", "BulkUpload");
  const [items, setItems] = useState<EquipmentRecord[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<EquipmentStatusFilter>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(10);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [sortBy, setSortBy] = useState<EquipmentSortField>("Name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [density, setDensity] = useState<RowDensity>("medium");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [bulkUploading, setBulkUploading] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const deleteTarget = useRef<EquipmentRecord | null>(null);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const query = buildEquipmentsQuery({ search, status, page, pageSize, sortBy, sortDirection });
      const response = await fetchWithAuth(`/api/gerit/v1/equipments/paged/?${query.toString()}`, { method: "GET", cache: "no-store" });
      if (!response) return;
      const payload = await response.json().catch(() => null) as unknown;
      if (!response.ok) throw new Error(errorMessage(payload, t("equipments.errors.load")));
      const result = normalizeEquipmentPage(payload);
      if (!result) throw new Error(t("equipments.errors.load"));
      setItems(result.items); setTotalItems(result.totalItems); setTotalPages(Math.max(1, result.totalPages));
      if (result.pageNumber !== page) setPage(result.pageNumber);
      if (PAGE_SIZE_OPTIONS.includes(result.pageSize as PageSize)) setPageSize(result.pageSize as PageSize);
    } catch (error) {
      setItems([]); setTotalItems(0); setTotalPages(1);
      toast({ title: t("equipments.toasts.errorTitle"), description: error instanceof Error ? error.message : t("equipments.errors.load"), variant: "destructive" });
    } finally { setLoading(false); }
  }, [fetchWithAuth, page, pageSize, search, sortBy, sortDirection, status, t, toast]);

  useEffect(() => { if (!isHydrating && isAuthenticated) void loadItems(); }, [isAuthenticated, isHydrating, loadItems]);

  const toggleStatus = useCallback(async (item: EquipmentRecord) => {
    const operation = item.isActive ? "deactivate" : "activate";
    if (item.isActive ? !canDeactivate : !canActivate) return;
    setBusyId(item.id);
    try {
      const response = await fetchWithAuth(`/api/gerit/v1/equipments/${item.id}/${operation}/`, { method: "PATCH" });
      if (!response) return;
      const payload = await response.json().catch(() => null) as unknown;
      if (!response.ok) throw new Error(errorMessage(payload, t("equipments.errors.status")));
      await loadItems();
      toast({ title: t("equipments.toasts.successTitle"), description: t(item.isActive ? "equipments.toasts.deactivated" : "equipments.toasts.activated") });
    } catch (error) {
      toast({ title: t("equipments.toasts.errorTitle"), description: error instanceof Error ? error.message : t("equipments.errors.status"), variant: "destructive" });
    } finally { setBusyId(null); }
  }, [canActivate, canDeactivate, fetchWithAuth, loadItems, t, toast]);

  const removeItem = useCallback(async () => {
    const item = deleteTarget.current;
    if (!item || !canDelete) return;
    setDeleteSubmitting(true); setBusyId(item.id);
    try {
      const response = await fetchWithAuth(`/api/gerit/v1/equipments/${item.id}/`, { method: "DELETE" });
      if (!response) return;
      const payload = await response.json().catch(() => null) as unknown;
      if (!response.ok) throw new Error(errorMessage(payload, t("equipments.errors.delete")));
      setDeleteOpen(false); deleteTarget.current = null;
      await loadItems();
      toast({ title: t("equipments.toasts.successTitle"), description: t("equipments.toasts.deleted") });
    } catch (error) {
      toast({ title: t("equipments.toasts.errorTitle"), description: error instanceof Error ? error.message : t("equipments.errors.delete"), variant: "destructive" });
    } finally { setBusyId(null); setDeleteSubmitting(false); }
  }, [canDelete, fetchWithAuth, loadItems, t, toast]);

  const bulkUpload = useCallback(async (file: File | null) => {
    if (!file || bulkUploading || !canBulkUpload) return;
    if (!file.name.toLowerCase().endsWith(".csv") || file.size === 0) {
      toast({ title: t("equipments.toasts.validationTitle"), description: t("equipments.bulk.csvOnly"), variant: "destructive" }); return;
    }
    setBulkUploading(true);
    try {
      const body = new FormData(); body.append("file", file);
      const response = await fetchWithAuth("/api/gerit/v1/equipments/bulk-upload/", { method: "POST", body });
      if (!response) return;
      const payload = await response.json().catch(() => null) as unknown;
      if (!response.ok || payload !== true) throw new Error(errorMessage(payload, t("equipments.errors.bulkUpload")));
      await loadItems();
      toast({ title: t("equipments.toasts.successTitle"), description: t("equipments.toasts.bulkUploaded") });
    } catch (error) {
      await loadItems();
      const message = error instanceof Error ? error.message : t("equipments.errors.bulkUpload");
      toast({ title: t("equipments.toasts.errorTitle"), description: `${message} ${t("equipments.bulk.partialFailure")}`, variant: "destructive" });
    } finally { setBulkUploading(false); }
  }, [bulkUploading, canBulkUpload, fetchWithAuth, loadItems, t, toast]);

  const columns = useMemo<HubGridColumn<EquipmentRecord>[]>(() => [
    { key: "Name", label: t("equipments.table.name"), cellClassName: "text-foreground" },
    { key: "EquipmentType.Name", label: t("equipments.table.type"), cellClassName: "text-foreground" },
    { key: "IsActive", label: t("equipments.table.status"), width: "8rem" },
  ], [t]);
  const densityOptions = useMemo(() => [
    { key: "compact" as RowDensity, label: t("equipments.grid.density.slow") },
    { key: "medium" as RowDensity, label: t("equipments.grid.density.medium") },
    { key: "expanded" as RowDensity, label: t("equipments.grid.density.expanded") },
  ], [t]);
  const pageButtons = useMemo(() => { const start = Math.max(1, Math.min(page - 2, totalPages - 4)); return Array.from({ length: Math.min(5, totalPages) }, (_, index) => start + index); }, [page, totalPages]);
  const renderActions = useCallback((item: EquipmentRecord) => {
    const canToggle = item.isActive ? canDeactivate : canActivate;
    if (!canUpdate && !canToggle && !canDelete) return null;
    return <div className="flex items-center justify-end gap-2">
      {canUpdate ? <button type="button" disabled={busyId === item.id} onClick={(event) => { event.stopPropagation(); router.push(`/equipments/${item.id}/`); }} className="inline-flex h-8 w-8 items-center justify-center hover:text-primary disabled:opacity-50" title={t("equipments.actions.edit")} aria-label={t("equipments.actions.edit")}><SquarePen className="h-4 w-4" aria-hidden="true" /></button> : null}
      {canToggle ? <button type="button" disabled={busyId === item.id} onClick={(event) => { event.stopPropagation(); void toggleStatus(item); }} className="inline-flex h-8 w-8 items-center justify-center disabled:opacity-50" title={t(item.isActive ? "equipments.actions.deactivate" : "equipments.actions.activate")} aria-label={t(item.isActive ? "equipments.actions.deactivate" : "equipments.actions.activate")}>{busyId === item.id ? <Loader2 className="h-4 w-4 animate-spin" /> : item.isActive ? <PowerOff className="h-4 w-4 text-destructive" aria-hidden="true" /> : <Power className="h-4 w-4 text-success" aria-hidden="true" />}</button> : null}
      {canDelete ? <button type="button" disabled={busyId === item.id || deleteSubmitting} onClick={(event) => { event.stopPropagation(); deleteTarget.current = item; setDeleteOpen(true); }} className="inline-flex h-8 w-8 items-center justify-center hover:text-destructive disabled:opacity-50" title={t("equipments.actions.delete")} aria-label={t("equipments.actions.delete")}><Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" /></button> : null}
    </div>;
  }, [busyId, canActivate, canDeactivate, canDelete, canUpdate, deleteSubmitting, router, t, toggleStatus]);
  const toolbar = <div className="flex flex-wrap items-center gap-2">
    {canBulkUpload ? <label title={t("equipments.bulk.template")} className={clsx("inline-flex h-10 cursor-pointer items-center gap-2 rounded-sm border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-secondary", bulkUploading && "cursor-wait opacity-70")}>
      {bulkUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" aria-hidden="true" />}{t("equipments.bulk.upload.label")}
      <input type="file" accept=".csv,text/csv" className="sr-only" aria-label={t("equipments.bulk.upload.label")} disabled={bulkUploading} onChange={(event) => { void bulkUpload(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = ""; }} />
    </label> : null}
    {canCreate ? <button type="button" onClick={() => router.push("/equipments/new/")} className="inline-flex h-10 items-center gap-2 rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"><Wrench className="h-4 w-4" aria-hidden="true" />{t("equipments.actions.add")}</button> : null}
  </div>;

  return <div data-testid="equipments-page-root" className="flex min-h-0 flex-1 flex-col overflow-hidden">
    <div className="gerit-calendar-scrollbar min-h-0 flex-1 overflow-auto bg-background px-4 py-4 sm:px-6">
      <header className="mb-5 flex flex-col gap-4 rounded-sm border border-border/80 bg-card px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div><h1 className="text-3xl font-semibold tracking-gerit-page-title text-foreground">{t("equipments.title")}</h1><p className="mt-1 text-sm uppercase tracking-gerit-overline text-muted-foreground">{t("equipments.subtitle")}</p></div>{toolbar}
      </header>
      <HubGrid columns={columns} items={items} renderRowCells={(item) => [item.name, item.equipmentType || "-", <span key="status" className={clsx("inline-flex rounded-full px-2.5 py-1 text-xs font-semibold", item.isActive ? "bg-success-soft text-success-soft-foreground" : "bg-destructive-soft text-destructive-soft-foreground")}>{t(item.isActive ? "equipments.status.active" : "equipments.status.inactive")}</span>]}
        renderActions={renderActions} actionsColumnLabel={t("equipments.table.actions")}
        rowDensity={density} densityOptions={densityOptions} onDensityChange={setDensity} sortBy={sortBy} sortDirection={sortDirection}
        onSort={(key) => { if (key !== "Name" && key !== "IsActive" && key !== "EquipmentType.Name") return; const field = key as EquipmentSortField; setSortDirection((current) => sortBy === field ? current === "asc" ? "desc" : "asc" : "asc"); setSortBy(field); setPage(1); }}
        statusFilter={status} statusFilterOptions={[{ value: "active", label: t("equipments.filters.active") }, { value: "inactive", label: t("equipments.filters.inactive") }, { value: "all", label: t("equipments.filters.all") }]}
        onStatusFilterChange={(value) => { setStatus(value as EquipmentStatusFilter); setPage(1); }} statusFilterLabel={t("equipments.filters.statusLabel")}
        searchValue={search} onSearchChange={(value) => { setSearch(value); setPage(1); }} searchPlaceholder={t("equipments.filters.search")}
        loading={loading} loadingText={t("equipments.loading")} emptyText={t("equipments.empty")}
        pageCaption={t("hubgrid.itemsLabel", { count: totalItems })} page={page} totalPages={totalPages} pageButtons={pageButtons} onPageChange={setPage}
        pageSize={pageSize} pageSizeOptions={[...PAGE_SIZE_OPTIONS]} onPageSizeChange={(value) => { if (PAGE_SIZE_OPTIONS.includes(value as PageSize)) { setPageSize(value as PageSize); setPage(1); } }}
        paginationPreviousLabel={t("equipments.pagination.previous")} paginationNextLabel={t("equipments.pagination.next")} paginationPageLabel={t("equipments.pagination.page")} paginationPerPageLabel={t("equipments.pagination.perPage")}
        getRowKey={(item) => item.id} onRowClick={(item) => router.push(`/equipments/${item.id}/`)} />
    </div>
    <HubConfirmDialog open={deleteOpen} onOpenChange={(open) => { if (!deleteSubmitting) setDeleteOpen(open); }} title={t("equipments.actions.delete")} description={t("equipments.confirm.delete", { name: deleteTarget.current?.name ?? "" })} confirmLabel={t("equipments.actions.delete")} cancelLabel={t("equipments.actions.cancel")} variant="destructive" loading={deleteSubmitting} onConfirm={removeItem} />
  </div>;
}
