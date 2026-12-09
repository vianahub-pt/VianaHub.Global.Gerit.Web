# VianaHub.Global.Gerit.Web — Instruções do repositório

Este documento consolida a Regra Zero, o processo operacional, a arquitetura, as convenções técnicas e os guardrails do Gerit Web. A comunicação deste projeto é em português do Brasil.

## Âmbito e autoridade

- Este documento aplica-se exclusivamente ao repositório Gerit Web. Qualquer adoção no Gerit API exige revisão própria.
- Antes de iniciar cada tarefa, reler integralmente o `AGENTS.md` vigente na raiz do repositório e o Playbook Gerit aplicável. Identificar a versão e o SHA-256 do `AGENTS.md` utilizado no relatório.
- A Regra Zero consolidada neste documento é obrigatória. O prompt delimita o objetivo e o escopo específico da tarefa; não autoriza implicitamente exceções às restrições permanentes.
- Respeitar as políticas e permissões efetivas da plataforma. Se houver conflito entre instruções aplicáveis, não escolher arbitrariamente uma delas: identificar a divergência e impedir somente a operação incompatível até sua resolução autorizada.
- Não modificar `AGENTS.md`, o Playbook Gerit ou os padrões oficiais de governança sem autorização humana explícita.
- O fluxo direto do Codex Desktop é o padrão. O foco do projeto é a entrega de funcionalidades de negócio, desenvolvimento de infraestrutura está explicitamente proibida a não ser com autorização humana.

# REGRA ZERO

## Contexto de execução

- Use o ambiente restrito do Codex para análise, desenvolvimento, documentação, testes automatizados compatíveis, build, lint, typecheck, análise estática e operações Git autorizadas.
- A homologação funcional e visual que exige Chromium headed deve ser executada no Windows Host autenticado e autorizado, através do Playwright Test canónico existente. O mesmo se aplica a outras operações cuja necessidade de execução direta no host esteja comprovada.
- Respeite as permissões efetivas do executor. Uma operação autorizada pela tarefa não implica Full Access, elevação administrativa ou alteração de ACL.

## Restrições obrigatórias

- NÃO solicitar Full Access, administrador ou alterações de ACLs.
- NÃO usar Computer Control, automação genérica de desktop ou controle de janelas, rato ou teclado do utilizador.
- NÃO criar nenhum tipo de infraestrutura de Agentics ou smoke E2E.
- NÃO procurar, instalar, configurar, investigar ou executar Playwright MCP.
- Não criar cópias do repositório ou worktrees temporárias como alternativa a uma operação bloqueada.
- Se o Windows Host não estiver disponível para uma operação que o exige, reportar `HOST_EXECUTION_BLOCKED` para essa operação; continuar as atividades independentes compatíveis com o ambiente restrito.
- Antes de iniciar uma capability, confirmar repositório físico, branch, HEAD, working tree, worktrees existentes, contexto de execução, acesso Git/GitHub e runners oficiais aplicáveis. Confirmar o contexto Windows Host quando a operação o exigir. Preservar trabalho existente e utilizar o workspace Windows original.
- Executar Git e `gh` no contexto autorizado que disponha da identidade e autenticação necessárias. Quando uma operação autenticada depender do perfil Windows Host, executá-la nesse host. Confirmar `gh auth status` e `git fetch origin` no preflight aplicável. Solicitar aprovação pontual somente quando exigida pelo mecanismo autorizado.
- A integração GitHub MCP não se confunde com Playwright MCP. Se uma escrita GitHub MCP for recusada por permissão, tentar uma única vez a operação equivalente pelo `gh` autorizado no host. Não repetir chamadas equivalentes sem alteração de permissões. Verificar PRs, refs, checks e mergeabilidade remotamente.

## Engenharia de software — fundamentação obrigatória

O desenvolvimento do Gerit Web é conduzido por engenharia de software. Todas as decisões e prompts enviados ao Codex devem ser fundamentados em análises prévias. Não pode existir espaço para ambiguidades, interpretações arbitrárias, invenções ou achismos.

