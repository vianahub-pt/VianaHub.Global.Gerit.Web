# GERIT — Playbook único de execução e entrega

**Versão:** 2.1
**Âmbito:** Gerit API e Gerit Web, projeto unificado Codex Desktop.
**Local canónico:** `VianaHub.Global.Gerit.Web/docs/governance/workspace/GERIT_PLAYBOOK.md`, relativo a `C:\git\Gerit`.

## 1. Finalidade e documentos de autoridade

Este Playbook explica como executar o processo operacional e produzir entregas verificáveis. A regra permanente é o AGENTS.md comum, complementado pelos AGENTS.md específicos. O Playbook não cria autorização adicional nem altera contratos, permissões, gates ou escopo. Se uma divergência material existir, seguir a governança aplicável e as restrições da plataforma; identificar o conflito e continuar as tarefas independentes autorizadas.

Antes de atuar, identificar os documentos e registrar os respectivos hashes:
- `C:\git\Gerit\AGENTS.md` — governança comum e Regra Zero.
- `VianaHub.Global.Gerit.Api/AGENTS.md` — particularidades API quando a tarefa toca a API.
- `VianaHub.Global.Gerit.Web/AGENTS.md` — particularidades Web quando a tarefa toca o Web.
- `Playwright/AGENTS.md` — homologação visual quando aplicável.
- Este Playbook, no caminho canónico acima.

Ler os documentos aplicáveis explicitamente ainda que não tenham sido injetados automaticamente na sessão. Em tarefas cross-repository, analisar os dois repositórios e coordenar contratos, dependências e homologação. Não presumir carregamento simultâneo de todos os documentos. Não procurar documentos fora do workspace sem autorização. A ausência de uma instrução obrigatória exige tratar a lacuna na operação dependente, não paralisar atividades independentes.

O workspace pai não é um repositório Git. API e Web mantêm branches, históricos, PRs e gates próprios. A pasta Playwright é documentação; o runner real pertence ao Web.

## 2. Colaboração e continuidade

| Participante | Responsabilidade |
|---|---|
| Mantenedor (VianaHub) | Define prioridades e decisões materiais, autoriza escopo, administra o Windows Host e executa as revisões e merges humanos. |
| ChatGPT | Mantém visão técnica e funcional transversal, analisa evidências devolvidas, resolve questões de planejamento, prepara prompts objetivos e artefatos de referência, e conduz a próxima ação necessária. |
| Codex Desktop | Executa autonomamente tarefas autorizadas no projeto Gerit, resolve impedimentos técnicos recuperáveis, valida resultados e devolve evidências verificáveis para continuidade. |

Usar o Chat do Codex Desktop como único mecanismo de execução do projeto. As Skills code-review, codebase-design, diagnosing-bugs, security-audit e tdd são referências técnicas; não representam uma cadeia de agentes, nem um segundo processo. CodeGraph auxilia navegação; a verdade sobre contratos e implementação vem do código e das evidências atuais.

O ciclo normal é: decisão do mantenedor e análise ChatGPT → prompt objetivo → execução Codex → evidências → análise do resultado e continuação. O próximo prompt deve usar os resultados anteriores, sem pedir repetição nem reabrir etapas comprovadas sem mudança relevante. Manter o mesmo chat de trabalho enquanto o contexto for suficiente; ao trocar de chat, transportar decisões, escopo, baseline, resultados, riscos, pendências e próximo passo.

## 3. Processo operacional — dez fases

A ordem, os critérios e as regras de continuidade são os estabelecidos pelo AGENTS.md comum. Uma tarefa isolada executa as fases aplicáveis e registra N/A com justificativa objetiva para as demais. A portabilidade documental não autoriza execução Cloud.

