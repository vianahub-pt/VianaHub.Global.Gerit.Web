"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/platform/auth";
import { useTranslation } from "@/platform/i18n";
import { SUPPORTED_LANGUAGES, type Language } from "@/platform/i18n/language";
import { useToast } from "@/shared/feedback";
import { HubGrid, type HubGridColumn, type RowDensity } from "@/shared/hub-grid";
import { Button, ConfirmDialog, HubSelect, HubSwitch, Input, Textarea } from "@/shared/ui";
import { ArrowLeft, FileUp, Loader2, Power, PowerOff, Save, SquarePen, Trash2, UserRoundPlus } from "lucide-react";

type CatalogKind = "address-types" | "status-types" | "visit-status" | "file-types";
type CatalogRow = { id: number; name: string; code?: string; mimeType?: string; extension?: string; isActive: boolean; statusDomainId?: number; displayOrder?: number; isSystem?: boolean };
type FormValues = { name: string; description: string; mimeType: string; extension: string; displayOrder: string; isSystem: boolean; isActive: boolean };
const languages = SUPPORTED_LANGUAGES;
const emptyTranslations = () => Object.fromEntries(languages.map((language) => [language, { name: "", description: "" }])) as Record<Language, { name: string; description: string }>;
const emptyForm: FormValues = { name: "", description: "", mimeType: "", extension: "", displayOrder: "0", isSystem: false, isActive: true };
const MANAGER_ROLES = ["admin", "backoffice", "manager"];
const resources: Record<CatalogKind, string> = {
  "address-types": "AddressTypes",
  "status-types": "StatusDomains",
  "visit-status": "StatusDefinitions",
  "file-types": "FileTypes",
};
const routes: Record<CatalogKind, string> = {
  "address-types": "/address-types",
  "status-types": "/status-types",
  "visit-status": "/visit-status",
  "file-types": "/file-types",
};
const apiEndpoints: Record<CatalogKind, string> = {
  "address-types": "/address-types",
  "status-types": "/status-domains",
  "visit-status": "/status-definitions",
  "file-types": "/file-types",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function normalizeRow(value: unknown): CatalogRow | null {
  if (!isRecord(value) || !Number.isInteger(value.id) || typeof value.isActive !== "boolean") return null;
  return {
    id: Number(value.id),
    name: typeof value.name === "string" ? value.name : typeof value.code === "string" ? value.code : "",
    ...(typeof value.code === "string" ? { code: value.code } : {}),
    ...(typeof value.mimeType === "string" ? { mimeType: value.mimeType } : {}),
    ...(typeof value.extension === "string" ? { extension: value.extension } : {}),
    isActive: value.isActive,
    ...(Number.isInteger(value.statusDomainId) ? { statusDomainId: Number(value.statusDomainId) } : {}),
    ...(Number.isInteger(value.displayOrder) ? { displayOrder: Number(value.displayOrder) } : {}),
    ...(typeof value.isSystem === "boolean" ? { isSystem: value.isSystem } : {}),
  };
}

export function ParameterizationPage({ kind, mode = "list", recordId }: { kind: CatalogKind; mode?: "list" | "form"; recordId?: number }) {
  const { fetchWithAuth, hasPermission, isAuthenticated, isHydrating, roles } = useAuth();
  const { t } = useTranslation();
  const { toast } = useToast();
  const router = useRouter();
  const resource = resources[kind];
  const endpoint = `/api/gerit/v1${apiEndpoints[kind]}`;
  const canManage = roles.some((role) => MANAGER_ROLES.includes(role.trim().toLowerCase()));
  const canReadVisitDomain = canManage && hasPermission("StatusDomains", "Read");
  const [items, setItems] = useState<CatalogRow[]>([]);
  const [visitDomainId, setVisitDomainId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [sortBy, setSortBy] = useState("Name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [density, setDensity] = useState<RowDensity>("medium");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [bulkUploading, setBulkUploading] = useState(false);
  const bulkInputRef = useRef<HTMLInputElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<CatalogRow | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(recordId ?? null);
  const [values, setValues] = useState<FormValues>(emptyForm);
  const [translationLanguage, setTranslationLanguage] = useState<Language>(languages[0]);
  const [translations, setTranslations] = useState<Record<Language, { name: string; description: string }>>(emptyTranslations);
  const languageOptions = useMemo(() => languages.map((language) => ({ value: language, label: t(`language.name.${language}`) })), [t]);
  const can = useCallback((action: string) => canManage && hasPermission(resource, action), [canManage, hasPermission, resource]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
        if (!can("Read")) {
        setItems([]); setTotalItems(0); setTotalPages(1);
        return;
      }
      let resolvedVisitDomainId: number | null = visitDomainId;
      if (kind === "visit-status") {
        if (!canReadVisitDomain) throw new Error(t("parameterization.errors.load"));
        const domainResponse = await fetchWithAuth("/api/gerit/v1/status-domains/", { method: "GET", cache: "no-store" });
        if (!domainResponse?.ok) throw new Error(t("parameterization.errors.load"));
        const domainPayload = await domainResponse.json().catch(() => null) as unknown;
        const domainList = Array.isArray(domainPayload) ? domainPayload : isRecord(domainPayload) && Array.isArray(domainPayload.items) ? domainPayload.items : [];
        const domainDetails = await Promise.all(domainList.filter((item): item is Record<string, unknown> => isRecord(item) && Number.isInteger(item.id)).map(async (item) => {
          const response = await fetchWithAuth(`/api/gerit/v1/status-domains/${Number(item.id)}/`, { method: "GET", cache: "no-store" });
          const detail = await response?.json().catch(() => null) as unknown;
          return response?.ok && isRecord(detail) ? detail : null;
        }));
        const matches = domainDetails.filter((item): item is Record<string, unknown> => isRecord(item) && item.code === "VISIT");
        if (matches.length !== 1 || !Number.isInteger(matches[0].id)) throw new Error(t("parameterization.errors.visitDomain"));
        resolvedVisitDomainId = Number(matches[0].id);
        setVisitDomainId(resolvedVisitDomainId);
      }
      const query = new URLSearchParams({ Search: search.trim(), PageNumber: String(page), PageSize: String(pageSize), SortBy: sortBy, SortDirection: sortDirection });
      if (filter !== "all") query.set("IsActive", filter === "active" ? "true" : "false");
      const response = kind === "visit-status"
        ? await fetchWithAuth(`${endpoint}/`, { method: "GET", cache: "no-store" })
        : await fetchWithAuth(`${endpoint}/paged/?${query.toString()}`, { method: "GET", cache: "no-store" });
      if (!response) return;
      const payload = await response.json().catch(() => null) as unknown;
      if (!response.ok) throw new Error(t("parameterization.errors.load"));
      const rawItems = Array.isArray(payload) ? payload : isRecord(payload) && Array.isArray(payload.items) ? payload.items : null;
      if (!rawItems) throw new Error(t("parameterization.errors.load"));
      let next = rawItems.map(normalizeRow).filter((item): item is CatalogRow => item !== null);
      if (kind === "visit-status") {
        if (resolvedVisitDomainId === null) throw new Error(t("parameterization.errors.visitDomain"));
        next = next.filter((item) => item.statusDomainId === resolvedVisitDomainId);
        if (search.trim()) next = next.filter((item) => `${item.name} ${item.code ?? ""}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
        if (filter !== "all") next = next.filter((item) => item.isActive === (filter === "active"));
        next.sort((left, right) => (left.displayOrder ?? 0) - (right.displayOrder ?? 0));
        const filteredCount = next.length;
        setTotalItems(filteredCount); setTotalPages(Math.max(1, Math.ceil(filteredCount / pageSize)));
        next = next.slice((page - 1) * pageSize, page * pageSize);
      } else {
        if (filter !== "all" && !isRecord(payload)) next = next.filter((item) => item.isActive === (filter === "active"));
      }
      setItems(next);
      if (kind !== "visit-status") {
        setTotalItems(isRecord(payload) && typeof payload.totalItems === "number" ? payload.totalItems : next.length);
        setTotalPages(isRecord(payload) && typeof payload.totalPages === "number" ? Math.max(1, payload.totalPages) : 1);
      }
    } catch (error) {
      setItems([]); setTotalItems(0); setTotalPages(1);
      toast({ title: t("parameterization.errors.title"), description: error instanceof Error ? error.message : t("parameterization.errors.load"), variant: "destructive" });
    } finally { setLoading(false); }
  }, [can, canReadVisitDomain, endpoint, fetchWithAuth, filter, kind, page, pageSize, search, sortBy, sortDirection, t, toast, visitDomainId]);

  const bulkUpload = async (file: File | null) => {
    if (!file || bulkUploading || (kind !== "address-types" && kind !== "file-types") || !can("Import")) return;
    if (!file.name.toLowerCase().endsWith(".csv") || file.size === 0) {
      toast({ title: t("parameterization.errors.title"), description: t("parameterization.bulk.csvOnly"), variant: "destructive" });
      return;
    }
    setBulkUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetchWithAuth(`${endpoint}/bulk-upload/`, { method: "POST", body });
      const payload = await response?.json().catch(() => null) as unknown;
      if (!response?.ok || payload !== true) throw new Error(t("parameterization.bulk.error"));
      toast({ title: t("parameterization.toasts.success"), description: t("parameterization.bulk.success") });
      await load();
    } catch (error) {
      toast({ title: t("parameterization.errors.title"), description: error instanceof Error ? error.message : t("parameterization.bulk.error"), variant: "destructive" });
    } finally { setBulkUploading(false); }
  };

  useEffect(() => { if (!isHydrating && isAuthenticated) void load(); }, [isAuthenticated, isHydrating, load]);

  useEffect(() => {
    if (editingId === null || !can("Read")) return;
    let active = true;
    void (async () => {
      try {
        const response = await fetchWithAuth(`${endpoint}/${editingId}/`, { method: "GET", cache: "no-store" });
        const payload = await response?.json().catch(() => null) as unknown;
        if (!response?.ok || !isRecord(payload) || !active) throw new Error(t("parameterization.errors.load"));
        setValues({ name: typeof payload.name === "string" ? payload.name : "", description: typeof payload.description === "string" ? payload.description : "", mimeType: typeof payload.mimeType === "string" ? payload.mimeType : "", extension: typeof payload.extension === "string" ? payload.extension : "", displayOrder: String(typeof payload.displayOrder === "number" ? payload.displayOrder : 0), isSystem: payload.isSystem === true, isActive: payload.isActive !== false });
      } catch (error) {
        if (active) toast({ title: t("parameterization.errors.title"), description: error instanceof Error ? error.message : t("parameterization.errors.load"), variant: "destructive" });
      }
    })();
    return () => { active = false; };
  }, [can, editingId, endpoint, fetchWithAuth, kind, t, toast]);

  const columns = useMemo<HubGridColumn<CatalogRow>[]>(() => [
    { key: "Name", label: t("parameterization.table.name") },
    ...(kind === "file-types" ? [{ key: "Code", label: t("parameterization.table.code") }] : []),
  ], [kind, t]);
  const pageButtons = useMemo(() => Array.from({ length: Math.min(totalPages, 5) }, (_, index) => Math.max(1, Math.min(totalPages - 4, page - 2)) + index), [page, totalPages]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const editing = editingId !== null;
    if (!can(editing ? "Update" : "Create") || (kind === "visit-status" && !canReadVisitDomain)) return;
    const body = editing && kind === "visit-status"
      ? { DisplayOrder: Number(values.displayOrder), IsSystem: values.isSystem, IsActive: values.isActive }
      : editing && kind === "file-types"
        ? { MimeType: values.mimeType.trim(), Extension: values.extension.trim(), IsActive: values.isActive }
        : editing
          ? { Name: values.name.trim(), Description: values.description.trim(), IsActive: values.isActive }
          : kind === "file-types"
      ? { MimeType: values.mimeType.trim(), Extension: values.extension.trim(), IsActive: values.isActive }
      : kind === "visit-status"
        ? { StatusDomainId: visitDomainId, DisplayOrder: Number(values.displayOrder), IsSystem: values.isSystem, IsActive: values.isActive, Translations: languages.filter((language) => translations[language].name.trim()).map((LanguageCode) => ({ LanguageCode, Name: translations[LanguageCode].name.trim(), Description: translations[LanguageCode].description.trim() || null })) }
        : { IsActive: values.isActive, Translations: languages.filter((language) => translations[language].name.trim()).map((LanguageCode) => ({ LanguageCode, Name: translations[LanguageCode].name.trim(), Description: translations[LanguageCode].description.trim() || null })) };
    if (!editing && kind !== "file-types" && !translations["en-US"].name.trim()) {
      toast({ title: t("parameterization.errors.title"), description: t("parameterization.errors.englishRequired"), variant: "destructive" }); return;
    }
    if (kind === "visit-status" && visitDomainId === null) return;
    setBusyId(-1);
    try {
      const response = await fetchWithAuth(editing ? `${endpoint}/${editingId}/` : `${endpoint}/`, { method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const payload = await response?.json().catch(() => null) as unknown;
      if (!response?.ok) throw new Error(isRecord(payload) && typeof payload.message === "string" ? payload.message : t("parameterization.errors.save"));
      toast({ title: t("parameterization.toasts.success"), description: t(editing ? "parameterization.toasts.updated" : "parameterization.toasts.created") });
      setEditingId(null);
      setValues(emptyForm); setTranslations(emptyTranslations());
      router.push(`${routes[kind]}/`);
    } catch (error) { toast({ title: t("parameterization.errors.title"), description: error instanceof Error ? error.message : t("parameterization.errors.save"), variant: "destructive" }); }
    finally { setBusyId(null); }
  };

  const toggle = async (item: CatalogRow) => {
    const action = item.isActive ? "Deactivate" : "Activate";
    if (!can(action)) return;
    setBusyId(item.id);
    try {
      const response = await fetchWithAuth(`${endpoint}/${item.id}/${item.isActive ? "deactivate" : "activate"}/`, { method: "PATCH" });
      if (!response?.ok) throw new Error(t("parameterization.errors.save"));
      toast({ title: t("parameterization.toasts.success"), description: t(`parameterization.toasts.${item.isActive ? "deactivated" : "activated"}`) });
      await load();
    } catch (error) { toast({ title: t("parameterization.errors.title"), description: error instanceof Error ? error.message : t("parameterization.errors.save"), variant: "destructive" }); }
    finally { setBusyId(null); }
  };
  const remove = async () => {
    if (!deleteTarget || !can("Delete")) return;
    setBusyId(deleteTarget.id);
    try {
      const response = await fetchWithAuth(`${endpoint}/${deleteTarget.id}/`, { method: "DELETE" });
      if (!response?.ok) throw new Error(t("parameterization.errors.delete"));
      toast({ title: t("parameterization.toasts.success"), description: t("parameterization.toasts.deleted") });
      setDeleteOpen(false); setDeleteTarget(null); await load();
    } catch (error) { toast({ title: t("parameterization.errors.title"), description: error instanceof Error ? error.message : t("parameterization.errors.delete"), variant: "destructive" }); }
    finally { setBusyId(null); }
  };

  const renderActions = (item: CatalogRow) => <div className="flex items-center justify-end gap-1">
    {can("Update") && can("Read") ? <Button type="button" variant="ghost" size="icon" className="h-8 w-8" disabled={busyId === item.id} onClick={(event) => { event.stopPropagation(); router.push(`${routes[kind]}/${item.id}/`); }} title={t("parameterization.actions.edit")} aria-label={t("parameterization.actions.edit")}><SquarePen className="h-4 w-4" aria-hidden="true" /></Button> : null}
    {can(item.isActive ? "Deactivate" : "Activate") ? <Button type="button" variant="ghost" size="icon" className="h-8 w-8" disabled={busyId === item.id} onClick={(event) => { event.stopPropagation(); void toggle(item); }} title={t(item.isActive ? "parameterization.actions.deactivate" : "parameterization.actions.activate")} aria-label={t(item.isActive ? "parameterization.actions.deactivate" : "parameterization.actions.activate")}>{busyId === item.id ? <Loader2 className="h-4 w-4 animate-spin" /> : item.isActive ? <PowerOff className="h-4 w-4 text-destructive" /> : <Power className="h-4 w-4 text-success" />}</Button> : null}
    {can("Delete") ? <Button type="button" variant="ghost" size="icon" className="h-8 w-8" disabled={busyId === item.id} onClick={(event) => { event.stopPropagation(); setDeleteTarget(item); setDeleteOpen(true); }} title={t("parameterization.actions.delete")} aria-label={t("parameterization.actions.delete")}><Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" /></Button> : null}
  </div>;

  return <div data-testid="parameterization-page-root" className="flex min-h-0 flex-1 flex-col overflow-hidden">
    <div className="gerit-calendar-scrollbar min-h-0 flex-1 overflow-auto bg-background px-4 py-4 sm:px-6 dark:bg-background">
    <div className="mb-5 overflow-hidden rounded-sm border border-border/80 bg-card shadow-none dark:border-border dark:bg-card dark:shadow-none"><div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 bg-muted px-6 py-5 dark:border-border dark:bg-muted"><div><h1 className="text-3xl font-semibold tracking-gerit-page-title text-foreground dark:text-foreground">{t(`parameterization.${kind}.title`)}</h1><p className="mt-1 text-sm uppercase tracking-gerit-overline text-muted-foreground dark:text-muted-foreground">{t(`parameterization.${kind}.subtitle`)}</p></div>{mode === "list" ? <div className="flex flex-wrap gap-2">{can("Import") && (kind === "address-types" || kind === "file-types") ? <><Button type="button" variant="outline" disabled={bulkUploading} onClick={() => bulkInputRef.current?.click()}>{bulkUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" aria-hidden="true" />}{t("parameterization.bulk.label")}</Button><input ref={bulkInputRef} type="file" accept=".csv,text/csv" className="sr-only" aria-label={t("parameterization.bulk.label")} disabled={bulkUploading} onChange={(event) => { void bulkUpload(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = ""; }} /></> : null}{can("Create") ? <Button type="button" onClick={() => router.push(`${routes[kind]}/new/`)}><UserRoundPlus className="h-4 w-4" aria-hidden="true" />{t("parameterization.actions.add")}</Button> : null}</div> : null}</div></div>
    {mode === "form" && can(editingId === null ? "Create" : "Update") && (kind !== "visit-status" || canReadVisitDomain) ? <section className="rounded-sm border border-border/80 bg-surface p-6 shadow-none dark:border-border dark:bg-surface dark:shadow-none">
      <h2 className="mb-4 text-lg font-medium text-foreground">{t(editingId === null ? "parameterization.actions.create" : "parameterization.actions.edit")}{editingId !== null ? ` #${editingId}` : ""}</h2>
      {editingId !== null && kind === "visit-status" ? <p className="mb-3 text-sm text-muted-foreground">{t("parameterization.translationEditUnavailable")}</p> : null}
      <form id={`${kind}-form`} onSubmit={(event) => void save(event)} className="space-y-6">
        {kind === "file-types" ? <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-sm text-foreground">{t("parameterization.fields.mimeType")}<Input required maxLength={200} value={values.mimeType} onChange={(event) => setValues({ ...values, mimeType: event.target.value })} /></label>
          <label className="space-y-1 text-sm text-foreground">{t("parameterization.fields.extension")}<Input required maxLength={20} value={values.extension} onChange={(event) => setValues({ ...values, extension: event.target.value })} /></label>
        </div> : <>
          {kind === "visit-status" ? <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm text-foreground">{t("parameterization.fields.displayOrder")}<Input type="number" min="0" value={values.displayOrder} onChange={(event) => setValues({ ...values, displayOrder: event.target.value })} /></label>
            <HubSwitch id="visit-status-system" label={t("parameterization.fields.system")} checked={values.isSystem} onCheckedChange={(checked) => setValues({ ...values, isSystem: checked })} disabled={busyId === -1} />
          </div> : null}
          <div>
          {editingId === null ? <fieldset className="space-y-3 rounded-md border border-border p-3 md:col-span-2">
            <legend className="px-1 text-sm font-medium text-foreground">{t("parameterization.fields.translation")}</legend>
            <HubSelect id={`${kind}-translation-language`} label={t("parameterization.fields.language")} options={languageOptions} value={translationLanguage} onValueChange={(value) => setTranslationLanguage(value as Language)} searchable />
            <label className="space-y-1 text-sm text-foreground">{t("parameterization.fields.name")}<Input required={translationLanguage === "en-US"} maxLength={200} value={translations[translationLanguage].name} onChange={(event) => setTranslations({ ...translations, [translationLanguage]: { ...translations[translationLanguage], name: event.target.value } })} /></label>
            <label className="space-y-1 text-sm text-foreground">{t("parameterization.fields.description")}<Textarea maxLength={500} rows={3} value={translations[translationLanguage].description} onChange={(event) => setTranslations({ ...translations, [translationLanguage]: { ...translations[translationLanguage], description: event.target.value } })} /></label>
          </fieldset> : kind !== "visit-status" ? <div className="grid gap-4 sm:grid-cols-12"><label className="space-y-1 text-sm text-foreground sm:col-span-8">{t("parameterization.fields.name")}<Input required maxLength={200} value={values.name} onChange={(event) => setValues({ ...values, name: event.target.value })} /></label><HubSwitch id={`${kind}-active-inline`} label={t("parameterization.fields.active")} checked={values.isActive} onCheckedChange={(checked) => setValues({ ...values, isActive: checked })} disabled={busyId === -1} /><label className="space-y-1 text-sm text-foreground sm:col-span-12">{t("parameterization.fields.description")}<Textarea maxLength={500} rows={3} value={values.description} onChange={(event) => setValues({ ...values, description: event.target.value })} /></label></div> : null}
          </div>
        </>}
        {editingId === null || kind === "visit-status" ? <HubSwitch id={`${kind}-active`} label={t("parameterization.fields.active")} checked={values.isActive} onCheckedChange={(checked) => setValues({ ...values, isActive: checked })} disabled={busyId === -1} /> : null}
      </form>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button type="button" variant="outline" onClick={() => router.push(`${routes[kind]}/`)} disabled={busyId === -1}><ArrowLeft className="h-4 w-4" aria-hidden="true" />{t("parameterization.actions.back")}</Button>
        <Button type="submit" form={`${kind}-form`} disabled={busyId === -1}><Save className="h-4 w-4" aria-hidden="true" />{busyId === -1 ? t("parameterization.loading") : t("parameterization.actions.save")}</Button>
      </div>
    </section> : null}
    {mode === "list" ? <section>
      <HubGrid columns={columns} items={items} renderRowCells={(item) => [<span key="name">{item.name}</span>, ...(kind === "file-types" ? [<span key="code">{item.extension ?? item.mimeType ?? item.code ?? "—"}</span>] : [])]} renderStatus={(item) => <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${item.isActive ? "bg-success-soft text-success-soft-foreground" : "bg-destructive-soft text-destructive-soft-foreground"}`}>{t(item.isActive ? "parameterization.fields.active" : "parameterization.fields.inactive")}</span>} statusColumnLabel={t("parameterization.table.status")} renderActions={renderActions} actionsColumnLabel={t("parameterization.table.actions")} rowDensity={density} densityOptions={[{ key: "compact", label: t("hubgrid.density.compact") }, { key: "medium", label: t("hubgrid.density.medium") }, { key: "expanded", label: t("hubgrid.density.expanded") }]} onDensityChange={setDensity} sortBy={sortBy} sortDirection={sortDirection} onSort={(column) => { setSortBy(column); setSortDirection(sortDirection === "asc" ? "desc" : "asc"); setPage(1); }} statusFilter={filter} statusFilterOptions={[{ value: "all", label: t("parameterization.filters.all") }, { value: "active", label: t("parameterization.filters.active") }, { value: "inactive", label: t("parameterization.filters.inactive") }]} onStatusFilterChange={(value) => { setFilter(value); setPage(1); }} statusFilterLabel={t("parameterization.filters.status")} searchValue={search} onSearchChange={(value) => { setSearch(value); setPage(1); }} searchPlaceholder={t("parameterization.filters.search")} loading={loading} loadingText={t("parameterization.loading")} emptyText={t("parameterization.empty")} pageCaption={t("hubgrid.itemsLabel", { count: totalItems })} page={page} totalPages={totalPages} pageButtons={pageButtons} onPageChange={setPage} pageSize={pageSize} pageSizeOptions={[10, 20, 50, 100]} onPageSizeChange={(value) => { setPageSize(value); setPage(1); }} paginationPreviousLabel={t("hubgrid.previous")} paginationNextLabel={t("hubgrid.next")} paginationPageLabel={t("hubgrid.page")} paginationPerPageLabel={t("hubgrid.perPage")} getRowKey={(item) => item.id} onRowClick={(item) => router.push(`${routes[kind]}/${item.id}/`)} />
    </section> : null}
    <ConfirmDialog open={deleteOpen} onOpenChange={setDeleteOpen} title={t("parameterization.actions.delete")} description={t("parameterization.confirm.delete", { name: deleteTarget?.name ?? "" })} confirmLabel={t("parameterization.actions.delete")} cancelLabel={t("parameterization.actions.cancel")} onConfirm={() => void remove()} />
    </div>
  </div>;
}
