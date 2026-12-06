"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Loader2, ShieldCheck } from "lucide-react";
import { useTranslation } from "@/platform/i18n";
import { useRouter } from "next/navigation";
import { HubConfirmDialog, HubSelect } from "@/shared/ui";
import { useToast } from "@/shared/feedback";
import { HubGrid, type HubGridColumn, type RowDensity } from "@/shared/hub-grid";

import type { UserPermissionsRole as Role, UserRoleAssociation as Association, InheritedPermission as Grant, InheritedPermissionResource } from "@/domains/operations/users/user-permissions-contract";
import { canAssignGeritProfile, canManageGeritProfile, groupInheritedPermissions, normalizePermissionRoles, normalizeUserRoleAssociations, normalizeInheritedPermissions } from "@/domains/operations/users/user-permissions-contract";
type FetchWithAuth = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response | null>;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
async function payload(response: Response) { return response.json().catch(() => null) as Promise<unknown>; }
function errorText(value: unknown, fallback: string) {
  if (!isRecord(value)) return fallback;
  for (const candidate of [value.message, value.error, value.title]) if (typeof candidate === "string" && candidate.trim()) return candidate;
  return fallback;
}
function responseError(response: Response, body: unknown, fallback: string, t: (key: string) => string) {
  const statusKey: Record<number, string> = {
    400: "users.permissions.errors.badRequest",
    401: "users.permissions.errors.unauthorized",
    403: "users.permissions.errors.forbidden",
    404: "users.permissions.errors.notFound",
    409: "users.permissions.errors.conflict",
    410: "users.permissions.errors.associationGone",
  };
  return statusKey[response.status] ? t(statusKey[response.status]) : errorText(body, fallback);
}
export function UserPermissionsPanel({ userId, currentUserId, actorProfiles, canRead, canAssign, canUpdate, canDelete, fetchWithAuth }: {
  userId: number; currentUserId: number | null; actorProfiles: string[]; canRead: boolean; canAssign: boolean; canUpdate: boolean; canDelete: boolean; fetchWithAuth: FetchWithAuth;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { toast } = useToast();
  const [roles, setRoles] = useState<Role[]>([]);
  const [associations, setAssociations] = useState<Association[] | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [grantsRoleId, setGrantsRoleId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sortBy, setSortBy] = useState("resource");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [rowDensity, setRowDensity] = useState<RowDensity>("medium");
  const [loading, setLoading] = useState(true);
  const [grantsLoading, setGrantsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [assignmentRequiresRefresh, setAssignmentRequiresRefresh] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [grantsError, setGrantsError] = useState<string | null>(null);
  const grantsRequest = useRef(0);
  const saveInFlight = useRef(false);
  const assigned = associations?.length === 1 ? associations[0] : null;
  const inconsistent = (associations?.length ?? 0) > 1;
  const self = currentUserId === userId;
  const selectedRole = roles.find((role) => role.id === selectedRoleId) ?? null;
  const assignedRole = roles.find((role) => role.id === assigned?.roleId) ?? null;
  const assignedProfileName = assigned?.roleName ?? assignedRole?.name ?? null;
  const hasPendingReplacement = Boolean(assigned && selectedRoleId !== null && selectedRoleId !== assigned.roleId);
  const mayManageAssignedProfile = assigned ? canManageGeritProfile(actorProfiles, assignedProfileName) : true;
  const maySaveSelectedProfile = selectedRole ? canAssignGeritProfile(actorProfiles, selectedRole.name) : false;
  const canSaveSelection = Boolean(selectedRole && !self && !inconsistent && !assignmentRequiresRefresh && !saving &&
    !grantsLoading && !grantsError && grantsRoleId === selectedRole.id &&
    (assigned
      ? hasPendingReplacement && canUpdate && mayManageAssignedProfile && maySaveSelectedProfile
      : associations?.length === 0 && canAssign && maySaveSelectedProfile));

  const loadGrants = useCallback(async (roleId: number): Promise<boolean> => {
    const requestId = ++grantsRequest.current;
    setPage(1);
    setGrantsLoading(true); setGrantsError(null); setGrants([]); setGrantsRoleId(null);
    try {
      const response = await fetchWithAuth("/api/gerit/v1/role-permissions/role/" + roleId, { method: "GET", cache: "no-store" });
      if (!response) throw new Error(t("users.permissions.errors.session"));
      const body = await payload(response);
      if (!response.ok) throw new Error(responseError(response, body, t("users.permissions.errors.loadPermissions"), t));
      const normalized = normalizeInheritedPermissions(body);
      if (!normalized || normalized.some((grant) => grant.roleId !== roleId)) throw new Error(t("users.permissions.errors.invalidPermissions"));
      if (requestId !== grantsRequest.current) return false;
      setGrants(normalized); setGrantsRoleId(roleId);
      return true;
    } catch (reason) {
      if (requestId === grantsRequest.current) setGrantsError(reason instanceof Error ? reason.message : t("users.permissions.errors.loadPermissions"));
      return false;
    }
    finally { if (requestId === grantsRequest.current) setGrantsLoading(false); }
  }, [fetchWithAuth, t]);

  const load = useCallback(async () => {
    grantsRequest.current += 1;
    setLoading(true); setError(null); setAssociations(null); setSelectedRoleId(null); setGrants([]); setGrantsRoleId(null);
    try {
      const [associationResponse, roleResponse] = await Promise.all([
        fetchWithAuth("/api/gerit/v1/user-roles/user/" + userId, { method: "GET", cache: "no-store" }),
        fetchWithAuth("/api/gerit/v1/roles/", { method: "GET", cache: "no-store" }),
      ]);
      if (!associationResponse || !roleResponse) throw new Error(t("users.permissions.errors.session"));
      const [associationBody, roleBody] = await Promise.all([payload(associationResponse), payload(roleResponse)]);
      if (!associationResponse.ok) throw new Error(responseError(associationResponse, associationBody, t("users.permissions.errors.loadAssociation"), t));
      if (!roleResponse.ok) throw new Error(responseError(roleResponse, roleBody, t("users.permissions.errors.loadRoles"), t));
      const nextAssociations = normalizeUserRoleAssociations(associationBody);
      const nextRoles = normalizePermissionRoles(roleBody);
      if (!nextAssociations || nextAssociations.some((item) => item.userId !== userId) || !nextRoles) throw new Error(t("users.permissions.errors.invalidData"));
      setAssociations(nextAssociations); setRoles(nextRoles); setAssignmentRequiresRefresh(false);
      if (nextAssociations.length === 1) { setSelectedRoleId(nextAssociations[0].roleId); await loadGrants(nextAssociations[0].roleId); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("users.permissions.errors.loadAssociation")); }
    finally { setLoading(false); }
  }, [fetchWithAuth, loadGrants, t, userId]);

  useEffect(() => {
    void load();
    return () => { grantsRequest.current += 1; };
  }, [load]);
  const activeRoles = useMemo(() => roles.filter((role) => role.isActive), [roles]);
  const unavailableAssignedRole = assigned && !roles.some((role) => role.id === assigned.roleId)
    ? { id: assigned.roleId, name: assigned.roleName || t("users.permissions.roleUnavailable", { id: assigned.roleId }), isActive: false }
    : null;
  const roleOptions = useMemo(() => {
    const available = activeRoles.map((role) => ({ value: String(role.id), label: role.name, searchText: role.name, sortLabel: role.name }));
    const assignedOption = assigned && !roles.some((role) => role.id === assigned.roleId)
      ? [{ value: String(assigned.roleId), label: assigned.roleName || t("users.permissions.roleUnavailable", { id: assigned.roleId }), searchText: assigned.roleName || String(assigned.roleId), sortLabel: assigned.roleName || String(assigned.roleId), disabled: true }]
      : assigned && roles.some((role) => role.id === assigned.roleId && !role.isActive)
        ? [{ value: String(assigned.roleId), label: roles.find((role) => role.id === assigned.roleId)!.name + " — " + t("users.status.inactive"), searchText: roles.find((role) => role.id === assigned.roleId)!.name, sortLabel: roles.find((role) => role.id === assigned.roleId)!.name, disabled: true }]
        : [];
    return [...assignedOption, ...available];
  }, [activeRoles, assigned, roles, t]);
  const grouped = useMemo(() => groupInheritedPermissions(grants), [grants]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return grouped.filter((resource) => resource.resourceName.toLocaleLowerCase().includes(needle) ||
      resource.actionNames.some((action) => action.toLocaleLowerCase().includes(needle)));
  }, [grouped, query]);
  const sorted = useMemo(() => [...filtered].sort((left, right) => {
    const a = sortBy === "actions" ? left.actionNames.join(", ") : left.resourceName;
    const b = sortBy === "actions" ? right.actionNames.join(", ") : right.resourceName;
    return a.localeCompare(b) * (sortDirection === "asc" ? 1 : -1) || left.resourceId - right.resourceId;
  }), [filtered, sortBy, sortDirection]);
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const pageButtons = useMemo(() => {
    const start = Math.max(1, Math.min(page - 2, totalPages - 4));
    return Array.from({ length: Math.min(5, totalPages) }, (_, index) => start + index);
  }, [page, totalPages]);
  const visibleResources = useMemo(() => sorted.slice((page - 1) * pageSize, page * pageSize), [page, pageSize, sorted]);
  const columns = useMemo<HubGridColumn<InheritedPermissionResource>[]>(() => [
    { key: "resource", label: t("users.permissions.resource"), headerClassName: "w-[30%]", cellClassName: "break-words text-left align-top" },
    { key: "actions", label: t("users.permissions.actions"), headerClassName: "w-[70%]", cellClassName: "whitespace-normal break-words text-left align-top" },
  ], [t]);
  const densityOptions = useMemo(() => [
    { key: "compact" as RowDensity, label: t("users.grid.density.slow") },
    { key: "medium" as RowDensity, label: t("users.grid.density.medium") },
    { key: "expanded" as RowDensity, label: t("users.grid.density.expanded") },
  ], [t]);

  const removeRole = async () => {
    if (!assigned || !canDelete || self || inconsistent || saving || saveInFlight.current) return;
    const association = assigned;
    saveInFlight.current = true; setSaving(true); setAssignmentRequiresRefresh(true);
    try {
      const current = await fetchWithAuth("/api/gerit/v1/user-roles/user/" + userId, { method: "GET", cache: "no-store" });
      if (!current) throw new Error(t("users.permissions.errors.session"));
      const currentBody = await payload(current);
      if (!current.ok) throw new Error(responseError(current, currentBody, t("users.permissions.errors.loadAssociation"), t));
      const persisted = normalizeUserRoleAssociations(currentBody);
      if (!persisted || persisted.length !== 1 || persisted[0].id !== association.id || persisted[0].roleId !== association.roleId || persisted[0].userId !== userId) {
        setAssociations(persisted ?? []);
        if (persisted?.length === 1) { setSelectedRoleId(persisted[0].roleId); await loadGrants(persisted[0].roleId); }
        throw new Error(t("users.permissions.errors.conflict"));
      }
      const deleted = await fetchWithAuth(`/api/gerit/v1/user-roles/users/${userId}/roles/${association.roleId}`, { method: "DELETE" });
      if (!deleted) throw new Error(t("users.permissions.errors.removeUnknown"));
      const body = await payload(deleted);
      if (![200, 204, 410].includes(deleted.status)) throw new Error(responseError(deleted, body, t("users.permissions.errors.remove"), t));
      const verify = await fetchWithAuth("/api/gerit/v1/user-roles/user/" + userId, { method: "GET", cache: "no-store" });
      if (!verify?.ok) throw new Error(t("users.permissions.errors.verifyRemove"));
      const remaining = normalizeUserRoleAssociations(await payload(verify));
      if (!remaining || remaining.length !== 0) {
        if (remaining) setAssociations(remaining);
        throw new Error(t("users.permissions.errors.verifyRemove"));
      }
      grantsRequest.current += 1;
      setAssociations([]); setSelectedRoleId(null); setGrants([]); setGrantsRoleId(null); setAssignmentRequiresRefresh(false); setRemoveOpen(false);
      toast({ title: t("users.toasts.successTitle"), description: t("users.permissions.roleRemoved", { role: association.roleName ?? assignedProfileName ?? "" }) });
    } catch (reason) {
      try {
        const refresh = await fetchWithAuth("/api/gerit/v1/user-roles/user/" + userId, { method: "GET", cache: "no-store" });
        const fresh = refresh?.ok ? normalizeUserRoleAssociations(await payload(refresh)) : null;
        if (fresh) {
          setAssociations(fresh); setAssignmentRequiresRefresh(false);
          if (fresh.length === 1) { setSelectedRoleId(fresh[0].roleId); await loadGrants(fresh[0].roleId); }
          else { setSelectedRoleId(null); setGrants([]); setGrantsRoleId(null); }
        }
      } catch { /* State remains locked until the user explicitly reloads. */ }
      toast({ title: t("users.toasts.errorTitle"), description: reason instanceof Error ? reason.message : t("users.permissions.errors.remove"), variant: "destructive" });
      setRemoveOpen(false);
    } finally { saveInFlight.current = false; setSaving(false); }
  };
  const saveRole = async () => {
    if (!canSaveSelection || saveInFlight.current || !selectedRole) return;
    saveInFlight.current = true;
    setSaving(true); setError(null);
    try {
      setAssignmentRequiresRefresh(true);
      const currentResponse = await fetchWithAuth("/api/gerit/v1/user-roles/user/" + userId, { method: "GET", cache: "no-store" });
      if (!currentResponse) throw new Error(t("users.permissions.errors.session"));
      const currentBody = await payload(currentResponse);
      if (!currentResponse.ok) throw new Error(responseError(currentResponse, currentBody, t("users.permissions.errors.loadAssociation"), t));
      const currentAssociations = normalizeUserRoleAssociations(currentBody);
      if (!currentAssociations || currentAssociations.some((item) => item.userId !== userId)) throw new Error(t("users.permissions.errors.invalidData"));
      if (assigned && (currentAssociations.length !== 1 || currentAssociations[0].roleId !== assigned.roleId ||
          !assigned.id || currentAssociations[0].id !== assigned.id)) {
        setAssociations(currentAssociations);
        if (currentAssociations.length === 1) {
          setSelectedRoleId(currentAssociations[0].roleId);
          await loadGrants(currentAssociations[0].roleId);
        }
        throw new Error(t("users.permissions.errors.conflict"));
      }
      if (!assigned && currentAssociations.length !== 0) {
        setAssociations(currentAssociations);
        if (currentAssociations.length === 1) {
          setSelectedRoleId(currentAssociations[0].roleId);
          await loadGrants(currentAssociations[0].roleId);
        }
        throw new Error(t("users.permissions.errors.conflict"));
      }

      const replacing = assigned !== null;
      const response = await fetchWithAuth(
        replacing ? "/api/gerit/v1/user-roles/user/" + userId + "/" : "/api/gerit/v1/user-roles/",
        {
          method: replacing ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(replacing ? { roleId: selectedRole.id } : { userId, roleId: selectedRole.id }),
        },
      );
      if (!response) throw new Error(t("users.permissions.errors.session"));
      const body = await payload(response);
      if (!response.ok) throw new Error(responseError(response, body, replacing ? t("users.permissions.errors.update") : t("users.permissions.errors.assign"), t));
      const updatedId = isRecord(body) && Number.isInteger(body.id) ? Number(body.id) : null;
      const updatedUserId = isRecord(body) && Number.isInteger(body.userId) ? Number(body.userId) : null;
      const updatedRoleId = isRecord(body) && Number.isInteger(body.roleId) ? Number(body.roleId) : null;
      if (replacing && (!assigned?.id || updatedId !== assigned.id || updatedUserId !== userId || updatedRoleId !== selectedRole.id)) {
        throw new Error(t("users.permissions.errors.verify"));
      }
      const verify = await fetchWithAuth("/api/gerit/v1/user-roles/user/" + userId, { method: "GET", cache: "no-store" });
      if (!verify) throw new Error(t("users.permissions.errors.verify"));
      const verified = verify.ok ? normalizeUserRoleAssociations(await payload(verify)) : null;
      if (!verified || verified.length !== 1 || verified[0].userId !== userId || verified[0].roleId !== selectedRole.id ||
          replacing && verified[0].id !== assigned?.id || replacing && updatedId !== verified[0].id) throw new Error(t("users.permissions.errors.verify"));
      setAssociations(verified); setAssignmentRequiresRefresh(false);
      if (!await loadGrants(verified[0].roleId)) throw new Error(t("users.permissions.errors.loadPermissions"));
      toast({ title: t("users.toasts.successTitle"), description: t(replacing ? "users.permissions.roleUpdated" : "users.permissions.roleAssigned", { role: selectedRole.name }) });
    } catch (reason) {
      const message = reason instanceof TypeError
        ? t("users.permissions.errors.network")
        : reason instanceof Error ? reason.message : t(assigned ? "users.permissions.errors.update" : "users.permissions.errors.assign");
      toast({ title: t("users.toasts.errorTitle"), description: message, variant: "destructive" });
    }
    finally { saveInFlight.current = false; setSaving(false); }
  };
  if (loading) return <section data-testid="user-permissions-panel" role="status" className="rounded-sm border border-border bg-surface p-8 text-center text-sm text-muted-foreground"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-primary" />{t("users.permissions.loading")}</section>;

  return <section data-testid="user-permissions-panel" className="space-y-5 rounded-sm border border-border bg-surface p-5 sm:p-6">
    {error && <p role="alert" className="rounded-sm border border-destructive/40 bg-card p-4 text-sm text-destructive">{error}</p>}

    {!error && associations?.length === 0 && <p data-testid="user-role-empty" className="text-sm text-muted-foreground">{t("users.permissions.noRole")}</p>}
    {inconsistent && <p data-testid="user-role-inconsistent" role="alert" className="rounded-sm border border-destructive/40 bg-card p-4 text-sm text-destructive">{t("users.permissions.multipleRoles")}</p>}
    {assignmentRequiresRefresh && <div data-testid="user-role-state-unknown" className="rounded-sm border border-destructive/40 bg-card p-4 text-sm text-destructive"><p role="alert">{t("users.permissions.assignmentStateUnknown")}</p><button type="button" className="mt-3 underline" onClick={() => void load()} disabled={loading}>{t("users.permissions.refreshAssociation")}</button></div>}
    {!inconsistent && <div className="space-y-3">
      {self && <p role="alert" className="rounded-sm border border-destructive/40 bg-card p-4 text-sm text-destructive">{t("users.permissions.selfAssignmentBlocked")}</p>}
      <HubSelect id="user-permissions-role" testId="user-permissions-role" label={t("users.permissions.roleLabel")} placeholder={t("users.permissions.selectRole")}
        options={roleOptions}
        value={selectedRoleId === null ? undefined : String(selectedRoleId)}
        onValueChange={(value) => {
          if (!canRead || saving || assignmentRequiresRefresh) return;
          const id = Number(value);
          if (!Number.isInteger(id) || !activeRoles.some((role) => role.id === id)) return;
          setError(null);
          setSelectedRoleId(id); void loadGrants(id);
        }}
        disabled={!canRead || saving || assignmentRequiresRefresh || activeRoles.length === 0} searchable />
      {associations?.length === 0 && selectedRole && <p data-testid="user-role-pending" role="status" className="text-sm text-muted-foreground">{t("users.permissions.pendingRole", { role: selectedRole.name })}</p>}
      {assigned && selectedRoleId === assigned.roleId && <p data-testid="user-role-assigned-status" role="status" className="text-sm text-muted-foreground">{t("users.permissions.assignedRoleSelected", { role: selectedRole?.name ?? unavailableAssignedRole?.name ?? String(assigned.roleId) })}</p>}
      {hasPendingReplacement && selectedRole && <p data-testid={canSaveSelection ? "user-role-replacement-pending" : "user-role-preview-only"} role="status" className="text-sm text-muted-foreground">
        {canSaveSelection
          ? t("users.permissions.replacementPending", { current: assignedProfileName ?? String(assigned?.roleId), role: selectedRole.name })
          : t("users.permissions.previewOnly", { role: selectedRole.name })}
      </p>}
      {activeRoles.length === 0 && <p className="text-sm text-muted-foreground">{t("users.permissions.noAssignableRoles")}</p>}
    </div>}
    {grantsLoading && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{t("users.permissions.loadingPermissions")}</p>}
    {grantsError && <p role="alert" className="rounded-sm border border-destructive/40 bg-card p-4 text-sm text-destructive">{grantsError}</p>}
    {!grantsLoading && !grantsError && grantsRoleId !== null && <div data-testid="user-role-permissions" data-role-id={grantsRoleId} className="space-y-3">
      <div data-testid="user-permissions-matrix">
        <HubGrid columns={columns} items={visibleResources}
          renderRowCells={(resource) => [resource.resourceName, resource.actionNames.join(", ")]}
          rowDensity={rowDensity} densityOptions={densityOptions} onDensityChange={setRowDensity}
          sortBy={sortBy} sortDirection={sortDirection}
          onSort={(key) => {
            if (key !== "resource" && key !== "actions") return;
            setSortDirection((current) => sortBy === key ? current === "asc" ? "desc" : "asc" : "asc");
            setSortBy(key);
            setPage(1);
          }}
          statusFilter="all" statusFilterOptions={[{ value: "all", label: t("users.filters.all") }]}
          onStatusFilterChange={() => undefined} statusFilterLabel={t("users.filters.statusLabel")} statusFilterDisabled
          searchValue={query} onSearchChange={(value) => { setQuery(value); setPage(1); }}
          searchPlaceholder={t("users.permissions.searchResourceOrAction")}
          loading={false} loadingText={t("users.permissions.loadingPermissions")}
          emptyText={t(query.trim() ? "users.permissions.noSearchResults" : "users.permissions.noPermissions")}
          pageCaption={t("hubgrid.itemsLabel", { count: sorted.length })} page={page} totalPages={totalPages}
          pageButtons={pageButtons} onPageChange={setPage} pageSize={pageSize} pageSizeOptions={[10, 20, 50, 100, 500, 1000]}
          onPageSizeChange={(value) => { setPageSize(value); setPage(1); }}
          paginationPreviousLabel={t("users.pagination.previous")} paginationNextLabel={t("users.pagination.next")}
          paginationPageLabel={t("users.pagination.page")} paginationPerPageLabel={t("users.pagination.perPage")}
          getRowKey={(resource) => resource.resourceId} />
      </div>
    </div>}
    <div data-testid="user-permissions-actions" className="flex flex-wrap justify-start gap-3">
      <button type="button" onClick={() => router.push("/users/")} disabled={saving} className="inline-flex items-center gap-2 rounded-sm border border-input bg-card px-6 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-ring hover:text-primary disabled:opacity-50"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{t("users.actions.back")}</button>
      <button data-testid="user-permissions-remove-button" type="button" onClick={() => setRemoveOpen(true)} disabled={!assigned || !canDelete || self || inconsistent || saving || assignmentRequiresRefresh || !mayManageAssignedProfile} className="inline-flex items-center gap-2 rounded-sm border border-destructive/50 bg-card px-6 py-2.5 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-50">{t("users.permissions.removeRole")}</button>
      <button data-testid="user-permissions-save-button" type="button" onClick={() => void saveRole()} disabled={!canSaveSelection} className="inline-flex items-center gap-2 rounded-sm bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50">
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}{t("users.actions.save")}
      </button>
    </div>
      <HubConfirmDialog open={removeOpen} onOpenChange={(open) => { if (!saving) setRemoveOpen(open); }} title={t("users.permissions.removeTitle")} description={t("users.permissions.removeConfirm", { role: assignedProfileName ?? "" })} confirmLabel={t("users.permissions.removeRole")} cancelLabel={t("users.actions.cancel")} variant="destructive" loading={saving} onConfirm={removeRole} />
  </section>;
}