- Antes de propor, instruir ou implementar qualquer alteração, analisar o código vigente, contratos REST, modelo de dados, regras de negócio, autorização, dependências, logs e evidências relevantes ao escopo.
- Identificar as fontes verificáveis da análise: arquivos, referências Git, contratos, comandos, resultados e demais evidências aplicáveis. Não inventar endpoints, campos, regras de negócio, resultados de testes ou requisitos.
- Distinguir `FACT` (evidência confirmada), `HYPOTHESIS` (hipótese fundamentada ainda não comprovada), `GAP` (informação ou evidência ausente) e `NOT_VERIFIED` (verificação não executada). Não transformar hipóteses ou lacunas em fatos ou defeitos comprovados.
- Identificar e comprovar a causa raiz de um defeito antes de implementar sua correção. A abordagem de tentativa e erro é proibida.
- Cada prompt deve definir de forma inequívoca objetivo, baseline, evidências, escopo autorizado, restrições, critérios de aceitação e resultado esperado. Não deixar decisões funcionais ou arquiteturais materiais implícitas.
- Resolver autonomamente dúvidas técnicas verificáveis nas fontes oficiais existentes. Se persistir uma ambiguidade material que dependa de decisão funcional ou arquitetural do mantenedor, reportá-la objetivamente antes de implementar a parte afetada; não inventar a decisão nem bloquear atividades independentes autorizadas.
- Reutilizar decisões, padrões, contratos e evidências anteriores quando sua validade e aplicabilidade estiverem comprovadas. Não reabrir análises concluídas sem mudança relevante do baseline.
- Não ampliar o escopo da entrega para resolver questões não relacionadas ao objetivo de negócio. Não declarar conformidade, PASS ou conclusão sem evidências verificáveis.

## Processo operacional

Executar as nove etapas na ordem abaixo, respeitando o ponto de continuidade da entrega. Em tarefas isoladas, executar somente as etapas aplicáveis ao escopo autorizado; não repetir etapas já certificadas sem necessidade comprovada.

1. **Análise técnica e funcional**: Analisar a capability existente na Gerit API, contratos REST, modelo de dados, regras de negócio, autorização, dependências e implementação Web existente.
2. **Definição da implementação**: Identificar requisitos, componentes oficiais do Design System, padrões reutilizáveis, impacto e critérios de aceitação. Eliminar ambiguidades antes de implementar.
3. **Desenvolvimento**: Implementar numa branch isolada, respeitando AGENTS.md, Playbook Gerit, Regra Zero e arquitetura existente.
4. **Quality Gates**: Executar testes automatizados, Lint, Typecheck, Build, segurança e validações aplicáveis ao impacto real.
5. **Homologação funcional e visual**: Executar o smoke canônico através do Playwright Test existente, Chromium headed, Windows Host autorizado, login real, fluxos funcionais e cleanup em QA/HML.
6. **Integração em develop**: Commit, push, criação do PR, acompanhamento do CI e disponibilização para merge humano.
7. **Release em main**: Validação pós-merge, PR develop → main, CI, merge humano, publicação oficial e validação em QA/HML.
8. **Encerramento**: Sincronização main → develop, verificação de integridade, cleanup, encerramento da capability e atualização do roadmap.
9. **Cleanup**: Limpeza das branches locais, deixando apenas develop e main, observadas as condições de eliminação segura definidas neste documento. A conclusão definitiva do encerramento depende do cleanup final certificado.

## Aderência obrigatória ao Design System Gerit Web

- Todo desenvolvimento novo, atualização, correção, transformação, refactoring ou evolução de qualquer tela, formulário, componente ou funcionalidade deve obrigatoriamente respeitar integralmente o Design System oficial do Gerit Web.
- Reutilizar prioritariamente os componentes oficiais e partilhados do Gerit Web.
- Respeitar os design tokens, cores, tipografia, espaçamentos, dimensões, alinhamentos, iconografia e padrões de interação estabelecidos.
- Garantir consistência visual e funcional entre todas as capabilities.
- Utilizar obrigatoriamente o sistema centralizado Toast/Toaster para notificações de resultado das operações, através do mecanismo existente useToast.
- Preservar os padrões estabelecidos para formulários, HubGrid, HubSelect, botões, filtros, pesquisa, paginação, estados, diálogos e confirmações.
- Garantir aderência aos temas Light e Dark.
- Garantir responsividade em desktop, tablet e mobile.
- Garantir acessibilidade, contraste, navegação por teclado e estados de foco.
- Respeitar a internacionalização nos quatro idiomas oficiais do Gerit Web: pt-PT, pt-BR, en-US e es-ES.
- Não criar componentes, estilos ou mecanismos paralelos quando já existir uma solução oficial no Design System.
- Antes de implementar, identificar os componentes e padrões oficiais aplicáveis à funcionalidade.
- Durante a revisão e homologação, verificar explicitamente a aderência ao Design System, apresentando evidências verificáveis.
- Corrigir todas as não conformidades identificadas dentro do escopo da implementação antes de disponibilizar o PR para merge humano.
- Não alterar unilateralmente os padrões oficiais do Design System para acomodar uma implementação específica.
- Qualquer evolução dos padrões oficiais do Design System exige fundamentação técnica e aprovação humana explícita.

