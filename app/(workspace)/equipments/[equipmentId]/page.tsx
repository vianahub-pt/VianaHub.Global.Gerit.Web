import { EquipmentFormPage } from "@/domains/operations/equipments";

export default async function EquipmentDetailPage({ params }: { params: Promise<{ equipmentId: string }> }) {
  const { equipmentId } = await params;
  return <EquipmentFormPage equipmentId={equipmentId} />;
}
