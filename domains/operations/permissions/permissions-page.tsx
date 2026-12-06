"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/platform/auth";
import { useTranslation } from "@/platform/i18n";
import { useToast } from "@/shared/feedback";
import { HubGrid, type HubGridColumn, type RowDensity } from "@/shared/hub-grid";
import { HubConfirmDialog, HubSwitch } from "@/shared/ui";
import { collectMissingCatalogGrants, normalizePermissionCatalog, normalizeRolePermissionGrants, permissionKey, type PermissionCatalogItem, type RolePermissionGrant } from "./permissions-contract";

type FetchWithAuth = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response | null>;
interface PendingMutation { roleId: number; resource: PermissionCatalogItem; action: PermissionCatalogItem; grant: boolean }
async function readJson(response: Response) { return response.json().catch(() => null) as Promise<unknown>; }
function errorMessage(body: unknown, fallback: string) {
  if (typeof body !== "object" || body === null) return fallback;
  const value = body as Record<string, unknown>;
  for (const entry of [value.message, value.error, value.title]) if (typeof entry === "string" && entry.trim()) return entry;
  return fallback;
}
function pagedItems(body: unknown): { items: unknown[]; totalPages: number; pageNumber: number | null; totalItems: number | null } | null {
  if (Array.isArray(body)) return { items: body, totalPages: 1, pageNumber: 1, totalItems: body.length };
  if (typeof body !== "object" || body === null) return null;
  const value = body as Record<string, unknown>;
  const items = Array.isArray(value.items) ? value.items : Array.isArray(value.data) ? value.data : null;
  if (!items) return null;
  const totalPages = Number.isSafeInteger(value.totalPages) && Number(value.totalPages) >= 1 ? Number(value.totalPages) : 1;
  const pageNumber = Number.isSafeInteger(value.pageNumber) && Number(value.pageNumber) >= 1 ? Number(value.pageNumber) : null;
  const totalItems = Number.isSafeInteger(value.totalItems) && Number(value.totalItems) >= 0 ? Number(value.totalItems) : null;
  return { items, totalPages, pageNumber, totalItems };
}

