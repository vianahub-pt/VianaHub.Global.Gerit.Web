"use client";

import clsx from "clsx";
import { ArrowLeft, Loader2, Save, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/platform/auth";
import { useTranslation } from "@/platform/i18n";
import { useToast } from "@/shared/feedback";
import { HubConfirmDialog } from "@/shared/ui/hub-confirm-dialog";
import { HubImage } from "@/shared/ui/hub-image";
import { HubSelect, type HubSelectOption } from "@/shared/ui/hub-select";
import { HubSwitch } from "@/shared/ui/hub-switch";
import { Input } from "@/shared/ui/input";
import { normalizeCreatedEquipmentId, normalizeEquipmentAssociation, normalizeEquipmentDetail, resolveEquipmentStatusDomain, toEquipmentPayload, uniqueEquipmentAssociationsById, validateEquipment, type EquipmentAssociation, type EquipmentDetail } from "@/domains/operations/equipments/equipments-contract";

interface EquipmentFormPageProps { equipmentId?: string }
interface FormState { name: string; equipmentTypeId: number | null; statusDefinitionId: number | null; statusDomainId: number | null; serialNumber: string; urlImage: string; isActive: boolean }
const EMPTY: FormState = { name: "", equipmentTypeId: null, statusDefinitionId: null, statusDomainId: null, serialNumber: "", urlImage: "", isActive: true };
const MANAGER_ROLES = ["admin", "backoffice", "manager"];

function errorMessage(payload: unknown, fallback: string) {
  if (typeof payload !== "object" || payload === null) return fallback;
  const body = payload as { message?: unknown; error?: unknown; title?: unknown; errors?: unknown };
  for (const value of [body.message, body.error, body.title]) if (typeof value === "string" && value.trim()) return value;
  if (typeof body.errors === "object" && body.errors !== null) for (const messages of Object.values(body.errors as Record<string, unknown>)) if (Array.isArray(messages) && typeof messages[0] === "string") return messages[0];
  return fallback;
}

async function pagedCatalog(fetchWithAuth: ReturnType<typeof useAuth>["fetchWithAuth"], path: string, search = "") {
  const base = new URLSearchParams({ PageNumber: "1", PageSize: "100", SortBy: "Name", SortDirection: "asc" });
  if (search) base.set("Search", search);
  const firstResponse = await fetchWithAuth(`/api/gerit/v1/${path}/paged/?${base}`, { method: "GET", cache: "no-store" });
  if (!firstResponse) throw new Error("Authentication required");
  const firstBody = await firstResponse.json().catch(() => null) as { items?: unknown; totalPages?: unknown } | null;
  if (!firstResponse.ok || !Array.isArray(firstBody?.items) || !Number.isSafeInteger(firstBody.totalPages) || Number(firstBody.totalPages) < 1 || Number(firstBody.totalPages) > 100) throw new Error("Catalog page could not be loaded");
  const items = [...firstBody.items];
  for (let page = 2; page <= Number(firstBody.totalPages); page += 1) {
    base.set("PageNumber", String(page));
    const response = await fetchWithAuth(`/api/gerit/v1/${path}/paged/?${base}`, { method: "GET", cache: "no-store" });
    if (!response) throw new Error("Authentication required");
    const body = await response.json().catch(() => null) as { items?: unknown } | null;
    if (!response.ok || !Array.isArray(body?.items)) throw new Error("Catalog page could not be loaded");
    items.push(...body.items);
  }
  const normalized = items.map(normalizeEquipmentAssociation);
  if (normalized.some((item) => item === null)) throw new Error("Catalog response did not match the published contract");
  return normalized as EquipmentAssociation[];
}

async function catalogDetail(fetchWithAuth: ReturnType<typeof useAuth>["fetchWithAuth"], path: string, id: number) {
  const response = await fetchWithAuth(`/api/gerit/v1/${path}/${id}/`, { method: "GET", cache: "no-store" });
  if (!response) return null;
  const payload = await response.json().catch(() => null) as unknown;
  return response.ok ? normalizeEquipmentAssociation(payload) : null;
}

export function EquipmentFormPage({ equipmentId }: EquipmentFormPageProps) {
  const editing = equipmentId !== undefined;
  const parsedId = editing ? Number(equipmentId) : null;
  const validId = parsedId !== null && Number.isSafeInteger(parsedId) && parsedId > 0;
  const { fetchWithAuth, hasPermission, isAuthenticated, isHydrating, roles } = useAuth();
  const { t } = useTranslation(); const { toast } = useToast(); const router = useRouter();
  const canManage = roles.some((role) => MANAGER_ROLES.includes(role.trim().toLowerCase()));
  const canCreate = canManage && hasPermission("Equipments", "Create");
  const canUpdate = canManage && hasPermission("Equipments", "Update");
  const canDelete = canManage && hasPermission("Equipments", "Delete");
  const [detail, setDetail] = useState<EquipmentDetail | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [types, setTypes] = useState<EquipmentAssociation[]>([]);
  const [definitions, setDefinitions] = useState<EquipmentAssociation[]>([]);
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true); const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false); const [deleteOpen, setDeleteOpen] = useState(false); const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const submitLock = useRef(false); const deleteLock = useRef(false);
  const selectedType = types.find((item) => item.id === form.equipmentTypeId) ?? null;
  const selectedDefinition = definitions.find((item) => item.id === form.statusDefinitionId) ?? null;
  const editable = editing ? canUpdate : canCreate;

  const load = useCallback(async () => {
    setLoading(true); setLoadError(null); setPendingImageFile(null);
    try {
      let loadedDetail: EquipmentDetail | null = null;
      if (editing) {
        if (!validId || parsedId === null) throw new Error(t("equipments.errors.invalidId"));
        const response = await fetchWithAuth(`/api/gerit/v1/equipments/${parsedId}/`, { method: "GET", cache: "no-store" });
        if (!response) return;
        const payload = await response.json().catch(() => null) as unknown;
        if (!response.ok) throw new Error(errorMessage(payload, response.status === 404 || response.status === 410 ? t("equipments.errors.notFound") : t("equipments.errors.loadDetail")));
        loadedDetail = normalizeEquipmentDetail(payload);
        if (!loadedDetail || loadedDetail.id !== parsedId) throw new Error(t("equipments.errors.loadDetail"));
      }
      const [allTypes, matchingDomains] = await Promise.all([
        pagedCatalog(fetchWithAuth, "equipment-types"),
        pagedCatalog(fetchWithAuth, "status-domains", "EQUIPMENT"),
      ]);
      // List codes are not authoritative: verify each distinct candidate through its detail endpoint.
      const uniqueDomainCandidates = uniqueEquipmentAssociationsById(matchingDomains);
      const verifiedDomains = await Promise.all(uniqueDomainCandidates.map(async (candidate) => {
        const current = await catalogDetail(fetchWithAuth, "status-domains", candidate.id);
        return current?.id === candidate.id ? current : null;
      }));
      const resolution = resolveEquipmentStatusDomain(verifiedDomains.filter((candidate): candidate is EquipmentAssociation => candidate !== null));
      if (resolution.status === "ambiguous") throw new Error(t("equipments.errors.domainAmbiguous"));
      if (resolution.status !== "resolved") throw new Error(t("equipments.errors.domainUnavailable"));
      const equipmentDomain = resolution.domain;
      if (loadedDetail && loadedDetail.statusDomainId !== equipmentDomain.id) throw new Error(t("equipments.errors.domainMismatch"));
      let allDefinitions = await pagedCatalog(fetchWithAuth, "status-definitions");
      allDefinitions = allDefinitions.filter((item) => item.statusDomainId === equipmentDomain.id);
      if (loadedDetail) {
        if (!allTypes.some((item) => item.id === loadedDetail!.equipmentTypeId)) {
          const current = await catalogDetail(fetchWithAuth, "equipment-types", loadedDetail.equipmentTypeId); if (current) allTypes.push(current);
        }
        if (!allDefinitions.some((item) => item.id === loadedDetail!.statusDefinitionId)) {
          const current = await catalogDetail(fetchWithAuth, "status-definitions", loadedDetail.statusDefinitionId);
          if (!current || current.id !== loadedDetail.statusDefinitionId || current.statusDomainId !== equipmentDomain.id) throw new Error(t("equipments.errors.definitionMismatch"));
          allDefinitions.push(current);
        }
        const selectedStatus = allDefinitions.find((item) => item.id === loadedDetail!.statusDefinitionId);
        if (!selectedStatus || selectedStatus.statusDomainId !== equipmentDomain.id) throw new Error(t("equipments.errors.definitionMismatch"));
      }
      setTypes(uniqueEquipmentAssociationsById(allTypes)); setDefinitions(uniqueEquipmentAssociationsById(allDefinitions)); setDetail(loadedDetail);
      if (loadedDetail) setForm({ name: loadedDetail.name, equipmentTypeId: loadedDetail.equipmentTypeId, statusDefinitionId: loadedDetail.statusDefinitionId, statusDomainId: loadedDetail.statusDomainId, serialNumber: loadedDetail.serialNumber, urlImage: loadedDetail.urlImage, isActive: loadedDetail.isActive });
      else setForm({ ...EMPTY, statusDomainId: equipmentDomain.id, statusDefinitionId: null });
    } catch (error) {
      const message = error instanceof Error ? error.message : t("equipments.errors.loadDetail"); setLoadError(message);
      toast({ title: t("equipments.toasts.errorTitle"), description: message, variant: "destructive" });
    } finally { setLoading(false); }
  }, [editing, fetchWithAuth, parsedId, t, toast, validId]);

  useEffect(() => { if (!isHydrating && isAuthenticated) void load(); }, [isAuthenticated, isHydrating, load]);
  const currentDetail = editing && detail?.id === parsedId ? detail : null;
  const detailLoading = loading || (editing && currentDetail === null && loadError === null);
  const options = (values: EquipmentAssociation[]): HubSelectOption[] => values.map((item) => ({ value: String(item.id), label: <span className={clsx(!item.isActive && "text-muted-foreground")}>{item.name}{!item.isActive ? ` — ${t("equipments.form.inactiveAssociation")}` : ""}</span>, searchText: item.name, disabled: !item.isActive && item.id !== form.equipmentTypeId && item.id !== form.statusDefinitionId }));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLock.current || deleteLock.current || !editable || (editing && !currentDetail)) return;
    if (pendingImageFile) { toast({ title: t("equipments.toasts.validationTitle"), description: t("hubImage.uploadUnavailable"), variant: "destructive" }); return; }
    if (!validateEquipment(form)) { toast({ title: t("equipments.toasts.validationTitle"), description: t("equipments.validation.fields"), variant: "destructive" }); return; }
    submitLock.current = true; setSubmitting(true);
    try {
      const payload = toEquipmentPayload({ ...form, equipmentTypeId: form.equipmentTypeId!, statusDomainId: form.statusDomainId!, statusDefinitionId: form.statusDefinitionId! });
      const response = await fetchWithAuth(editing ? `/api/gerit/v1/equipments/${currentDetail!.id}/` : "/api/gerit/v1/equipments/", { method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (!response) return;
      const body = response.status === 204 ? null : await response.json().catch(() => null) as unknown;
      if (editing) { if (response.status !== 204) throw new Error(errorMessage(body, t("equipments.errors.save"))); }
      else {
        if (response.status !== 201) throw new Error(errorMessage(body, t("equipments.errors.save")));
        const id = normalizeCreatedEquipmentId(body); if (!id) throw new Error(t("equipments.errors.createResponse"));
        toast({ title: t("equipments.toasts.successTitle"), description: t("equipments.toasts.created") }); router.push("/equipments/"); return;
      }
      toast({ title: t("equipments.toasts.successTitle"), description: t("equipments.toasts.updated") }); router.push("/equipments/");
    } catch (error) { toast({ title: t("equipments.toasts.errorTitle"), description: error instanceof Error ? error.message : t("equipments.errors.save"), variant: "destructive" }); }
    finally { submitLock.current = false; setSubmitting(false); }
  };

  const remove = async () => {
    if (deleteLock.current || !currentDetail || !canDelete) return;
    deleteLock.current = true; setDeleteSubmitting(true);
    try {
      const response = await fetchWithAuth(`/api/gerit/v1/equipments/${currentDetail.id}/`, { method: "DELETE" }); if (!response) return;
      const body = await response.json().catch(() => null) as unknown; if (!response.ok) throw new Error(errorMessage(body, t("equipments.errors.delete")));
      toast({ title: t("equipments.toasts.successTitle"), description: t("equipments.toasts.deleted") }); setDeleteOpen(false); router.push("/equipments/");
    } catch (error) { toast({ title: t("equipments.toasts.errorTitle"), description: error instanceof Error ? error.message : t("equipments.errors.delete"), variant: "destructive" }); }
    finally { deleteLock.current = false; setDeleteSubmitting(false); }
  };

  const title = editing ? currentDetail?.name ?? t("equipments.form.editTitle") : t("equipments.form.newTitle");
  return <div data-testid={editing ? "equipment-details-page-root" : "equipments-create-page-root"} className="flex min-h-0 flex-1 flex-col overflow-hidden">
    <div className="gerit-calendar-scrollbar min-h-0 flex-1 overflow-auto bg-background px-4 py-4 sm:px-6">
      <header className="mb-6 flex flex-col gap-3 rounded-sm border border-border/80 bg-card px-6 py-5 sm:flex-row sm:items-center sm:justify-between"><div><div className="flex flex-wrap items-center gap-3"><h1 className="text-2xl font-semibold text-foreground sm:text-3xl">{title}</h1>{currentDetail ? <span data-testid="equipment-persisted-status" className={clsx("inline-flex rounded-full px-3 py-1 text-xs font-semibold", currentDetail.isActive ? "bg-success-soft text-success-soft-foreground" : "bg-destructive-soft text-destructive-soft-foreground")}>{t(currentDetail.isActive ? "equipments.status.active" : "equipments.status.inactive")}</span> : null}</div><p className="mt-1 text-sm uppercase tracking-gerit-overline text-muted-foreground">{t("equipments.form.subtitle")}</p></div></header>
      {detailLoading ? <div role="status" className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /><span className="ml-3 text-sm text-muted-foreground">{t("equipments.loading")}</span></div> : null}
      {!detailLoading && loadError ? <section role="alert" className="rounded-sm border border-destructive/40 bg-card p-6 text-sm text-destructive">{loadError}</section> : null}
      {!detailLoading && !loadError && (!editing || currentDetail) ? <form onSubmit={(event) => void submit(event)} className="space-y-6">
        <section data-testid="equipment-fields-section" className="rounded-sm border border-border/80 bg-surface p-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-6 lg:grid-cols-12">
            <label data-testid="equipment-name-field" className="block md:col-span-3 md:col-start-1 md:row-start-1 lg:col-span-6"><span className="mb-2 block text-xs font-semibold text-muted-foreground">{t("equipments.form.name")}</span><Input id="equipment-name" required maxLength={150} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} disabled={!editable || submitting || deleteSubmitting} /></label>
            <div data-testid="equipment-is-active-field" className="md:col-span-1 md:col-start-4 md:row-start-1 lg:col-span-2 lg:col-start-7"><HubSwitch id="equipment-is-active" testId="equipment-is-active" label={t("equipments.table.status")} checkedLabel={t("equipments.status.active")} uncheckedLabel={t("equipments.status.inactive")} checked={form.isActive} onCheckedChange={(isActive) => setForm((current) => ({ ...current, isActive }))} disabled={!editable || submitting || deleteSubmitting} /></div>
            <div data-testid="equipment-type-field" className="md:col-span-4 md:col-start-1 md:row-start-2 lg:col-span-8"><HubSelect id="equipment-type" label={t("equipments.form.type")} value={form.equipmentTypeId ? String(form.equipmentTypeId) : ""} onValueChange={(value) => setForm((current) => ({ ...current, equipmentTypeId: Number(value) }))} options={options(types)} placeholder={t("equipments.form.selectType")} disabled={!editable || submitting || deleteSubmitting} required testId="equipment-type-select" /></div>
            <div data-testid="equipment-operational-status-field" className="md:col-span-4 md:col-start-1 md:row-start-3 lg:col-span-8"><HubSelect id="equipment-status-definition" label={t("equipments.form.operationalStatus")} value={form.statusDefinitionId ? String(form.statusDefinitionId) : ""} onValueChange={(value) => setForm((current) => ({ ...current, statusDefinitionId: Number(value) }))} options={options(definitions.filter((item) => item.statusDomainId === form.statusDomainId))} placeholder={t("equipments.form.selectStatus")} disabled={!editable || submitting || deleteSubmitting} required testId="equipment-status-select" /></div>
            <div data-testid="equipment-image-field" className="md:col-span-2 md:col-start-5 md:row-start-1 md:row-span-3 lg:col-span-4 lg:col-start-9"><HubImage urlImage={form.urlImage} onUrlImageChange={(urlImage) => setForm((current) => ({ ...current, urlImage }))} pendingFile={pendingImageFile} onPendingFileChange={setPendingImageFile} disabled={!editable || submitting || deleteSubmitting} /></div>
          </div>
          <div data-testid="equipment-serial-number-field" className="mt-6 w-full"><label htmlFor="equipment-serial-number" className="mb-2 block text-xs font-semibold text-muted-foreground">{t("equipments.form.serialNumber")}</label><Input id="equipment-serial-number" maxLength={100} value={form.serialNumber} onChange={(event) => setForm((current) => ({ ...current, serialNumber: event.target.value }))} disabled={!editable || submitting || deleteSubmitting} /></div>
          {selectedType && !selectedType.isActive ? <p className="mt-4 text-sm text-muted-foreground">{t("equipments.form.inactiveAssociation")}: {selectedType.name}</p> : null}
          {selectedDefinition && !selectedDefinition.isActive ? <p className="mt-2 text-sm text-muted-foreground">{t("equipments.form.inactiveAssociation")}: {selectedDefinition.name}</p> : null}
        </section>
        <div className="flex flex-wrap gap-3"><button type="button" onClick={() => router.push("/equipments/")} className="inline-flex items-center gap-2 rounded-sm border border-input bg-card px-6 py-2.5 text-sm font-semibold text-foreground hover:border-ring"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{t("equipments.actions.back")}</button>{editing && canDelete ? <button type="button" onClick={() => setDeleteOpen(true)} disabled={submitting || deleteSubmitting} className="inline-flex items-center gap-2 rounded-sm border border-destructive/40 bg-card px-6 py-2.5 text-sm font-semibold text-destructive"><Trash2 className="h-4 w-4" aria-hidden="true" />{t("equipments.actions.delete")}</button> : null}{editable ? <button type="submit" disabled={submitting || deleteSubmitting || Boolean(pendingImageFile)} className="inline-flex items-center gap-2 rounded-sm bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50">{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" aria-hidden="true" />}{t("equipments.actions.save")}</button> : null}</div>
      </form> : null}
    </div>
    <HubConfirmDialog open={deleteOpen} onOpenChange={(open) => { if (!deleteSubmitting) setDeleteOpen(open); }} title={t("equipments.actions.delete")} description={t("equipments.confirm.delete", { name: currentDetail?.name ?? "" })} confirmLabel={t("equipments.actions.delete")} cancelLabel={t("equipments.actions.cancel")} variant="destructive" loading={deleteSubmitting} onConfirm={remove} />
  </div>;
}
