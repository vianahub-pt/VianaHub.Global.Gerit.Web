import { ParameterizationPage } from "@/domains/operations/parameterization/parameterization-page";
export default async function StatusDomainEditPage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <ParameterizationPage kind="status-types" mode="form" recordId={Number(id)} />; }
