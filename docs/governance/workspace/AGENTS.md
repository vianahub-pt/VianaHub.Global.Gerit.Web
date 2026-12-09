# Gerit — Governança do workspace unificado

**Processo atual:** 8/10 — Consolidação da governança comum e separação operacional do Playwright.

**Próximo processo:** 9/10 — Instalação, configuração e integração do CodeGraph, com telemetria desativada.

## Âmbito e estrutura

Este ficheiro governa o workspace `C:\git\Gerit`. O diretório pai é um contentor de workspace, não um repositório Git. Não inicializar Git no diretório pai.

O workspace contém dois repositórios Git independentes e uma área de contexto operacional:

- `VianaHub.Global.Gerit.Api`: backend, contratos REST implementados, regras de negócio, persistência, autorização e integrações do servidor.
- `VianaHub.Global.Gerit.Web`: aplicação Web, experiência de utilização, integração com a API e Design System Gerit Web.
- `Playwright`: contexto operacional dedicado à homologação funcional e visual através do Playwright canónico do Web.

Os históricos Git, branches, worktrees, CI, quality gates e releases da API e da Web são independentes. Não tratar o diretório pai como repositório agregado nem combinar commits, PRs ou releases dos dois projetos.

## Precedência e leitura obrigatória

Antes de atuar num repositório, ler integralmente o respetivo `AGENTS.md` e identificar a versão/hash usado no relatório. Em tarefas que envolvam API e Web, ler ambos integralmente antes de propor ou implementar alterações. Para trabalho operacional no contexto `Playwright`, ler também `Playwright/AGENTS.md`.

Este ficheiro complementa os `AGENTS.md` específicos e não os substitui nem enfraquece. A tarefa delimita o objetivo e o escopo; autorizações explícitas aplicam-se apenas às operações e aos ambientes que identificam. Respeitar sempre as permissões efetivas da plataforma. Se persistir conflito material, reportar a divergência e impedir somente a operação incompatível, mantendo o progresso independente autorizado.

O perímetro autorizado é `C:\git\Gerit`. Não procurar, enumerar, ler ou modificar ficheiros externos sem autorização humana explícita. Não expor credenciais, tokens, cookies, connection strings ou dados pessoais desnecessários.

## Responsabilidades e evidências

A API é a fonte de evidências do código backend, dos contratos implementados e das regras de negócio presentes no repositório. O código local não prova que a versão publicada corresponda ao mesmo estado. Afirmações sobre comportamento publicado exigem evidência da versão efetivamente servida.

A Web implementa a experiência do utilizador e deve aderir obrigatoriamente ao Design System oficial, aos seus tokens, componentes, padrões de interação, acessibilidade, temas e idiomas. Não criar soluções paralelas quando existe uma solução oficial aplicável.

Basear decisões em ficheiros, referências Git, contratos, comandos e resultados verificáveis. Distinguir factos confirmados, hipóteses, lacunas e verificações não executadas. Não inferir endpoints, regras de negócio, resultados de testes ou estado de publicação. Investigar a causa raiz antes de corrigir defeitos; não trabalhar por tentativa e erro.

## Trabalho transversal API e Web

Uma alteração transversal requer:

1. leitura dos dois `AGENTS.md` específicos;
2. identificação do contrato, da regra de negócio, do modelo de dados e da autorização relevantes no backend;
3. confirmação de que o cliente Web corresponde ao contrato verificado, sem presumir que o código local corresponde ao que está publicado;
4. análise separada do impacto e dos quality gates de cada repositório;
5. coordenação da homologação Web pelo runner canónico da Web quando uma jornada visual for afetada.

Não copiar nem duplicar configurações, runners, contratos ou autorizações de um repositório para o outro. Não tratar CodeGraph como fonte normativa de contratos REST ou regras de negócio.

## Desenvolvimento, autonomia e qualidade

Use o ambiente restrito do Codex para análise, desenvolvimento, documentação, testes compatíveis, build, lint, typecheck, análise estática e operações Git autorizadas. A homologação funcional e visual que exige Chromium headed deve usar o Windows Host autenticado e autorizado e o Playwright Test canónico do Web. O mesmo se aplica a outras operações cuja necessidade de execução direta no host esteja comprovada. Não solicitar Full Access, elevação administrativa ou alterações de ACL; não utilizar Computer Control.