| Fase | Entrega esperada e evidência |
|---|---|
| 1 — Análise técnica e funcional | Escopo, contratos, regras, autorização, tenant, dados, dependências, impactos e evidências da versão servida quando relevante. |
| 2 — Definição da implementação | Requisitos, abordagem, reutilização, critérios de aceitação, Design System quando aplicável, gates e homologação. |
| 3 — Desenvolvimento | Alteração autorizada em branch isolada, preservando arquitetura, segurança, contratos e trabalho preexistente. |
| 4 — Quality Gates | Testes, build, análise estática e segurança conforme impacto, com resultados e SHA. Corrigir falhas antes de avançar. |
| 5 — Homologação funcional | Validar contratos e jornadas afetadas, cenários e permissões pelos mecanismos oficiais. Em QA/HML, preservar preflight, opt-ins, isolamento e cleanup. Evidências devem corresponder à versão avaliada. |
| 6 — Homologação visual | Exclusiva do Web com impacto visual. Usar Playwright Test headed no Windows Host autorizado e validar Design System conforme impacto. Sem impacto aplicável, registrar N/A fundamentado. |
| 7 — Integração em develop | Revisar diff e segurança, executar gates e homologações aplicáveis, publicar branch e acompanhar PR, checks e findings para revisão e merge humano. |
| 8 — Release em main | Após merge humano em develop, validar diff, abrir PR para main e acompanhar checks e revisão. Após merge humano, confirmar workflow, publicação e versão em QA/HML e concluir validações dependentes. |
| 9 — Sincronização e consolidação | Após publicação e validação, sincronizar main → develop pelo processo protegido. Verificar ancestralidade, árvores e diff, consolidar evidências, pendências e roadmap. |
| 10 — Cleanup e encerramento final | Aplicar a política Git vigente após as fases aplicáveis. Inventariar e remover apenas itens elegíveis, preservar trabalho e evidências, verificar estado final e atualizar o roadmap. |

O Codex avança autonomamente nas fases autorizadas, resolve impedimentos técnicos comprovados e retoma do último estado verificado. Revisões e merges permanecem humanos. Gates não substituem homologação funcional ou visual obrigatória. Não declarar conclusão integral com critérios ou cleanup obrigatórios pendentes.

## 4. Discovery compartilhado: contrato antes da implementação

Para cada capability ou mudança de infraestrutura autorizada, preencher somente as áreas pertinentes, apoiadas em arquivos/símbolos/testes e referências Git reais.

| Área | Decisão a comprovar |
|---|---|
| Operações | Rotas, métodos, parâmetros, DTOs, tipos, obrigatoriedade, nulabilidade, formatos, códigos e erros. |
| Domínio | Invariantes, regras do negócio, estados válidos, editabilidade, efeitos de lifecycle, idempotência e transação. |
| Dados | PK/FK, identidade e precisão, unicidade, ordenação, paginação, collation, auditoria, soft delete, relações e concorrência conforme impacto. |
| Segurança | Autenticação, grants, contexto e isolamento tenant, RLS quando aplicável, acesso negado e revogação. |
| Integrações | Jobs, armazenamento, dependências, contratos externos e recuperação conforme impacto. |
| Interface | Referências existentes de UI, DS, navegação, traduções, pesquisa/filtros, CSV e fluxos reais suportados. |
| Testes | Seams, fixtures, provider efetivo, smoke canónico, regressões, cleanup e classificador de impacto quando aplicáveis. |

A API é fonte dos contratos implementados e regras de negócio. Mudanças de infraestrutura, provider ou tipo de dados exigem distinguir compatibilidade de implementação, contrato externo e comportamento de negócio. Não declarar que a validação física de uma base prova integração runtime API/Web. Não atribuir ao Web uma regra de negócio que pertence à API. Manter integridade persistente e segurança nos mecanismos apropriados.

## 5. Execução técnica