A aderência ao Design System é um critério obrigatório de aceitação, com a mesma importância dos requisitos funcionais, técnicos, de segurança e qualidade.
Uma implementação funcionalmente correta, mas não aderente ao Design System Gerit Web, não pode ser considerada concluída nem declarada pronta para merge humano.

## Diretriz de resolução autônoma de impedimentos técnicos

- Não interromper uma implementação ou homologação por impedimentos técnicos cuja causa esteja identificada e cuja resolução esteja dentro do escopo autorizado.
- Sempre que os opt-ins, runners, preflights, testes ou mecanismos existentes forem insuficientes, analisar, corrigir, complementar ou recriar os mecanismos necessários dentro da infraestrutura existente, somente quando indispensável à entrega e autorizado pelo escopo. Esta diretriz não autoriza criar infraestrutura, iniciar manutenção de infraestrutura como iniciativa paralela, alterar configurações por tentativa e erro ou contornar gates.
- Implementar soluções fundamentadas em evidências técnicas, sem tentativa e erro.
- Preservar os objetivos de segurança dos gates, corrigindo as suas limitações sem eliminar os controlos necessários.
- Não solicitar autorização funcional adicional para mutações necessárias em QA, independentemente da capability.
- Executar autonomamente análise, implementação, testes, smoke, correções, commits, push, criação de PR e acompanhamento dos checks CI.
- Reservar a intervenção humana normal para análise, aprovação e merge dos PRs. Decisões funcionais e arquiteturais materiais não autorizadas permanecem sob responsabilidade do mantenedor.
- Reportar um bloqueio definitivo apenas quando não existir uma solução tecnicamente viável dentro do escopo e das permissões autorizadas, apresentando evidências concretas.
- Não contornar restrições obrigatórias de segurança da plataforma ou da Regra Zero.

## Regras de governança Gerit

- Respeitar integralmente o `AGENTS.md` e o Playbook Gerit.
- Preservar branches, worktrees e alterações existentes, exceto a eliminação segura de branches locais integradas expressamente autorizada na política de cleanup deste documento.
- Não enfraquecer gates de CI, segurança ou qualidade.
- Selecionar testes E2E com base no impacto real do diff.
- Não executar merges automaticamente.
- Não executar deploys manuais sem autorização.
- Apresentar evidências verificáveis antes de declarar uma capability concluída.

## Smoke E2E visual — Playwright Chromium headed

Sempre que o smoke visual for necessário:

- Sempre executar no Windows Host autorizado.
- Utilizar exclusivamente o Playwright Test e os scripts e runners canônicos existentes no repositório, com Chromium headed iniciado pelo próprio Playwright.
- Simular a interação de um utilizador humano.
- Maximizar a janela do browser.
- Efetuar login pela interface e confirmar HTTP 200.
- Navegar pelo menu lateral.
- Testar pesquisa e filtros.
- Executar os fluxos funcionais da capability afetada.
- Validar formulários, mensagens, confirmações e estados visuais.
- Utilizar cursor visível e slow motion, conforme configuração E2E existente.
- Guardar evidências de execução, screenshots e traces quando aplicável.
- Não executar regressão visual de toda a aplicação sem impacto transversal comprovado.
- Sempre que necessário executar mutações reais em QA independente do capability, sem precisar autorização explícita.

A autorização de mutações não dispensa preflights, opt-ins técnicos, guards, autenticação, autorização, isolamento por tenant ou cleanup determinístico. Não substituir o smoke canônico por Playwright MCP, ferramentas paralelas ou evidências artificiais. Não confundir execução parcial de smoke com certificação integral.

