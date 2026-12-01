# VianaHub.Global.Gerit.Web — Instruções do repositório

Este documento define a arquitetura, as convenções técnicas e os guardrails de trabalho do Gerit Web. A comunicação deste projeto é em português do Brasil.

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
- Siga os padrões de HubGrid e páginas operacionais já existentes. Preserve as traduções em `locales/pt-PT`, `locales/en-US` e `locales/es-ES` quando tocar conteúdo localizado.

## Segurança e produção

- Nunca exponha, copie ou registre passwords, tokens, JWT, cookies, chaves privadas, connection strings ou dados pessoais desnecessários.
- Não armazene segredos em arquivos versionados, journal, goals ou memória compartilhada.
- Valide autorização no servidor e mantenha isolamento por tenant. Não confie em permissões de UI como controle de acesso.
- Produção é somente leitura por padrão durante desenvolvimento. Mutações de dados de teste em produção exigem autorização específica, prévia e delimitada, limitam-se a registos criados pela própria execução e requerem cleanup verificado. Não altere infraestrutura de produção (VPS, Cloudflare, Traefik, Docker, schema de banco, GitHub Environments ou secrets), não aceda nem modifique diretamente a base de dados e não faça deploy manual.
- O deploy da aplicação é controlado por `.github/workflows/deploy.yml`. Mudanças funcionais não devem promover `develop` para `main` nem realizar merge automaticamente.

## Branches e PRs

- Features, melhorias e correções comuns partem de `develop` e abrem PR para `develop`, usando `feature/*` ou `fix/*`.
- Somente hotfix real de produção parte de `main`, usa `hotfix/*` e abre PR para `main`.
- Nunca faça commit direto ou push para `develop`/`main`; nunca use force push, `reset --hard`, `clean -fd`, merge automático ou altere proteção de branch.
- Antes de criar branch, confira `git status`, busque referências remotas e preserve qualquer trabalho local. Não descarte nem sobrescreva alterações alheias ao goal.
- Todo trabalho autônomo termina com PR aberto, aguardando merge humano (`WAITING_HUMAN_MERGE`). Uma pessoa revisa e faz o merge.

## Quality gates

Gates padrão: `git diff --check`, `npm ci`, `npm run lint`, `npm run build` e `npx tsc --project tsconfig.typecheck.json --noEmit`. Registre comando, código de saída, resultado e falhas reais. Não reporte PASS quando um comando falhar. Execute testes adicionais somente se existirem e forem aplicáveis.

## Fluxo de desenvolvimento do Codex Desktop

O fluxo direto do Codex Desktop é o padrão. O supervisor Agentic é opcional e só é usado quando solicitado explicitamente ou exigido por uma política aplicável ao repositório.

### Fluxo direto (padrão)

- Codex verifica e prepara o workspace e branches de trabalho, preservando todos os ficheiros locais e alterações existentes.
- Codex pode executar Git mutável somente em branches de trabalho autorizadas. Nunca faça commit ou push direto para `develop` ou `main`; nunca use force push, `reset --hard` ou `clean -fd`.
- Codex implementa e executa os testes, gates e revisões de segurança e código aplicáveis. Registe comandos, códigos de saída, resultados e falhas reais; não declare PASS sem execução.
- Se a sandbox bloquear uma operação legítima, solicite execução no host pelo mecanismo de autorização disponível. Não contorne nem enfraqueça controlos de segurança.
- Após gates e revisões aprovados, Codex pode criar commit, fazer push somente da branch de trabalho e abrir PR para a base declarada.
- Merge em `develop` ou `main` é exclusivamente humano. Não faça deploy manual nem altere proteções de branch sem autorização.
- Produção permanece read-only, salvo autorização específica para uma operação delimitada. Nunca execute operações destrutivas em produção sem essa autorização.

## Política obrigatória de execução Windows Host — Git, GitHub e Playwright

Esta política complementa o fluxo direto deste repositório. Aplica-se ao Gerit Web; qualquer adoção no repositório Gerit API exige revisão própria.

