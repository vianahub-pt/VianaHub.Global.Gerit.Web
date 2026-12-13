import { ParameterizationPage } from "@/domains/operations/parameterization/parameterization-page";
export default async function StatusDefinitionEditPage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <ParameterizationPage kind="visit-status" mode="form" recordId={Number(id)} />; }