# Normas técnicas e operacionais complementares

## Stack e comandos

- Next.js 16.4.6 App Router, React 18, TypeScript 5 em modo strict.
- Tailwind CSS 3, shadcn/ui, `next-i18next`, React Query e Winston.
- Node.js `>=24.0.0 <25`; npm `>=10`.
- `npm run dev`, `npm run build`, `npm run lint`, `npm run clean`.
- Typecheck completo: `npx tsc --project tsconfig.typecheck.json --noEmit`.
- Não presuma que exista framework de testes. Confira os scripts em `package.json` antes de executar comandos adicionais.

## Arquitetura

| Camada | Responsabilidade |
| --- | --- |
| `core/` | Configuração, constantes, ambiente, erros, tipos e utilitários sem React. |
| `platform/` | Autenticação, i18n, API, adapters, contratos, mappers, query, storage, acesso, tenant e providers. |
| `domains/` | Domínios de negócio como operations, identity, catalogs, platform-admin e workspace. |
| `shared/` | UI reutilizável, HubGrid, tabelas, layout, formulários e feedback. |
| `app/` | App Router; páginas finas que apontam para os domínios. |

Use o alias `@/*`. Componentes em PascalCase; hooks e funções em camelCase. Adicione `"use client"` apenas para hooks ou APIs do browser. Mantenha `trailingSlash: true`, imagens unoptimized e o mapeamento `@/*` existente.

## API e domínios

- Chamadas de API do browser usam o proxy same-origin `/api/gerit/v1/{resource}/...`; não chame o backend diretamente do browser.
- Respeite o padrão do domínio: `fetchWithAuth()` de `useAuth()` ou `useHttpClient()` de `platform/api`. Não crie outro client sem necessidade.
- Verifique `response.ok`; ao tratar JSON opcional use `.json().catch(() => null)`.
- Preserve contratos REST e paginação existentes (`items`, `totalItems`, `pageNumber`, `pageSize`, `totalPages`).
- Centralize query keys em `platform/query/query-keys.ts`, escopando por tenant quando aplicável.
- Siga os padrões de HubGrid e páginas operacionais já existentes. Preserve as traduções em `locales/pt-PT`, `locales/pt-BR`, `locales/en-US` e `locales/es-ES` quando tocar conteúdo localizado.

## Segurança e ambiente QA/HML

- O único ambiente publicado existente do Gerit Web é QA/HML. Não existe ambiente de produção. O nome técnico legado `production-vianahub` não altera a classificação funcional do ambiente.
- Nunca exponha, copie ou registre passwords, tokens, JWT, cookies, chaves privadas, connection strings ou dados pessoais desnecessários.
- Não armazene segredos em arquivos versionados, journal, goals ou memória compartilhada.
- Valide autorização no servidor e mantenha isolamento por tenant. Não confie em permissões de UI como controle de acesso. Não enviar `TenantId` explicitamente quando o contrato determina sua derivação da autenticação.
- Mutações de teste necessárias em QA/HML têm autorização funcional permanente, independentemente da capability. Limitar as mutações aos dados de teste criados pela própria execução ou fixtures de teste autorizadas, preservar dados reais e comprovar cleanup e restauração do estado inicial quando aplicável.
- Não alterar infraestrutura do ambiente (VPS, Cloudflare, Traefik, Docker, schema de banco, GitHub Environments ou secrets), não acessar nem modificar diretamente a base de dados e não fazer deploy manual sem autorização expressa. Preservar os mecanismos de segurança existentes.
- O deploy da aplicação é controlado por `.github/workflows/deploy.yml`. Mudanças funcionais não devem promover `develop` para `main` nem realizar merge automaticamente.

## Branches, fluxo direto e PRs

