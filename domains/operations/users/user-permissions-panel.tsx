"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Search, ShieldCheck } from "lucide-react";
import { useTranslation } from "@/platform/i18n";
import { HubSelect, Input } from "@/shared/ui";

import type { UserPermissionsRole as Role, UserRoleAssociation as Association, InheritedPermission as Grant } from "@/domains/operations/users/user-permissions-contract";
import { normalizePermissionRoles, normalizeUserRoleAssociations, normalizeInheritedPermissions } from "@/domains/operations/users/user-permissions-contract";
type FetchWithAuth = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response | null>;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
async function payload(response: Response) { return response.json().catch(() => null) as Promise<unknown>; }
function errorText(value: unknown, fallback: string) {
  if (!isRecord(value)) return fallback;
  for (const candidate of [value.message, value.error, value.title]) if (typeof candidate === "string" && candidate.trim()) return candidate;
  return fallback;
}
export function UserPermissionsPanel({ userId, currentUserId, canAssign, fetchWithAuth }: {
  userId: number; currentUserId: number | null; canAssign: boolean; fetchWithAuth: FetchWithAuth;
}) {
  const { t } = useTranslation();
  const [roles, setRoles] = useState<Role[]>([]);
  const [associations, setAssociations] = useState<Association[] | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [grantsRoleId, setGrantsRoleId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [grantsLoading, setGrantsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [assignmentRequiresRefresh, setAssignmentRequiresRefresh] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [grantsError, setGrantsError] = useState<string | null>(null);
  const assigned = associations?.length === 1 ? associations[0] : null;
  const inconsistent = (associations?.length ?? 0) > 1;
  const self = currentUserId === userId;

  const loadGrants = useCallback(async (roleId: number) => {
    setGrantsLoading(true); setGrantsError(null); setGrants([]); setGrantsRoleId(null);
    try {
      const response = await fetchWithAuth("/api/gerit/v1/role-permissions/role/" + roleId, { method: "GET", cache: "no-store" });
      if (!response) throw new Error(t("users.permissions.errors.session"));
      const body = await payload(response);
      if (!response.ok) throw new Error(errorText(body, response.status === 401 ? t("users.permissions.errors.unauthorized") : response.status === 403 ? t("users.permissions.errors.forbidden") : t("users.permissions.errors.loadPermissions")));
      const normalized = normalizeInheritedPermissions(body);
      if (!normalized || normalized.some((grant) => grant.roleId !== roleId)) throw new Error(t("users.permissions.errors.invalidPermissions"));
      setGrants(normalized); setGrantsRoleId(roleId);
    } catch (reason) { setGrantsError(reason instanceof Error ? reason.message : t("users.permissions.errors.loadPermissions")); }
    finally { setGrantsLoading(false); }
  }, [fetchWithAuth, t]);

  const load = useCallback(async () => {
    setLoading(true); setError(null); setAssociations(null); setSelectedRoleId(null); setGrants([]); setGrantsRoleId(null);
    try {
      const [associationResponse, roleResponse] = await Promise.all([
        fetchWithAuth("/api/gerit/v1/user-roles/user/" + userId, { method: "GET", cache: "no-store" }),
        fetchWithAuth("/api/gerit/v1/roles/", { method: "GET", cache: "no-store" }),
      ]);
      if (!associationResponse || !roleResponse) throw new Error(t("users.permissions.errors.session"));
      const [associationBody, roleBody] = await Promise.all([payload(associationResponse), payload(roleResponse)]);
      if (!associationResponse.ok) throw new Error(errorText(associationBody, associationResponse.status === 401 ? t("users.permissions.errors.unauthorized") : associationResponse.status === 403 ? t("users.permissions.errors.forbidden") : t("users.permissions.errors.loadAssociation")));
      if (!roleResponse.ok) throw new Error(errorText(roleBody, roleResponse.status === 401 ? t("users.permissions.errors.unauthorized") : roleResponse.status === 403 ? t("users.permissions.errors.forbidden") : t("users.permissions.errors.loadRoles")));
      const nextAssociations = normalizeUserRoleAssociations(associationBody);
      const nextRoles = normalizePermissionRoles(roleBody);
      if (!nextAssociations || nextAssociations.some((item) => item.userId !== userId) || !nextRoles) throw new Error(t("users.permissions.errors.invalidData"));
      setAssociations(nextAssociations); setRoles(nextRoles); setAssignmentRequiresRefresh(false);
      if (nextAssociations.length === 1) { setSelectedRoleId(nextAssociations[0].roleId); await loadGrants(nextAssociations[0].roleId); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("users.permissions.errors.loadAssociation")); }
    finally { setLoading(false); }
  }, [fetchWithAuth, loadGrants, t, userId]);

  useEffect(() => { void load(); }, [load]);
  const activeRoles = useMemo(() => roles.filter((role) => role.isActive), [roles]);
  const selectedRole = roles.find((role) => role.id === selectedRoleId) ?? null;
  const filtered = useMemo(() => grants.filter((grant) => grant.resourceName.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())), [grants, query]);
  const grouped = useMemo(() => {
    const result = new Map<string, Grant[]>();
    for (const grant of filtered) result.set(grant.resourceName, [...(result.get(grant.resourceName) ?? []), grant]);
    return [...result.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [filtered]);

  const assign = async () => {
    if (!canAssign || self || saving || assignmentRequiresRefresh || associations?.length !== 0 || !selectedRole || grantsRoleId !== selectedRole.id) return;
    setSaving(true); setError(null);
    try {
      setAssignmentRequiresRefresh(true);
      const currentResponse = await fetchWithAuth("/api/gerit/v1/user-roles/user/" + userId, { method: "GET", cache: "no-store" });
      if (!currentResponse) throw new Error(t("users.permissions.errors.session"));
      const currentBody = await payload(currentResponse);
      if (!currentResponse.ok) throw new Error(errorText(currentBody, currentResponse.status === 401 ? t("users.permissions.errors.unauthorized") : currentResponse.status === 403 ? t("users.permissions.errors.forbidden") : t("users.permissions.errors.loadAssociation")));
      const currentAssociations = normalizeUserRoleAssociations(currentBody);
      if (!currentAssociations || currentAssociations.some((item) => item.userId !== userId)) throw new Error(t("users.permissions.errors.invalidData"));
      if (currentAssociations.length > 0) {
        setAssociations(currentAssociations);
        if (currentAssociations.length === 1) {
          setSelectedRoleId(currentAssociations[0].roleId);
          await loadGrants(currentAssociations[0].roleId);
        }
        throw new Error(t("users.permissions.errors.conflict"));
      }

      const response = await fetchWithAuth("/api/gerit/v1/user-roles/", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, roleId: selectedRole.id }),
      });
      if (!response) throw new Error(t("users.permissions.errors.session"));
      const body = await payload(response);
      if (!response.ok) throw new Error(errorText(body, response.status === 401 ? t("users.permissions.errors.unauthorized") : response.status === 403 ? t("users.permissions.errors.forbidden") : response.status === 409 ? t("users.permissions.errors.conflict") : t("users.permissions.errors.assign")));
      const verify = await fetchWithAuth("/api/gerit/v1/user-roles/user/" + userId, { method: "GET", cache: "no-store" });
      if (!verify) throw new Error(t("users.permissions.errors.verify"));
      const verified = verify.ok ? normalizeUserRoleAssociations(await payload(verify)) : null;
      if (!verified || verified.length !== 1 || verified[0].userId !== userId || verified[0].roleId !== selectedRole.id) throw new Error(t("users.permissions.errors.verify"));
      setAssociations(verified); setAssignmentRequiresRefresh(false);
      await loadGrants(verified[0].roleId);
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("users.permissions.errors.assign")); }
    finally { setSaving(false); }
  };
  if (loading) return <section data-testid="user-permissions-panel" role="status" className="rounded-sm border border-border bg-surface p-8 text-center text-sm text-muted-foreground"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-primary" />{t("users.permissions.loading")}</section>;

  return <section data-testid="user-permissions-panel" className="space-y-5 rounded-sm border border-border bg-surface p-5 sm:p-6">
    <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" /><h2 className="text-lg font-semibold text-foreground">{t("users.permissions.title")}</h2></div>
    {error && <p role="alert" className="rounded-sm border border-destructive/40 bg-card p-4 text-sm text-destructive">{error}</p>}
    {!error && associations?.length === 0 && <p data-testid="user-role-empty" className="text-sm text-muted-foreground">{t("users.permissions.noRole")}</p>}
    {inconsistent && <p data-testid="user-role-inconsistent" role="alert" className="rounded-sm border border-destructive/40 bg-card p-4 text-sm text-destructive">{t("users.permissions.multipleRoles")}</p>}
    {assignmentRequiresRefresh && <div className="rounded-sm border border-destructive/40 bg-card p-4 text-sm text-destructive"><p role="alert">{t("users.permissions.assignmentStateUnknown")}</p><button type="button" className="mt-3 underline" onClick={() => void load()} disabled={loading}>{t("users.permissions.refreshAssociation")}</button></div>}
    {assigned && <div data-testid="user-role-persisted" className="rounded-sm border border-border bg-card p-4">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("users.permissions.assignedRole")}</span>
      <p className="mt-1 font-medium text-foreground">{assigned.roleName || t("users.permissions.roleUnavailable", { id: assigned.roleId })}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t("users.permissions.replacementUnavailable")}</p>
    </div>}
    {associations?.length === 0 && !inconsistent && <div className="space-y-3">
      {self && <p role="alert" className="rounded-sm border border-destructive/40 bg-card p-4 text-sm text-destructive">{t("users.permissions.selfAssignmentBlocked")}</p>}
      <HubSelect id="user-permissions-role" testId="user-permissions-role" label={t("users.permissions.roleLabel")} placeholder={t("users.permissions.selectRole")}
        options={activeRoles.map((role) => ({ value: String(role.id), label: role.name, searchText: role.name, sortLabel: role.name }))}
        value={selectedRoleId === null ? undefined : String(selectedRoleId)}
        onValueChange={(value) => {
          if (!canAssign || self || associations?.length !== 0) return;
          const id = Number(value);
          if (!Number.isInteger(id) || !activeRoles.some((role) => role.id === id)) return;
          setSelectedRoleId(id); void loadGrants(id);
        }}
        disabled={!canAssign || self || saving || assignmentRequiresRefresh || activeRoles.length === 0} searchable />
      {selectedRole && <p data-testid="user-role-pending" role="status" className="text-sm text-muted-foreground">{t("users.permissions.pendingRole", { role: selectedRole.name })}</p>}
      {canAssign && <button type="button" onClick={() => void assign()} disabled={!selectedRole || saving || assignmentRequiresRefresh || grantsRoleId !== selectedRoleId || grantsLoading || self}
        className="inline-flex items-center gap-2 rounded-sm bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50">
        {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{t("users.permissions.assign")}
      </button>}
      {activeRoles.length === 0 && <p className="text-sm text-muted-foreground">{t("users.permissions.noAssignableRoles")}</p>}
    </div>}
    {grantsLoading && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{t("users.permissions.loadingPermissions")}</p>}
    {grantsError && <p role="alert" className="rounded-sm border border-destructive/40 bg-card p-4 text-sm text-destructive">{grantsError}</p>}
    {!grantsLoading && !grantsError && grantsRoleId !== null && <div data-testid="user-role-permissions" className="space-y-3">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div><h3 className="font-semibold text-foreground">{t("users.permissions.inheritedTitle")}</h3>
          <p className="text-sm text-muted-foreground">{assigned ? t("users.permissions.persistedSource", { role: assigned.roleName || String(assigned.roleId) }) : t("users.permissions.previewOnly", { role: selectedRole?.name ?? "" })}</p>
        </div>
        <label className="relative w-full sm:max-w-xs"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("users.permissions.searchResources")} placeholder={t("users.permissions.searchResources")} className="pl-10" />
        </label>
      </div>
      {grouped.length === 0 ? <p className="rounded-sm border border-border bg-card p-4 text-sm text-muted-foreground">{t(query ? "users.permissions.noSearchResults" : "users.permissions.noPermissions")}</p> :
        <div className="overflow-x-auto rounded-sm border border-border"><table className="w-full border-collapse text-sm" data-testid="user-permissions-matrix">
          <thead><tr className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground"><th scope="col" className="px-4 py-3">{t("users.permissions.resource")}</th><th scope="col" className="px-4 py-3">{t("users.permissions.actions")}</th></tr></thead>
          <tbody>{grouped.map(([resource, items]) => <tr key={resource} className="border-t border-border/70">
            <th scope="row" className="px-4 py-3 text-left font-medium text-foreground">{resource}</th><td className="px-4 py-3 text-foreground">{items.map((item) => item.actionName).join(", ")}</td>
          </tr>)}</tbody>
        </table></div>}
    </div>}
  </section>;
}