Resolver autonomamente impedimentos técnicos cuja causa esteja identificada e cuja resolução pertença ao escopo autorizado. Corrigir limitações de runners, preflights e testes dentro da infraestrutura existente quando necessário, sem contornar gates ou iniciar infraestrutura paralela. Não interromper trabalho independente autorizado por uma ambiguidade localizada.

Executar quality gates próprios e independentes em cada repositório, de acordo com o seu `AGENTS.md`, o impacto real e os workflows existentes. Para a API, considerar build Release, testes .NET, contratos HTTP, testes relacionais, análise e segurança aplicáveis. Para a Web, considerar instalação reproduzível, lint, typecheck, build e testes existentes aplicáveis. Não enfraquecer gates nem declarar PASS sem evidência válida para o HEAD avaliado.

Capabilities podem ser desenvolvidas em lotes quando a compatibilidade for comprovada por contratos, dependências, escopo, critérios de aceitação e capacidade de homologação. Manter rastreabilidade individual e quality gates próprios por repositório e capability; não agrupar alterações incompatíveis para reduzir validação.

## Homologação funcional e visual

Usar os mecanismos de homologação existentes e selecionar jornadas conforme o impacto comprovado. A homologação visual Web usa exclusivamente o Playwright Test e os runners canónicos existentes no repositório Web, Chromium headed no Windows Host, autenticação real pela UI, fluxos funcionais e verificação do Design System. Não duplicar infraestrutura E2E, usar Playwright MCP ou substituir evidências reais por artificiais.

As mutações funcionais de teste em QA/HML têm autorização permanente da governança vigente e não exigem nova autorização humana por capability. Essa autorização não elimina os opt-ins técnicos por execução, preflight, validação do destino, identidade/grants, isolamento, manifests, cleanup determinístico ou demais guardrails do `AGENTS.md` Web. Nunca executar mutações em produção. Uma tarefa que restrinja expressamente mutações prevalece para essa tarefa.

## Processo operacional Gerit — nove fases preservadas

Executar as nove fases na ordem e no ponto de continuidade aplicáveis à tarefa. Não criar processos adicionais de desenvolvimento ou certificação de capabilities.

1. **Análise técnica e funcional** — analisar a capability existente, contratos REST, modelo de dados, regras de negócio, autorização, dependências e implementação Web relacionada. Distinguir código local de comportamento publicado e obter evidência da versão servida quando relevante.
2. **Definição da implementação** — identificar requisitos, componentes oficiais do Design System quando houver trabalho Web, padrões reutilizáveis, impacto, dependências e critérios de aceitação. Eliminar ambiguidades materiais antes de implementar e não inventar decisões funcionais ou arquiteturais.
3. **Desenvolvimento** — implementar numa branch de trabalho isolada, respeitando o `AGENTS.md` específico, o Playbook Gerit aplicável, a Regra Zero da tarefa e a arquitetura existente. Preservar contratos, segurança e trabalho alheio; não alterar infraestrutura funcional fora do escopo autorizado.
4. **Quality Gates** — executar testes automatizados, análise estática, build, verificações de segurança e validações aplicáveis ao impacto real, separadamente por repositório. Na API, usar os gates .NET e validação relacional quando necessária. Na Web, aplicar lint, typecheck, build e suites existentes pertinentes. Registar comandos, resultados e SHA; falhas, pendências ou evidências de outro SHA não são PASS.
5. **Homologação funcional e visual** — homologar contratos e fluxos afetados com os mecanismos existentes. Para smoke visual Web, usar Playwright Test canónico no Windows Host autorizado, Chromium headed iniciado pelo Playwright, interação de utilizador, janela maximizada, login real pela UI e confirmação HTTP 200, navegação/menu, pesquisa/filtros e fluxos funcionais relevantes. Validar formulários, mensagens, confirmações, estados, Design System, cursor visível e slow motion quando previstos, e guardar screenshots/traces/relatórios aplicáveis. Executar preflight, opt-ins, isolamento e cleanup definidos pelo Web; não duplicar Playwright na API nem executar regressão visual integral sem impacto transversal comprovado.
6. **Integração em develop** — rever o diff efetivo, ficheiros e escopo autorizado; executar gates; criar commit e push na branch de trabalho; abrir PR para a base correta e acompanhar CI/CodeQL e demais checks. Executar estas operações autonomamente quando autorizadas e permitidas pelo contexto e pelo `AGENTS.md` específico. Disponibilizar o PR para revisão; o merge é humano.
7. **Release em main** — após merge humano em `develop`, validar o estado pós-merge e o diff da release, preparar PR `develop → main`, acompanhar os checks e aguardar merge humano. Depois do merge, confirmar publicação oficial, SHA/digest quando disponíveis e validação funcional em QA/HML. Não fazer merge ou deploy manual.
8. **Encerramento** — sincronizar `main → develop` pelo processo protegido aplicável, validar ancestralidade/árvores e estado final, consolidar evidências e pendências, encerrar a capability apenas quando os critérios estiverem satisfeitos e atualizar o roadmap pelo documento ou mecanismo existente. Não tratar merge/publicação como prova de homologação não realizada.
9. **Cleanup** — cumprir a política do repositório no fim da entrega. Inventariar branches, HEADs, worktrees e alterações; manter `main` e `develop` quando os critérios de cleanup as exigem; remover apenas branches locais comprovadamente integradas, sem commits exclusivos e sem worktree ativa. Não eliminar branches remotas, worktrees, dados, manifests ou evidências por inferência. Preservar e reportar qualquer branch/estado não elegível; declarar cleanup parcial quando aplicável.