### API
Aplicar o AGENTS.md API vigente no contexto da branch. Mapear casos de uso, entidades, repositórios, endpoints, validações, autorização e efeitos de persistência; incluir testes comportamentais e negativos relevantes. Usar testes relacionais reais quando o impacto depende da semântica do provider, integridade ou isolamento. InMemory e testes ignorados por falta de opt-in não comprovam esses comportamentos. Determinar destino/identidade e fixtures antes de executar qualquer teste relacional. Preservar transações, relacionamentos, tenant e invariantes. Mudanças de schema e provider exigem autorização de escopo e compatibilidade demonstrada.

### Web
Aplicar o AGENTS.md Web. Identificar os componentes oficiais e as capabilities análogas adequadas (Actions, Teams e Users são referências históricas úteis, não substitutos do contrato atual). Para CRUD simples, confirmar composição de listagem, criação e detalhe: HubGrid, controles oficiais, estados loading/vazio/erro, pesquisa/filtros/paginação, lifecycle, confirmações, useToast e CSV quando o contrato oferecer. Respeitar campos mutáveis e imutáveis e fluxo de navegação do padrão aprovado. Preservar proxy same-origin e autenticação central; não enviar TenantId explicitamente quando o contrato o deriva da identidade. Verificar os quatro idiomas, textos realmente renderizados, temas, responsividade, foco e acessibilidade conforme impacto. Design System é requisito de aceitação; funcionalidade isolada não basta.

### Gates
Verificar manifests, scripts, workflows e proteção atuais, sem congelar comandos/nomes históricos. API: build e testes .NET, qualidade, análise de segurança e validação relacional quando aplicável. Web: lint, typecheck, build, testes e classificador E2E existentes. Para alteração apenas documental, cumprir os gates efetivamente aplicáveis e os checks obrigatórios; não criar smoke funcional artificial. Resolver falhas dentro do escopo de trabalho, reexecutar gates afetados e preservar resultado de falhas externas devidamente identificadas. Não dispensar checks obrigatórios unilateralmente.

## 6. Homologação e release

O único ambiente publicado do Gerit é QA/HML. Nomes de branches, workflows ou ambientes GitHub não definem outro ambiente funcional. A publicação em main não equivale por si só à homologação. Mutações funcionais de teste necessárias em QA/HML têm autorização permanente nos limites da governança comum; continuar a exigir preflight, opt-ins técnicos, identidade/grants e propriedade das fixtures. Não generalizar essa autorização para DDL, acesso SQL direto ou mudanças de infraestrutura.

Para jornada Web, consultar também o AGENTS.md do Playwright:
1. Selecionar o teste canónico pelo impacto real; verificar runner, ambiente, HEAD, fixtures e preflight.
2. Autenticar pela UI no Chromium headed e navegar pela sidebar. Validar estado e textos efetivamente visíveis.
3. Criar apenas registos próprios e identificáveis quando a jornada exigir. Pesquisar/localizar explicitamente o registo, testar operações e controle de acesso conforme contrato.
4. Comprovar persistência por resposta e leitura posterior; testar ciclo de vida, CSV, filtros, validação negativa e relações quando pertinentes.
5. Validar DS, temas, idiomas, responsividade e acessibilidade conforme critérios da capability. Preservar evidência real sanitizada.
6. Executar cleanup determinístico inclusive em falhas parciais e verificar estado final pelos mecanismos existentes. Distinguir inacessibilidade por soft delete de eliminação física. Cleanup obrigatório incompleto impede homologação integral.

Para API, usar os mecanismos de contrato, integração e segurança já existentes. Coordenar a jornada Web se tiver sido afetada; não duplicar Playwright na API. Para release, seguir os procedimentos Git do AGENTS comum e rever o diff total de develop → main. Confirmar workflow do SHA esperado, publicação/digest quando disponíveis e comportamento em QA/HML. Após merge humano, sincronizar e limpar branches conforme política comum.

## 7. Prompts pequenos, execução completa

Modelo para prompts operacionais, adaptado ao ponto de continuidade:

- **Processo atual / Próximo processo:** usar nomes e sequência da seção 3 (ou identificar expressamente um plano temporário, se for uma tarefa de governança).
- **Objetivo e baseline:** o resultado verificável, referência à evidência anterior e repositório(s) aplicável(is).
- **Escopo:** arquivos, contratos, ambiente e ações autorizadas; preservar trabalho preexistente.
- **Critérios:** entregas e gates exigidos somente para o impacto real.
- **Resultado:** informar estado real, evidências, pendências e próxima ação; se exigir marcador PASS, emiti-lo apenas com critérios satisfeitos.

Não repetir integralmente AGENTS.md nem todas as regras permanentes. Não confundir inventário, plano ou diagnóstico parcial com tarefa cumprida. O agente deve completar as atividades viáveis dentro do escopo autorizado, corrigir falhas recuperáveis e só interromper a operação específica quando houver impedimento comprovado. Não pedir nova autorização para atividade já autorizada. Um prompt read-only não autoriza código, integração ou testes que alterem o ambiente.

## 8. Evidência e continuidade de uma entrega

| Classificação | Uso correto |
|---|---|
| FACT | Evidência direta no código/execução/configuração/estado inspecionado. |
| HYPOTHESIS | Explicação plausível, pendente de prova. |
| GAP / NOT_VERIFIED | Fato ou critério que falta verificar. |
| PASS | Critério efetivamente comprovado quanto ao escopo e baseline. |
| FAIL | Critério executado e reprovado. |
| Não aplicável | Justificar segundo escopo e regras reais; nunca utilizar para ocultar um gate obrigatório. |

Relatório do Codex: objetivo, processo atual/próximo, repositórios, branches/SHAs, diff relevante, critérios e resultados, comandos/exit codes quando executados, PRs/checks/findings/reviews quando aplicáveis, dados e cleanup, lacunas e próxima ação. Indicar evidência reutilizada e sua validade; não declarar execução própria de evidência histórica. Resultados de release, CI, restore ou smoke não comprovam outros trabalhos por associação.

Encerrar a capability quando as fases e critérios obrigatórios estiverem comprovados. Preservar pendências independentes e registrar estado exato (por exemplo, aguardando merge humano, publicação pendente, cleanup parcial). Não reabrir entregas históricas para alterar este Playbook.

## 9. Proveniência e decisões de consolidação

Base histórica: `GERIT_WEB_PLAYBOOK_UNICO_CAPABILITIES_2026-11-13.md`, versão 1.0, originalmente baseada em entregas Teams/Roles e CI seletivo. Preservar esse documento como registro histórico; seus PRs, resultados, referências a Users como próxima capability e pendências antigas não são estado atual comprovado.

Reconciliação com a governança de 17/12/2026:
- Remover a opção de supervisor Agentic; as cinco Skills são consultas técnicas, sem orquestração.
- Substituir referências históricas ao ambiente de produção por QA/HML na orientação vigente, sem reinterpretar retroativamente execuções antigas.
- Substituir aprovações funcionais repetitivas de smoke pela autorização permanente de QA/HML e manter preflight/opt-ins/cleanup.
- Adotar as dez fases oficiais do AGENTS.md comum, com homologação funcional e visual separadas, verificação em QA/HML no release, sincronização e cleanup.
- Não congelar seletores, checks, versões, endpoints ou prioridades históricas; consultar fontes vigentes.
- Manter princípios comprovados de discovery, revisão, isolamento tenant, testes comportamentais, DS, evidência de persistência e cleanup.
- Manter um único Playbook canónico dentro do workspace, no diretório versionável de governança Web, sem criar um segundo exemplar no pai não versionado.

A versão inicial foi preparada para aplicação manual e verificação no Windows Host. A versão 2.1 alinha o Playbook ao processo de dez fases do AGENTS.md comum. A atualização documental não certifica execução de gates, homologação, publicação ou migração de banco de dados.