- Features, melhorias e correções comuns partem de `origin/develop` atualizado e abrem PR para `develop`, usando `feature/*` ou `fix/*`.
- Somente hotfix real do ambiente publicado, expressamente autorizado pelo mantenedor, parte de `main`, usa `hotfix/*` e abre PR para `main`.
- Nunca faça commit direto ou push para `develop`/`main`; nunca use force push, `reset --hard`, `clean -fd`, merge automático ou altere proteção de branch.
- Antes de criar branch, confira `git status`, busque referências remotas e preserve qualquer trabalho local. Não descarte nem sobrescreva alterações alheias ao escopo.
- Codex pode executar Git mutável nas branches de trabalho autorizadas, além das atualizações locais por fast-forward e do cleanup seguro definidos neste documento. Após gates e revisões aprovados, realizar stage explícito dos arquivos autorizados, commit, push sem force somente da branch de trabalho e abertura de PR para a base declarada.
- Executar autonomamente os testes, gates e revisões de segurança e código aplicáveis, registrando evidências reais.
- Verificar remotamente o PR, HEAD, base, mergeabilidade e checks obrigatórios. Não criar PR duplicado.
- Toda etapa de entrega que exija integração termina com PR aberto e aprovado pelos checks obrigatórios, aguardando merge humano (`WAITING_HUMAN_MERGE`). Tarefas exclusivamente de análise, validação ou cleanup sem diff não exigem PR artificial.
- Merge em `develop` ou `main` é exclusivamente humano. Não alterar proteções de branch. Não fazer deploy manual sem autorização.

## Quality Gates

Gates padrão: `git diff --check`, `npm ci`, `npm run lint`, `npm run build` e `npx tsc --project tsconfig.typecheck.json --noEmit`. Registre comando, código de saída, resultado e falhas reais. Não reporte PASS quando um comando falhar. Execute testes adicionais somente se existirem e forem aplicáveis.

- Executar testes automatizados, revisões de segurança e de código, classificador de impacto e validações adicionais exigidas pela governança vigente.
- Para tarefas exclusivamente estruturais ou documentais, determinar os gates aplicáveis a partir do diff e das políticas existentes. Não desativar checks obrigatórios.
- Reutilizar evidências anteriores somente quando equivalência de conteúdo, ambiente e configuração estiver comprovada e os gates oficiais permitirem. Distinguir resultados reutilizados, reexecutados e CI.
- Não declarar PASS sem execução ou evidência válida e identificada. Preservar logs sanitizados e rastreabilidade.

## Release, sincronização e encerramento

- Após merge humano da implementação em `develop`, validar o merge, certificar o diff efetivo da release e criar PR `develop` → `main`, acompanhando os checks obrigatórios.
- Após merge humano em `main`, validar workflow oficial, SHA, imagem/digest quando disponíveis, publicação QA/HML e comportamento da versão efetivamente publicada conforme critérios aplicáveis. HTTP 200 isoladamente não comprova o SHA servido.
- Sincronizar historicamente `main` → `develop` através de PR quando necessário, com validação de ancestralidade, merge-base, árvores e diff efetivo. Acompanhar CI e aguardar merge humano. Não criar commits artificiais para forçar PR.
- Após merge da sincronização, confirmar `main` ancestral de `develop`, igualdade das árvores e ausência de diferenças funcionais inesperadas.
- Consolidar evidências e pendências. Não considerar sincronização, publicação ou merge como aprovação implícita de critérios de homologação não comprovados. Não declarar capability encerrada quando critérios obrigatórios permanecerem pendentes.
- Atualizar o roadmap distinguindo entregas publicadas de capabilities definitivamente encerradas. Não confundir o conjunto prioritário com o escopo funcional completo.

## Cleanup obrigatório de branches locais

- Ao finalizar cada entrega, manter exclusivamente `main` e `develop` como branches locais, ambas sincronizadas com suas referências remotas e `develop` ativa, desde que a eliminação das demais branches seja segura.
- Existe autorização permanente para eliminar branches locais de trabalho comprovadamente integradas, sem nova autorização funcional. Não existe autorização implícita para eliminar branches remotas ou worktrees.
- Inventariar branches, HEADs, worktrees e alterações locais. Confirmar que cada branch candidata possui HEAD ancestral de `origin/develop`, não contém commits exclusivos não integrados e não está associada a worktree ativa. Preservar branches que não cumpram essas condições e reportar a pendência concreta.
- Atualizar `main` e `develop` locais exclusivamente por fast-forward, quando necessário e seguro. Posicionar o repositório em `develop`. Utilizar somente `git branch -d <branch>` para eliminar branches locais elegíveis; não utilizar `git branch -D`.
- Não descartar alterações preexistentes, não eliminar worktrees, evidências de homologação, screenshots, traces, relatórios ou artefatos necessários à rastreabilidade.
- Confirmar inventário final, HEADs locais/remotos, working tree, integridade de `AGENTS.md` e ausência de alterações indevidas em `next-env.d.ts`. Se houver trabalho preexistente, preservá-lo e reportar sua condição em vez de impor uma working tree limpa por operação destrutiva.
- Só declarar cleanup integralmente concluído quando restarem exclusivamente `main` e `develop` locais e os critérios de integridade estiverem comprovados. Se houver branches não elegíveis, reportar cleanup parcial com evidências.