Cada relatório indica obrigatoriamente o processo atual e o próximo processo, mesmo quando a tarefa não avança uma fase. A configuração deste workspace é independente das nove fases.

## Git, revisão e merge

Manter independência de Git e CI. Preservar branches, worktrees, alterações e históricos existentes. Seguir o fluxo de branches, certificação de PR, cleanup e autenticação definido por cada repositório e pelo contexto autorizado. Não fazer merge automaticamente. Não criar PR artificial em tarefas de análise ou documentação sem diff que exija integração.

## CodeGraph

A integração futura deve manter dois índices independentes: um para a API e outro para a Web. Manter a telemetria CodeGraph desativada. CodeGraph é ferramenta de navegação e análise, não fonte normativa de contratos REST, regras de negócio ou estado publicado. A instalação e configuração pertencem ao processo 9/10 e não são realizadas nesta etapa.

## Roadmap e capabilities

Atualizar o progresso de capabilities e roadmap apenas através dos documentos ou mecanismos existentes e identificados. Não inventar estado de conclusão nem criar um processo de certificação. Até existir uma localização canónica aprovada, usar como evidências disponíveis a matriz/fila da API e os documentos de capabilities da Web, sem os tratar como um roadmap único.

## Versionamento e integridade deste documento

O diretório pai não tem histórico Git. A cópia canónica versionada deste documento está em `VianaHub.Global.Gerit.Web/docs/governance/workspace/AGENTS.md`, dentro do repositório Web. A cópia operacional no diretório pai e a cópia canónica devem manter igualdade SHA-256; a atualização é manual e sujeita a revisão.

Comparar os SHA-256 da cópia operacional `C:\git\Gerit\AGENTS.md` e da cópia canónica com PowerShell:

```powershell
$operationalHash = (Get-FileHash -Algorithm SHA256 'C:\git\Gerit\AGENTS.md').Hash
$canonicalHash = (Get-FileHash -Algorithm SHA256 'C:\git\Gerit\VianaHub.Global.Gerit.Web\docs\governance\workspace\AGENTS.md').Hash
if ($operationalHash -ne $canonicalHash) { throw 'Workspace governance copies differ.' }
```

Qualquer divergência exige revisão e sincronização manual autorizada. Não criar sincronização automática nem considerar cópias diferentes equivalentes sem comparação.

## Relatórios e preservação

Relatórios registam objetivo, escopo efetivo, processo atual/próximo, factos, hipóteses, lacunas, comandos e resultados, gates, evidências, estado Git e ficheiros alterados. Confirmar a preservação dos `AGENTS.md` específicos, das configurações locais do mantenedor e de todo o trabalho preexistente. Não declarar conformidade, homologação, release ou encerramento sem evidência verificável.