- Antes de iniciar uma capability, confirme o repositório físico, a branch, o estado da working tree, o número de worktrees e o contexto efetivo de execução. Preserve todo trabalho existente e use o workspace Windows original; não crie cópias ou worktrees temporários como alternativa a uma operação bloqueada.
- Para operações Git que escrevam em `.git` ou dependam de rede autenticada — incluindo `fetch`, `switch`/`checkout`, `add`, `commit`, `push` e equivalentes — use o mecanismo aprovado de execução no Windows host autorizado. Solicite aprovação pontual no momento da operação quando necessária. Se a sandbox negar a operação por acesso read-only ou falta de credenciais, não repita a tentativa nela.
- Execute `gh` no mesmo contexto Windows autorizado que contém a autenticação existente. Não conclua que o host está sem autenticação apenas porque `gh` não está autenticado dentro da sandbox. Não mostre nem copie tokens, passwords ou arquivos de credenciais.
- A integração GitHub MCP pode ter acesso somente de leitura. Se uma escrita nela for recusada por permissão, tente uma vez a operação equivalente pelo `gh` autorizado no host; não repita chamadas equivalentes à integração sem alteração de permissões. Verifique PRs, refs, checks e mergeabilidade remotamente antes de reportar conclusão.
- Use os scripts e runners Playwright oficiais do repositório e o Chromium iniciado pelo próprio Playwright, em modo headed quando exigido. Não solicite nem use Computer Control, automação genérica de desktop, nem controle de janelas, rato ou teclado do utilizador.
- A sandbox continua apropriada para leituras e comandos que funcionem nela. Quando uma operação legítima autorizada for bloqueada, solicite imediatamente a aprovação pontual suportada para executá-la no host. Se a aprovação for recusada ou não estiver disponível, reporte a operação e o motivo verificável e pare; não altere ACLs, não solicite administrador e não contorne a política.
- Computer Control é permanentemente proibido. Full access não é autorizado por padrão. Nunca modifique ACLs, copie credenciais, use force push, faça merge automático ou desative proteções de branch.
- Antes de cada capability, confirme também o mecanismo autorizado de escrita Git, o acesso GitHub necessário à criação de PRs e a disponibilidade dos runners Playwright aplicáveis. Se houver autorização adicional, solicite-a pontualmente no momento da operação em vez de iniciar diagnósticos repetidos.
- Quando o supervisor Agentic for escolhido, esta política não transfere autoridade Git às roles: o supervisor host continua sendo o único responsável pelas operações Git mutáveis, e as roles permanecem sujeitas às proibições de execução descritas na seção do supervisor.

### Supervisor Agentic (opcional)

As regras seguintes aplicam-se somente quando o supervisor Agentic for escolhido.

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

Quando o supervisor Agentic for escolhido, use ai-memory somente por MCP quando o servidor estiver disponível e as ferramentas reais forem anunciadas. Prefira consulta e escrita de conhecimento durável do projeto. A memória é auxiliar: journal, state e plano locais são a fonte de continuidade. Nunca adivinhe endpoints nem grave segredos ou PII.

`agentic/journal/current.md` é append-only durante um goal. Ao concluir, salve snapshot em `agentic/journal/history/`. Planos ficam em `agentic/plans/`; goals ficam em `agentic/goals/`.

## Exceção operacional — Teams CRUD

Para a branch `feature/teams-crud`, com base em `develop`, o mantenedor autoriza expressamente um fluxo direto de desenvolvimento e entrega, sem utilização do supervisor Agentic.

- Codex pode implementar, modificar e testar exclusivamente os ficheiros funcionais de Teams e os respetivos testes e traduções.
- Codex pode executar diretamente os testes, lint, typecheck, build e E2E aplicáveis.
- As revisões de segurança e de código continuam obrigatórias, com resultados documentados.
- O operador autoriza Git mutável diretamente no PowerShell host para esta entrega, incluindo stage, commit, push da branch e criação do PR, após aprovação dos gates e revisões.
- O ficheiro AGENTS.md pode ser incluído no commit exclusivamente para documentar esta exceção.
- Não modificar o supervisor Agentic, os seus checkpoints, journals ou configurações.
- Não alterar Actions, UserPreferences, a API ou a infraestrutura de produção.
- Não fazer push direto para develop ou main.
- Não executar force push, reset destrutivo ou merge automático.
- O PR deve ter como base develop e aguardar merge exclusivamente humano.
- A exceção termina após a conclusão da entrega Teams.

Esta autorização não dispensa testes, segurança, revisão de código ou rastreabilidade.

## Exceção operacional — Roles CRUD

Para a entrega Roles CRUD, exclusivamente na branch `feature/roles-crud` criada a partir de `origin/develop` atualizado, o mantenedor autorizou o Codex Desktop a executar diretamente o desenvolvimento e a entrega. Esta autorização específica foi limitada a esse objetivo e terminou em `WAITING_HUMAN_MERGE`.

- O Codex pode consultar o remoto, criar somente `feature/roles-crud` a partir de `origin/develop` e executar operações Git nessa branch. Antes disso, deve verificar a working tree e as referências remotas, preservando todos os arquivos locais. Se uma colisão impedir a troca segura de branch, deve parar sem mover ou apagar arquivos.
- Alterações funcionais ficam limitadas aos caminhos concretos autorizados no intake Roles. `AGENTS.md` pode ser incluído no commit somente para documentar esta exceção.
- O intake `agentic/state/intake.md` e `.playwright-browsers/` devem ser preservados, não alterados e excluídos do commit.
- O Codex pode executar os gates, E2E e revisões de segurança e código exigidos pelo goal, registrando comandos, códigos de saída, resultados e falhas. Nenhum gate ou revisão pode ser declarado PASS sem execução.
- Git mutável limita-se a `feature/roles-crud`: stage explícito dos arquivos autorizados, commit, push sem force e PR para `develop`. É proibido fazer push em `develop` ou `main`, usar reset destrutivo ou limpeza indiscriminada, fazer merge ou executar deploy.
- Revisões, critérios de qualidade, validação de isolamento por tenant e cleanup dos testes continuam obrigatórios. O tenant deve permanecer derivado da autenticação; não se deve enviar `TenantId` explícito para a API de Roles.
- O merge para `develop` ou `main` permanece exclusivamente humano.