export function PermissionsPage() {
  const { fetchWithAuth, hasPermission, isAuthenticated, isHydrating, roles: actorRoles } = useAuth();
  const { t } = useTranslation();
  const { toast } = useToast();
  const manager = actorRoles.some((role) => ["admin", "backoffice", "manager"].includes(role.trim().toLowerCase()));
  const access = {
    roles: manager && hasPermission("Roles", "GetPaged"),
    resources: manager && hasPermission("Resources", "GetPaged"),
    actions: manager && hasPermission("Actions", "GetPaged"),
    read: manager && hasPermission("RolePermissions", "GetBy"),
    create: manager && hasPermission("RolePermissions", "Create"),
    delete: manager && hasPermission("RolePermissions", "Delete"),
  };
  const canLoad = access.roles && access.resources && access.actions && access.read;
  const [roles, setRoles] = useState<PermissionCatalogItem[]>([]);
  const [resources, setResources] = useState<PermissionCatalogItem[]>([]);
  const [actions, setActions] = useState<PermissionCatalogItem[]>([]);
  const [roleId, setRoleId] = useState("");
  const [grants, setGrants] = useState<RolePermissionGrant[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [grantLoading, setGrantLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [density, setDensity] = useState<RowDensity>("medium");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [pending, setPending] = useState<PendingMutation | null>(null);
  const requestId = useRef(0);
  const mutationLock = useRef(false);
  const selectedRoleId = Number(roleId) || null;

  const fetchCatalog = useCallback(async (endpoint: string, label: string): Promise<PermissionCatalogItem[]> => {
    const first = await fetchWithAuth(`/api/gerit/v1/${endpoint}/paged?PageNumber=1&PageSize=500`, { method: "GET", cache: "no-store" });
    if (!first) throw new Error(t("permissions.errors.session"));
    const firstBody = await readJson(first);
    if (!first.ok) throw new Error(errorMessage(firstBody, t("permissions.errors.loadCatalog", { catalog: label })));
    const firstPage = pagedItems(firstBody);
    if (!firstPage) throw new Error(t("permissions.errors.invalidCatalog", { catalog: label }));
    if (firstPage.pageNumber !== null && firstPage.pageNumber !== 1) throw new Error(t("permissions.errors.incompleteCatalog", { catalog: label }));
    const all = [...firstPage.items];
    for (let pageNumber = 2; pageNumber <= firstPage.totalPages; pageNumber += 1) {
      const response = await fetchWithAuth(`/api/gerit/v1/${endpoint}/paged?PageNumber=${pageNumber}&PageSize=500`, { method: "GET", cache: "no-store" });
      if (!response) throw new Error(t("permissions.errors.session"));
      const body = await readJson(response);
      if (!response.ok) throw new Error(errorMessage(body, t("permissions.errors.loadCatalog", { catalog: label })));
      const parsed = pagedItems(body);
      if (!parsed || parsed.totalPages !== firstPage.totalPages || parsed.pageNumber !== null && parsed.pageNumber !== pageNumber || parsed.totalItems !== null && firstPage.totalItems !== null && parsed.totalItems !== firstPage.totalItems) throw new Error(t("permissions.errors.incompleteCatalog", { catalog: label }));
      all.push(...parsed.items);
    }
    if (firstPage.totalItems !== null && all.length !== firstPage.totalItems) throw new Error(t("permissions.errors.incompleteCatalog", { catalog: label }));
    const normalized = normalizePermissionCatalog(all);
    if (!normalized) throw new Error(t("permissions.errors.invalidCatalog", { catalog: label }));
    return normalized;
  }, [fetchWithAuth, t]);

  const loadCatalogs = useCallback(async () => {
    if (!canLoad) { setCatalogLoading(false); return; }
    setCatalogLoading(true); setError(null);
    try {
      const [nextRoles, nextResources, nextActions] = await Promise.all([
        fetchCatalog("roles", t("permissions.catalog.roles")), fetchCatalog("resources", t("permissions.catalog.resources")), fetchCatalog("actions", t("permissions.catalog.actions")),
      ]);
      setRoles(nextRoles); setResources(nextResources); setActions(nextActions);
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("permissions.errors.load")); }
    finally { setCatalogLoading(false); }
  }, [canLoad, fetchCatalog, t]);
  useEffect(() => { if (!isHydrating && isAuthenticated) void loadCatalogs(); }, [isHydrating, isAuthenticated, loadCatalogs]);

  const loadGrants = useCallback(async (id: number) => {
    const sequence = ++requestId.current;
    setGrantLoading(true); setGrants([]); setError(null);
    try {
      const response = await fetchWithAuth(`/api/gerit/v1/role-permissions/role/${id}`, { method: "GET", cache: "no-store" });
      if (!response) throw new Error(t("permissions.errors.session"));
      const body = await readJson(response);
      if (!response.ok) throw new Error(errorMessage(body, t("permissions.errors.loadGrants")));
      const normalized = normalizeRolePermissionGrants(body, id);
      if (!normalized) throw new Error(t("permissions.errors.invalidGrants"));
      if (sequence !== requestId.current) return;
      setGrants(normalized);
    } catch (reason) { if (sequence === requestId.current) setError(reason instanceof Error ? reason.message : t("permissions.errors.loadGrants")); }
    finally { if (sequence === requestId.current) setGrantLoading(false); }
  }, [fetchWithAuth, t]);

  const onRoleChange = (value: string) => {
    requestId.current += 1;
    setRoleId(value); setGrants([]); setError(null); setPage(1);
    const id = Number(value);
    if (Number.isSafeInteger(id) && id > 0) void loadGrants(id);
  };
  const orphanGrants = useMemo(() => collectMissingCatalogGrants(grants, resources, actions), [grants, resources, actions]);
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    return resources.filter((resource) => !normalized || resource.name.toLocaleLowerCase().includes(normalized))
      .sort((left, right) => collator.compare(left.name, right.name) * (sortDirection === "asc" ? 1 : -1));
  }, [query, resources, sortDirection]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const pageButtons = useMemo(() => Array.from({ length: Math.min(5, totalPages) }, (_, index) => Math.max(1, Math.min(page - 2, totalPages - 4)) + index), [page, totalPages]);
  const columns = useMemo<HubGridColumn<PermissionCatalogItem>[]>(() => [
    { key: "resource", label: t("permissions.resource"), sortable: true, width: "22rem", headerClassName: "sticky left-0 z-10 min-w-[22rem] bg-muted text-left", cellClassName: "sticky left-0 z-[1] min-w-[22rem] whitespace-normal bg-card text-left font-medium [overflow-wrap:anywhere]" },
    ...actions.map((action) => ({ key: `action-${action.id}`, label: action.name, sortable: false, width: "9rem", headerClassName: "min-w-[9rem] text-center", cellClassName: "min-w-[9rem] text-center" })),
  ], [actions, t]);
  const densityOptions = useMemo(() => [
    { key: "compact" as RowDensity, label: t("permissions.density.compact") }, { key: "medium" as RowDensity, label: t("permissions.density.medium") }, { key: "expanded" as RowDensity, label: t("permissions.density.expanded") },
  ], [t]);

  const reconcile = async (id: number) => {
    const response = await fetchWithAuth(`/api/gerit/v1/role-permissions/role/${id}`, { method: "GET", cache: "no-store" });
    if (!response?.ok) throw new Error(t("permissions.errors.reconcile"));
    const body = await readJson(response);
    const normalized = normalizeRolePermissionGrants(body, id);
    if (!normalized) throw new Error(t("permissions.errors.reconcile"));
    if (selectedRoleId === id) setGrants(normalized);
  };
  const confirmMutation = async () => {
    if (!pending || mutationLock.current) return;
    const operation = pending;
    mutationLock.current = true; setSaving(true); setError(null);
    try {
      const endpoint = `/api/gerit/v1/role-permissions/roles/${operation.roleId}/resources/${operation.resource.id}/actions/${operation.action.id}`;
      const response = await fetchWithAuth(operation.grant ? "/api/gerit/v1/role-permissions/" : endpoint, operation.grant
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ roleId: operation.roleId, resourceId: operation.resource.id, actionId: operation.action.id }) }
        : { method: "DELETE" });
      if (!response) throw new Error(t("permissions.errors.ambiguous"));
      const body = await readJson(response);
      if (operation.grant ? response.status !== 201 : ![200, 204, 410].includes(response.status)) throw new Error(errorMessage(body, operation.grant ? t("permissions.errors.grant") : t("permissions.errors.revoke")));
      await reconcile(operation.roleId);
      toast({ title: t("permissions.toast.title"), description: t(operation.grant ? "permissions.toast.granted" : "permissions.toast.revoked", { resource: operation.resource.name, action: operation.action.name }) });
      setPending(null);
    } catch (reason) {
      try { await reconcile(operation.roleId); } catch { setError(t("permissions.errors.reconcile")); }
      toast({ title: t("permissions.toast.errorTitle"), description: reason instanceof Error ? reason.message : t("permissions.errors.mutation"), variant: "destructive" });
      setPending(null);
    } finally { mutationLock.current = false; setSaving(false); }
  };

  if (isHydrating) return <section role="status" className="rounded-sm border border-border bg-surface p-8 text-center text-sm text-muted-foreground"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-primary" />{t("permissions.loading")}</section>;
  if (!isAuthenticated) return <section role="alert" className="rounded-sm border border-destructive/40 bg-card p-6 text-destructive">{t("permissions.errors.auth")}</section>;
  if (!canLoad) return <section data-testid="permissions-access-blocked" role="alert" className="rounded-sm border border-destructive/40 bg-card p-6 text-destructive">{t("permissions.errors.access")}</section>;

  const columnMinWidth = 22 + actions.length * 9;
  const noCatalog = roles.length === 0 || resources.length === 0 || actions.length === 0;
  const emptyText = catalogLoading ? t("permissions.loading") : noCatalog ? t("permissions.emptyCatalog") : t("permissions.selectPrompt");

  return <section data-testid="role-permissions-page" className="flex min-h-0 flex-1 flex-col overflow-hidden">
    <div className="gerit-calendar-scrollbar min-h-0 flex-1 overflow-auto bg-background px-4 py-4 sm:px-6">
      <div className="mb-5 overflow-hidden rounded-sm border border-border/80 bg-card shadow-none dark:border-border dark:bg-card dark:shadow-none">
        <div className="flex items-center justify-between gap-4 border-b border-border/70 bg-muted px-6 py-5 dark:border-border dark:bg-muted">
          <div><h1 className="text-3xl font-semibold tracking-gerit-page-title text-foreground">{t("permissions.title")}</h1><p className="mt-1 text-sm uppercase tracking-gerit-overline text-muted-foreground">{t("permissions.subtitle")}</p></div>
        </div>
      </div>
      {error && <p role="alert" className="mb-4 rounded-sm border border-destructive/40 bg-card p-4 text-sm text-destructive">{error}</p>}
      <div data-testid="permissions-matrix" className="min-w-0 overflow-hidden rounded-sm border border-border bg-surface">
        {orphanGrants.length > 0 && <aside data-testid="permissions-orphan-grants" role="status" className="border-b border-warning/40 bg-warning/10 p-4 text-sm text-foreground"><h2 className="font-semibold">{t("permissions.orphanTitle")}</h2><p>{t("permissions.orphanDescription", { count: orphanGrants.length })}</p><ul className="mt-2 list-inside list-disc">{orphanGrants.map((grant) => <li key={grant.id}>{grant.resourceName} — {grant.actionName}</li>)}</ul></aside>}
        <HubGrid columns={columns} tableMinWidth={String(columnMinWidth) + "rem"} items={selectedRoleId === null || noCatalog || catalogLoading || grantLoading ? [] : visible} renderRowCells={(resource) => [<span key="resource" className="block whitespace-normal [overflow-wrap:anywhere]">{resource.name}</span>, ...actions.map((action) => {
          const checked = grants.some((grant) => grant.resourceId === resource.id && grant.actionId === action.id);
          const allowed = checked ? access.delete : access.create;
          return <div key={permissionKey(resource.id, action.id)} className="flex justify-center"><HubSwitch checked={checked} disabled={!allowed || saving} trackClassName={!checked ? "border border-input" : undefined} aria-label={t("permissions.cellLabel", { resource: resource.name, action: action.name, state: t(checked ? "permissions.granted" : "permissions.notGranted") })} testId={"permission-" + resource.id + "-" + action.id} onCheckedChange={() => setPending({ roleId: selectedRoleId!, resource, action, grant: !checked })} /></div>;
        })]} rowDensity={density} densityOptions={densityOptions} onDensityChange={setDensity} sortBy="resource" sortDirection={sortDirection} onSort={() => { setSortDirection((current) => current === "asc" ? "desc" : "asc"); setPage(1); }} statusFilter={roleId} statusFilterOptions={roles.map((role) => ({ value: String(role.id), label: role.name }))} onStatusFilterChange={onRoleChange} statusFilterLabel={t("permissions.role")} statusFilterId="permissions-role" statusFilterTestId="permissions-role-select" statusFilterPlaceholder={t("permissions.selectRole")} searchValue={query} onSearchChange={(value) => { setQuery(value); setPage(1); }} searchPlaceholder={t("permissions.search")} loading={catalogLoading || grantLoading} loadingText={t("permissions.loadingGrants")} emptyText={emptyText} pageCaption={t("hubgrid.itemsLabel", { count: filtered.length })} page={page} totalPages={totalPages} pageButtons={pageButtons} onPageChange={setPage} pageSize={pageSize} pageSizeOptions={[10, 20, 50, 100, 500, 1000]} onPageSizeChange={(value) => { setPageSize(value); setPage(1); }} paginationPreviousLabel={t("users.pagination.previous")} paginationNextLabel={t("users.pagination.next")} paginationPageLabel={t("users.pagination.page")} paginationPerPageLabel={t("users.pagination.perPage")} getRowKey={(resource) => resource.id} />
      </div>
    </div>
    <HubConfirmDialog open={pending !== null} onOpenChange={(open) => { if (!saving && !open) setPending(null); }} title={t(pending?.grant ? "permissions.confirmGrantTitle" : "permissions.confirmRevokeTitle")} description={t(pending?.grant ? "permissions.confirmGrant" : "permissions.confirmRevoke", { role: roles.find((item) => item.id === pending?.roleId)?.name ?? "", resource: pending?.resource.name ?? "", action: pending?.action.name ?? "" })} confirmLabel={t(pending?.grant ? "permissions.grant" : "permissions.revoke")} cancelLabel={t("users.actions.cancel")} variant={pending?.grant ? "default" : "destructive"} loading={saving} onConfirm={confirmMutation} />
  </section>;
}
