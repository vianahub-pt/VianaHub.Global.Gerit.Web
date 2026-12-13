import { ParameterizationPage } from "@/domains/operations/parameterization/parameterization-page";
export default async function AddressTypeEditPage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <ParameterizationPage kind="address-types" mode="form" recordId={Number(id)} />; }
