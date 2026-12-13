import { ParameterizationPage } from "@/domains/operations/parameterization/parameterization-page";
export default async function FileTypeEditPage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <ParameterizationPage kind="file-types" mode="form" recordId={Number(id)} />; }