## Relatório e continuidade

- Relatar objetivo, escopo efetivo, fatos, hipóteses, lacunas, comandos, códigos de saída, resultados, evidências, arquivos alterados, estado Git e PR/CI quando aplicável.
- Reportar limitações, riscos residuais, impedimentos e resultados de cleanup. Não ocultar falhas nem declarar aprovação inexistente.
- Confirmar preservação de AGENTS.md e das restrições de execução, salvo alteração documental expressamente autorizada.
- As exceções operacionais históricas de Teams CRUD e Roles CRUD expiraram. Não constituem autorizações vigentes; seu histórico permanece no Git. As obrigações gerais de qualidade, segurança, escopo e preservação de trabalho continuam aplicáveis.

## Supervisor Agentic existente — utilização excepcional

As regras seguintes aplicam-se somente quando o mantenedor autorizar expressamente a utilização do supervisor Agentic existente e sua execução for compatível com as permissões efetivas do executor. Não iniciar, investigar, criar, ampliar ou modificar infraestrutura Agentic como parte do fluxo direto. O supervisor e os gates que necessitem de execução direta continuam a usar o Windows Host conforme descrito abaixo; as roles Codex podem usar o ambiente restrito quando compatível com o escopo e as permissões da tarefa. Uma referência técnica a sandbox não amplia essas permissões. Se o mecanismo existente não for compatível, não o executar nem alterar sua infraestrutura.

O framework do repositório está em `.codex/`, `agentic/` e `scripts/`. Consulte `agentic/README.md` antes de executar o loop. Papéis disponíveis: `orchestrator`, `architect`, `implementer`, `tester`, `security` e `reviewer`.

- O supervisor PowerShell executado pelo operador no host é a única autoridade para state oficial, quality gates finais, reviews e transições. Invoca cada role Codex em processo independente e valida JSON com goal, role, invocation ID e snapshot exatos. Orchestrator não pode agregar nem declarar execução/PASS de outras roles; nenhuma role escreve state/journal, gates/reviews finais ou `FINAL_STATE`. Architect faz discovery/planning; implementer é a única role que edita arquivos funcionais permitidos pelo goal; tester apenas analisa evidência de gates já executados pelo supervisor; security e reviewer são read-only. O supervisor registra command fingerprint, artifact sanitizado, exit code, timestamp e provenance, além de `controller`, `actor`, `action`, `files_changed` e `result`.
- Use subagentes somente para tarefas independentes. Não permita que dois agentes editem os mesmos arquivos simultaneamente.
- Cada goal tem objetivo, escopo, critérios de aceite e plano em Markdown. State e journal são gravados exclusivamente pelo supervisor; o journal corrente pertence a um único goal e resume valida seu cabeçalho contra state, branch e base. Planos em `agentic/plans/**` são artefatos locais de controle e ficam fora de commit/classificação.
- O supervisor PowerShell é o único responsável por Git mutável: validar a working tree, fetch, criar branch, stage, commit, push, criar PR e persistir seu número/URL. Roles Codex fazem discovery, planejamento, implementação, análise dos gates e revisões; somente o supervisor executa gates nativos e persiste `READY_TO_COMMIT` após validar evidências. Dentro de `codex exec`, proíba `git fetch`, `git add`, `git commit`, `git push`, `git checkout`/`switch`, criação de PR, merge e alterações em refs. Git read-only (`status`, `diff`, `diff --check`, `branch --show-current`, `log`) pode ser usado. Nunca use force push, `reset --hard`, `clean -fd`, push para `develop`/`main`, merge automático ou deploy.
- Antes de aceitar `READY_TO_COMMIT`, o supervisor exige evento de journal com `actor: implementer`, `action`, `result: PASS` e `files_changed` contendo cada arquivo funcional alterado; state/journal são coordenação e ficam isentos.
- O único goal bootstrap isento de allowlist/provenance funcional é `agentic/goals/<State.goal_id>.md`, materializado por `agentic-start.ps1` após handoff `PreparedBranch` autenticado. O supervisor fixa SHA-256 no state, journal e âncora local imutável sob metadados Git (fora do sandbox do Codex), compara os três com o conteúdo antes de retomar/finalizar e inclui esse arquivo no commit para auditoria; nenhum agente pode alterá-lo. O hash nunca é regenerado a partir do state/journal. `agentic/goals/**` não é control path nem recebe confiança genérica. Goals iniciados manualmente mantêm a validação normal.
- Estados válidos: `IDLE`, `DISCOVERY`, `PLANNING`, `IMPLEMENTING`, `TESTING`, `SECURITY_REVIEW`, `CODE_REVIEW`, `CORRECTING`, `READY_TO_COMMIT`, `READY_TO_PR`, `WAITING_FOR_QUOTA`, `RESUMING`, `WAITING_HUMAN_MERGE` e `FAILED`.
- Caminho de sucesso: `IDLE → DISCOVERY → PLANNING → IMPLEMENTING → TESTING → SECURITY_REVIEW → CODE_REVIEW → READY_TO_COMMIT → READY_TO_PR → WAITING_HUMAN_MERGE`. O Codex retorna somente recomendação JSON; o supervisor valida roles, hashes/snapshots, gates e reviews e persiste toda transição. `READY_TO_COMMIT` é aceito somente após essa validação; apenas o supervisor avança para PR após commit/push. Checkpoints ativos podem transicionar para `RESUMING` após interrupção do processo; quota passa por `WAITING_FOR_QUOTA → RESUMING` preservando a fase pendente. Falhas recuperáveis seguem por `CORRECTING`; `FAILED` e `WAITING_HUMAN_MERGE` são terminais.
- Limites por goal: 8 iterações, 40 chamadas de agente e 3 falhas consecutivas. Se esgotados, grave `FAILED` com causa objetiva.
- Quota não é falha do goal. Registre o checkpoint, preserve branch/diff/journal e use `WAITING_FOR_QUOTA`. Não invente API de quota nem reset. Se Codex não informar reset, espere no mínimo 15 minutos para limites desconhecidos/temporários e 6 horas para limite semanal antes de nova tentativa. Nunca faça sondagem contínua.
- A retomada lê state, goal, plano e journal antes de agir. Se ai-memory estiver indisponível, registre isso e continue usando o journal local.
- Só o supervisor cria commit, push e PR depois de validar branch/base, escopo de arquivos, quality gates, security PASS e reviewer PASS. Push é limitado à branch de trabalho e PR usa a base declarada no goal. `WAITING_HUMAN_MERGE` só é válido depois de o supervisor verificar PR aberto com URL, número, head e base correspondentes. Não faça merge nem deploy.
- Para iniciar trabalho pelo Codex Desktop, use `agentic/prompts/front-door.md` para preparar intake em `agentic/state/intake.md`. O operador deve executar `scripts/agentic-start.ps1` em PowerShell normal no host, fora do sandbox Codex, para que gates npm/nativos sejam executados pelo supervisor host. O Desktop não deve iniciar o supervisor dentro do sandbox. O supervisor valida árvore/allowlist, cria branch, materializa goal e invoca roles confinadas. Nunca inclua segredo, path absoluto, traversal, curingas ou repo inteiro. O fluxo mantém quota/resume e termina em `WAITING_HUMAN_MERGE` ou `FAILED`.

#### Memória e journal (no fluxo Agentic)

Use ai-memory por MCP sempre que o servidor estiver disponível. Prefira consulta e escrita de conhecimento durável do projeto. A memória é auxiliar: journal, state e plano locais são a fonte de continuidade. Nunca adivinhe endpoints nem grave segredos ou PII.

`agentic/journal/current.md` é append-only durante um goal. Ao concluir, salve snapshot em `agentic/journal/history/`. Planos ficam em `agentic/plans/`; goals ficam em `agentic/goals/`.
