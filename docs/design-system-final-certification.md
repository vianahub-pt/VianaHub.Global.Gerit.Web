# Certificação final do Design System Gerit Web

**Data:** 2026-12-02
**Branch de trabalho da atualização #172:** `docs/team-members-certification-reconciliation`
**Baseline:** `develop` no merge SHA `428b3de21050deccbfa29b80d63a7fe30c922ce6` (PR #463, merge humano em 2026-12-02)
**Classificação deste ciclo:** `GERIT_TEAM_MEMBERS_BUSINESS_DECISION_REQUIRED`
**Estado de aprovação:** rubrica nova, escopo operacional e resultados sujeitos à revisão humana no PR. Não há certificação definitiva nem aprovação oficial SAP Fiori, IBM Carbon ou WCAG.

## 1. Objetivo e referências

Este relatório fecha a reconciliação documental da migração, sem reiniciá-la ou iniciar modernização arquitetural. O modelo mantém SAP Fiori Horizon como referência de qualidade visual enterprise; IBM Carbon como referência complementar de engenharia, tokens, semântica e acessibilidade; e Gerit Hub como sistema próprio de componentes, identidade, responsividade e comportamento.

Não foram instalados SAPUI5 nem Carbon React, e não se pretende copiar integralmente identidades externas. Os nomes SAP Fiori Horizon e IBM Carbon expressam referências internas, não certificação dos respetivos produtos.

A rubrica SF01–SF05 e GH01–GH05 abaixo é uma **nova proposta para aprovação humana**. Não é recuperação dos critérios históricos. A redação histórica original e a composição das antigas 22 superfícies não foram recuperadas; não serão objeto de novas buscas extensivas.

## 2. Baseline Git e proveniência

- PR #459 integrado em `develop` pelo merge `0d562cc953649f4448c2878fa08deef92170f5e3`.
- PR #460 integrado em `develop` pelo merge `faee5d3b96b667c9d9e1297aca2921613b8f5d13`.
- PR #461 integrado em `develop` pelo merge `906ef0454667de67e81c42c1f047ffbfb97835fd`.
- PR #462 integrado em `develop` pelo merge `e16d212c6b2f15ed7935e4bd9b795046f6cbabf0`.
- PR #463 integrado em `develop` pelo merge `428b3de21050deccbfa29b80d63a7fe30c922ce6`.
- `develop` estava atualizado nesse SHA; a working tree estava limpa antes da documentação; havia uma worktree.
- A branch #171 `fix/design-system-final-gap-resolution` parte do merge #462 atualizado em `develop`; sua working tree estava limpa antes do trabalho.
- Branches e alterações anteriores foram preservadas; o Prompt #170 acrescenta correções do runner E2E e de contraste em HubGrid. Não foram usados checkpoints Agentic.
- A diff do PR #460 posterior ao merge #459 não continha alterações em `app/`, `domains/`, `shared/` ou `platform/`; o PR #460 alterou dependências, lockfile, teste de segurança e documentação. Esta continuação #170, em separado, altera `shared/hub-grid/` e exige a validação visual documentada abaixo.

A captura visual foi produzida no ciclo #166-R e está contextualizada pelos relatórios versionados e pela integração #459. O manifest JSON não inclui o SHA Git de origem. Portanto, a associação com o commit de captura não é comprovável criptograficamente a partir do próprio artefato; a ausência dessa propriedade é uma limitação de proveniência, não motivo isolado para invalidar as capturas. O diff de runtime desde #459 foi inspecionado e não apresenta mudanças.

### Atualização #171 — dependência API e reavaliações

- PR #463 foi integrado por merge humano em `develop` no SHA `428b3de21050deccbfa29b80d63a7fe30c922ce6`; esse é o HEAD Web e a base desta continuação.
- A leitura read-only do Gerit API confirmou `develop` em `8b6fdcd2b9e1728a6305435c36edfaee3a3bcc05`. No commit API `d83a125cc2a54a1600bc3b7c42b0b6c8badfc56a` (“Evolução da aplicação”, 2026-04-09), a migração renomeou os endpoints, entidades, repositórios e mappings TeamMember para Employee e mudou o endpoint de vínculos `TeamMembersTeams` para `EmployeeTeams`. O commit está associado ao PR API #37 (“Refatoando ClientFiscalData”); não foi encontrada issue ou decisão funcional específica que explique a retirada da página global ou o destino da função.
- Comparação de domínio: `TeamMember` e `Employee` compartilham `Id` (identity), `TenantId`, `Name`, `TaxNumber` (nullable, até 20 caracteres), `IsActive`, `IsDeleted`, auditoria, contatos e endereços. `TeamMember` possuía `FunctionId` obrigatório com FK composta por tenant; `Employee` não tem `FunctionId`. `EmployeeTeam` introduz vínculo separado Employee × Team, `IsLeader`, datas de início/fim e ciclo de vida; suas consultas são aninhadas sob `/v1/employees/{employeeId}/teams`, e não oferecem listagem global por equipe. Há sobreposição de campos, mas não prova de preservação/transformação de dados ou equivalência integral.
- A API documenta `EmployeeTeams` como child/sub-resource e marca o valor de negócio como `needs product decision`, observando que não se deve exigir uma página global artificial. `EmployeeFiscalData` também é child/sub-resource e tem TaxNumber em DTO próprio, enquanto o agregado Employee atual igualmente mantém `TaxNumber`; não se deve inferir que esse recurso substitui a propriedade no contrato anterior.
- A busca no repositório API não identificou uma migration versionada que documente transformação de `TeamMembers` em `Employees`; scripts/esquemas SQL encontrados não demonstram por si só execução nem preservação dos dados existentes. O commit renomeia/substitui os artefatos de domínio e persistence, mas não permite concluir a estratégia aplicada ao banco de QA/produção.
- O contrato Web atual mantém a rota global `/teamMembers/`, menu, lista HubGrid com pesquisa por nome/função e estado, formulário Nome/Função/Número fiscal, operações de criação/edição/ativação/desativação/exclusão e bulk upload, além de permissões e traduções. O cliente continua chamando `/api/gerit/v1/team-members/...`; a capability está presente, mas o endpoint correspondente não está no API publicado em QA. Apontá-la para Employee/EmployeeTeam mudaria a semântica sem contrato aprovado.
- A coleção Postman do API ainda contém chamadas `team-members`, mas está desatualizada em relação ao código e ao OpenAPI atual. A especificação publicada em QA respondeu HTTP 200 no caminho OpenAPI documentado, `info.version: v1`, e lista Employees paginados, mas não `team-members/paged`. O smoke anterior observou 404 no mesmo recurso por meio do proxy same-origin. A causa é endpoint ausente na versão API publicada/configurada em QA, não composição de URL, método ou paginação do Web. O OpenAPI não expõe um número de build/deployment que permita identificar o SHA publicado.
- Nenhuma alteração foi feita no Gerit API. A classificação é `GERIT_TEAM_MEMBERS_BUSINESS_DECISION_REQUIRED`: é necessária decisão de produto sobre (A) restabelecer um recurso global Team Members e definir a função; (B) encerrar/substituir a capability global e aprovar revisão da rota, permissões e matriz; ou (C) definir outra semântica e contrato. A documentação disponível não decide entre essas alternativas nem demonstra transformação de dados. Após a decisão e disponibilização do contrato em QA, executar as quatro combinações reais. Não apontar o Web para Employees sem decisão contratual.
- O scanner de #170 chamou nove campos técnicos de “sem nome”: Users detalhe (1) e Clients criação/detalhe (4 em cada). A captura acessível do Chromium identificou exatamente `hub-image-file` em Users detalhe; e, em cada superfície Clients, `client-party-type-required`, `client-acquisition-source-required`, `client-business-status-required` e `hub-image-file`. Os três auxiliares de validação do HubSelect já eram `aria-hidden`; o input de arquivo oculto do HubImage era acionado pelo dropzone acessível e agora também declara `aria-hidden`. O nome calculado não se aplica a esses elementos ocultos (vazio e fora da árvore assistiva). Os controles correspondentes expostos têm os nomes calculados **“Selecionar ou largar uma imagem”** (button), **“Tipo de pessoa”**, **“Origem de aquisição”** e **“Estado comercial”** (comboboxes), todos sem nomes vazios. O dropzone mantém operação por clique e teclado; suas chaves de tradução seguem nos quatro locales `pt-PT`, `pt-BR`, `en-US` e `es-ES`. A captura avaliou 12/12 combinações nas três superfícies, encontrou **0 controles expostos sem nome** e reclassificou os nove registros históricos como elementos técnicos ocultos, não defeitos de nomes acessíveis.
- Artefato focado: `.e2e-debug/design-system-complete-visual-certification-2026-12-02/e16d212c6b2f-mx5zsfqq-1mm0/` (12 screenshots Light/Dark × Desktop/Mobile; hashes e resoluções verificados; manifest e relatório). `sourceCommit` é o HEAD base `e16d212c6b2f15ed7935e4bd9b795046f6cbabf0`; `sourceFingerprint` `9409ce35ff91dfed7f3d8e7be58ed940e3a571752685cd2ddf8150cda7c3c85f` identifica as fontes avaliadas. Os artefatos são locais/ignorados e preservam as evidências anteriores.

## 3. Escopo e inventário de superfícies

A superfície elegível para a **matriz operacional proposta** é a UI de negócio com lista, criação, edição/detalhe, seleção de tema e layouts associados às capabilities em migração. Uma superfície é uma experiência/estado de rota; rotas legadas que apenas redirecionam não criam nova superfície. O escopo não presume que as 22 superfícies históricas sejam estas 25.

### 3.1 Cobertura visual herdada

O manifest `.e2e-debug/visual-fidelity-2026-12-02/after/capture-manifest.json` declara 52 combinações, 118 capturas e 13 superfícies. Cada superfície possui Light/Dark em Desktop 1440×900 e Mobile 390×844.

| Capability / superfície | Light desktop | Light mobile | Dark desktop | Dark mobile |
| --- | --- | --- | --- | --- |
| Actions — lista | PASS | PASS | PASS | PASS |
| Actions — criação | PASS | PASS | PASS | PASS |
| Roles — lista | PASS | PASS | PASS | PASS |
| Roles — criação | PASS | PASS | PASS | PASS |
| Resources — lista | PASS | PASS | PASS | PASS |
| Resources — criação | PASS | PASS | PASS | PASS |
| Equipment Types — lista | PASS | PASS | PASS | PASS |
| Equipment Types — criação | PASS | PASS | PASS | PASS |
| Teams — lista | PASS | PASS | PASS | PASS |
| Teams — criação | PASS | PASS | PASS | PASS |
| Users — lista | PASS | PASS | PASS | PASS |
| Users — criação | PASS | PASS | PASS | PASS |
| User Preferences | PASS | PASS | PASS* | PASS* |

\* As duas combinações Dark de User Preferences também têm evidência canónica de persistência pela API, reload e opção Dark selecionada.

O manifest especifica runner Playwright Chromium headed maximizado com slow motion configurado, viewport, resolução, tema aplicado, prontidão de fontes/imagens, política de dados, sanitização, elementos protegidos, critérios genéricos, resultado, caminho e SHA-256. A verificação nesta branch confirmou 118 caminhos únicos presentes e 118/118 hashes iguais ao manifest. O arquivo contém 293 PNGs ao todo; os 175 PNGs não referenciados pelas 118 entradas incluem tentativas, comparações e outras variantes, e não aumentam o denominador da matriz. Contact sheets servem como índice, não como substituto das imagens originais.

User Preferences Dark foi persistido via UI/API e continuou selecionado após reload. O relatório #166-R registra cleanup `PASS`, API e storage restaurados. O smoke read-only registou 13 tentativas de escrita abortadas antes da rede QA (`reachedQa=false`). Estas evidências são herdadas, não reexecutadas neste ciclo.

### 3.2 Inventário operacional proposto: 25 superfícies / 100 combinações

A enumeração das rotas App Router identifica as 13 superfícies acima e mais 12 experiências de negócio reais. Os seis estados de edição/detalhe são entradas distintas porque o conteúdo carregado e os controlos diferem da criação, ainda que usem o mesmo formulário. Clients tem lista, criação e detalhe/edição. Equipments, Team Members e Vehicles têm listas próprias. Rotas antigas `/clients-details/[clientId]`, `/operations/clients` e `/operations/clients-details` redirecionam para experiências Clients atuais e são aliases, sem contagem adicional.

| Superfície adicional ativa | Rota principal | Light desktop | Light mobile | Dark desktop | Dark mobile | Motivo |
| --- | --- | --- | --- | --- | --- | --- |
| Actions — edição/detalhe | `/actions/[actionId]/` | PASS | PASS | PASS | PASS | Capturada na execução #169 e revalidada na matriz #170 |
| Roles — edição/detalhe | `/roles/[roleId]/` | PASS | PASS | PASS | PASS | Capturas técnicas da matriz #170 |
| Resources — edição/detalhe | `/resources/[resourceId]/` | PASS | PASS | PASS | PASS | Capturas técnicas da matriz #170 |
| Equipment Types — edição/detalhe | `/equipment-types/[equipmentTypeId]/` | PASS | PASS | PASS | PASS | Capturas técnicas da matriz #170 |
| Teams — edição/detalhe | `/teams/[teamId]/` | PASS | PASS | PASS | PASS | Capturas técnicas da matriz #170 |
| Users — edição/detalhe | `/users/[userId]/` | PASS | PASS | PASS | PASS | Capturas técnicas da matriz #170 |
| Clients — lista | `/clients/` | PASS | PASS | PASS | PASS | Capturas técnicas #169/#170; contraste revalidado após correção |
| Clients — criação | `/clients/new/` | PASS | PASS | PASS | PASS | Capturas técnicas da matriz #169/#170 |
| Clients — detalhe/edição | `/clients/[clientId]/` | PASS | PASS | PASS | PASS | Capturas técnicas da matriz #169/#170 |
| Equipments — lista | `/equipments/` | PASS | PASS | PASS | PASS | Capturas técnicas #169/#170; contraste revalidado após correção |
| Team Members — lista | `/teamMembers/` | NOT_TESTED | NOT_TESTED | NOT_TESTED | NOT_TESTED | Lista operacional distinta |
| Vehicles — lista | `/vehicles/` | PASS | PASS | PASS | PASS | Capturas técnicas #169/#170; contraste revalidado após correção |

A matriz operacional proposta reúne essas 12 superfícies com as 13 já cobertas: **25 × 4 = 100** combinações. Atualização #170/#171: **96 PASS, 4 NOT_TESTED (96%)**. As quatro combinações não testadas são Team Members — lista. A análise #171 confirmou que a rota foi removida do Gerit API e não está no OpenAPI publicado em QA. A matriz e a sua elegibilidade ainda precisam de aprovação humana no PR. A meta de 95% foi atingida; para 100% é necessária uma entrega API independente e publicação em QA de um contrato suportado.

As rotas públicas de login/termos, rotas administrativas de plataforma e páginas gerais/placeholder (`catalogs`, `workspace`, dashboard e landing) foram identificadas no inventário do router, mas não contadas entre as 25 superfícies de negócio propostas: pertencem a outras jornadas ou não são superfícies de capability CRUD da migração descrita nos prompts anteriores. Esta delimitação é uma proposta, não prova da composição da matriz histórica; a revisão humana pode alterar a elegibilidade sem apagar dados ou evidências.

### 3.3 Reconciliação histórica Clients

A referência histórica disponível é 22 superfícies × 2 temas × 2 viewports = 88 e resultado comprovado 2/88. Os relatórios anteriores identificam Clients como a origem das duas capturas, mas não identificam de modo recuperável as duas rotas/estados, temas, viewports e critérios. A evidência de Clients não foi adicionada às 52 combinações recentes nem foi presumida equivalente a uma das três superfícies Clients atuais. O inventário encontrou caminhos ativos e aliases, mas não reconstrói a lista histórica das 22.

Assim, os indicadores ficam separados: histórico **2/88 (2,27%)**; execução recente herdada **52/52 (100%)** na matriz de 13 superfícies; operacional proposta **96/100 (96%)** após #169/#170. Não se soma 52+2, não se presume que faltam exatamente nove superfícies, e não se reduz o denominador de 100 para melhorar a percentagem.

## 4. Rubrica proposta, critérios objetivos e avaliação

Condições abaixo são a baseline operacional proposta e devem ser aprovadas antes de usar os resultados como certificação. `PASS` requer todas as condições objetivas do critério em todo o escopo aplicável. `PARTIAL` significa evidência parcial ou cobertura incompleta; `FAIL` significa violação observada; `NOT_TESTED` significa ausência de avaliação suficiente. Nenhum FAIL P1/P2 foi comprovado neste ciclo. Resultados de screenshot que exigem julgamento humano são explicitamente limitados.

### 4.1 SAP Fiori Horizon — referência visual interna

| ID | Condição de aprovação proposta, definida antes da avaliação | Evidência disponível | Resultado e lacuna |
| --- | --- | --- | --- |
| SF01 — Hierarquia visual | Em todas as superfícies operacionais, título, secções, conteúdo, ação primária e ações secundárias devem manter ordem visual identificável; nenhuma sobreposição ou corte; revisão visual humana confirma leitura da hierarquia em ambas resoluções/temas. | Capturas com critério genérico `visual hierarchy`, estados visíveis e prontidão; 52/52 herdadas e 44/48 adicionais, total técnico 96/100. | **PARTIAL** — não há rubricagem por elemento, e a conclusão de hierarquia requer revisão humana; quatro combinações Team Members não foram observadas. |
| SF02 — Refinamento visual | Tipografia, espaçamentos, cores, bordas e alinhamentos devem usar padrões Gerit definidos; sem clipping ou desalinhamento observável; avaliador humano confirma acabamento em todas as combinações. | Capturas e fonte em `app/globals.css`; screenshots mostram renderização, não uma avaliação per-propriedade. | **PARTIAL** — sem comparação visual documentada de cada propriedade contra baseline e sem aprovação humana; cobertura também incompleta. |
| SF03 — Densidade informacional | Lista/formulário deve mostrar conteúdo representativo; títulos/campos continuam legíveis; grids estreitas oferecem scroll contido quando necessário e não comprimem cabeçalhos abaixo do limite testado de 96 px em mobile. | Manifest de lista/criação; `tests/shared/hub-grid-accessibility.test.mjs`; correção HubGrid do PR #458 e critério genérico de legibilidade. | **PARTIAL** — a matriz não mede legibilidade de todos os dados nem todas as superfícies; o limite de cabeçalho não prova qualidade visual integral. Revisão humana necessária. |
| SF04 — Experiência de interação | Jornadas elegíveis devem validar navegação, pesquisa/filtro, submissão, validação, confirmação/feedback e estados de erro aplicáveis; respostas e estado exibido coerentes. | Resultado herdado de homologação funcional 7/7; journeys por capability e matriz visual read-only. | **PARTIAL** — 7/7 é evidência funcional herdada; não demonstra cada estado/interação em todas as 25 superfícies e não foi reexecutada nesta certificação. |
| SF05 — Consistência visual | Cada superfície operacional deve passar em Light/Dark × Desktop/Mobile, com tema real, dimensões 1440×900 e 390×844, raiz pronta e sem overflow horizontal de página; preferência Dark persistida onde aplicável. | 52/52 na matriz herdada, 44/48 da matriz adicional, mais 12/12 revalidações focadas Users/Clients; User Preferences Dark persistido. | **PARTIAL** — 4/100 combinações Team Members estão `NOT_TESTED` pela ausência comprovada do endpoint na API publicada em QA; restantes capturas requerem julgamento visual humano. |

SAP Fiori Horizon proposto: **0/5 PASS; 5/5 PARTIAL**. Os 5 itens não passam a ser falhas; falta cobertura e julgamento explícito. A redação é nova e a avaliação visual de hierarquia, refinamento e densidade depende de aprovação humana.

### 4.2 Gerit Hub — implementação e comportamento próprios

| ID | Condição de aprovação proposta, definida antes da avaliação | Evidência disponível | Resultado e lacuna |
| --- | --- | --- | --- |
| GH01 — Reutilização | Nas 25 superfícies, componentes compartilhados aplicáveis são importados dos módulos `shared/`; duplicação relevante deve ser inventariada e justificada, sem implementar cópias equivalentes locais. | Busca de referências encontra HubGrid nas listas e HubSelect/HubSwitch/HubTabs em preferências e formulários; fonte dos domínios. | **PARTIAL** — exemplos de reutilização comprovados; não foi feito levantamento completo de todos os componentes e duplicações na superfície inteira. |
| GH02 — Consistência funcional | Testes de contrato/jornada validam comportamento, estados, validação e mensagens previstos, sem divergência observada, para todas as capabilities elegíveis. | Homologação funcional herdada 7/7 e testes da branch integrada; relatório anterior documenta flows. | **PARTIAL** — 7/7 é baseline funcional, não revalidação de todos os estados das 25 superfícies nem de cada contrato visual/foco. |
| GH03 — Design tokens | Cores, superfícies, tipografia e estados em componentes elegíveis usam tokens semânticos; Light/Dark mantêm pares definidos e nenhuma utilização de valor literal divergente é encontrada na auditoria do escopo. | Variáveis semânticas Light/Dark em `app/globals.css`; configuração Tailwind e componentes compartilhados. | **PARTIAL** — existência e definição de tokens observadas; não foi executada análise completa de adoção/valores literais nos 25 estados. |
| GH04 — Acessibilidade | Verificações automatizadas e manuais no escopo confirmam nomes/semântica, contraste medido, foco visível, teclado e comportamento de leitor de ecrã para controlos aplicáveis. | Diagnóstico DOM recalibrado para ignorar `aria-hidden`; 0 controles expostos sem nome em 3 superfícies reavaliadas; nomes computados do HubImage/HubSelect preservados; foco visível 3/3, contraste 590 amostras e 0 violações internas; dropzone tem teste de clique/teclado. | **PARTIAL** — não houve avaliação com leitor de ecrã nem revisão manual completa. Medição interna não é declaração WCAG. |
| GH05 — Responsividade | Todas as 100 combinações da matriz proposta renderizam nos dois viewports; sem overflow da página; grids preservam região rolável e cabeçalhos; formulários/navegação permanecem utilizáveis. | 96 combinações PASS em 24 superfícies mais 12/12 capturas focadas Users/Clients; HubGrid testa largura/scroll; manifests registram dimensões e overflow. | **PARTIAL** — Team Members permanece sem as quatro capturas até publicação de contrato API suportado em QA. |

Gerit Hub na nova rubrica: **0/5 PASS, 5/5 PARTIAL, 0 NOT_TESTED**. Cada critério tem evidência parcial documentada na tabela acima; GH05 tem 96/100 combinações capturadas, portanto sua classificação também é PARTIAL. Isto é separado do indicador histórico Gerit Hub **5/5 (100%)**, que foi herdado de objetivos anteriores cuja redação formal não está recuperada. Não substitui nem valida retroativamente esse 5/5.

### 4.3 IBM Carbon — engenharia complementar

Indicador herdado **1/1 (100%)**, conforme baseline anterior de engenharia. Esta certificação não reexecutou uma avaliação formal de adoção Carbon; não há dependência Carbon React nem SAPUI5 adicionada. Sem nova rubrica ou prova suficiente neste ciclo para afirmar certificação Carbon.

## 5. Segurança, testes e quality gates

A remediação do PR #460 está no HEAD de `develop`. O relatório [Remediação de dependências](security-dependency-remediation-2026-12-02.md) documenta as versões corrigidas e auditorias anteriores à integração: zero vulnerabilidades completas e runtime. O relatório #166-R contém a auditoria anterior à remediação (dois achados); essa tabela é histórica e foi substituída pelo relatório #167.

O Prompt #170 corrigiu navegação e reuso de rota no runner visual e corrigiu contraste dos controlos textuais de paginação do HubGrid. Não houve alteração de dependências ou contratos de API. Os gates abaixo foram executados nesta branch; o manifest local contém proveniência, capturas e integridade.

| Gate | Resultado neste ciclo |
| --- | --- |
| `npm ci` | exit 0 — PASS; 561 pacotes instalados, 562 auditados, zero vulnerabilidades. |
| `npm test` | Primeira execução após a última edição encontrou uma expectativa estática antiga do sanitizador (exit 1); teste corrigido. Reexecução final: exit 0 — PASS; 300 testes aprovados, zero falhas. |
| `npm run lint` | exit 0 — PASS; zero erros e 6 avisos preexistentes em `clients-create.tsx`, `gerit-dashboard-home.tsx` e `auth-context.tsx`. |
| `npx tsc --project tsconfig.typecheck.json --noEmit` | exit 0 — PASS. |
| `npm run build` | exit 0 — PASS; compilação e 36 páginas geradas. Aviso Next.js: suporte a React 18 será removido no Next.js 17. |
| `npm audit` | exit 0 — PASS; zero vulnerabilidades. |
| `npm audit --omit=dev` | exit 0 — PASS; zero vulnerabilidades runtime. |
| `git diff --check` | exit 0 — PASS; sem erros de whitespace. Git emitiu apenas aviso CRLF/LF para o spec Playwright. |
| E2E focado de contraste | exit 0 — PASS; 12/12 capturas em Clients, Equipments e Vehicles; nenhum elemento abaixo do limite interno na amostra. |
| Matriz operacional E2E | 2/2 testes Playwright — exit 0; resultado consolidado `GERIT_DESIGN_SYSTEM_API_DEPENDENCY_CONFIRMED`: 44/48 capturas anteriores, 4 Team Members `NOT_TESTED` pela rota ausente no OpenAPI QA; 44/44 hashes e resoluções válidos. Smoke #171 focado: 2/2 testes, 12/12 capturas em Users/Clients, login HTTP 200, zero controle exposto sem nome e zero escrita de negócio QA. |
| Quality gates #171 | `npm test` exit 0 (300/300); `npm run lint` exit 0 (0 erros, 6 avisos existentes); typecheck exit 0; `npm run build` exit 0 (36 páginas); `npm audit` e `npm audit --omit=dev` exit 0 (0 vulnerabilidades); `git diff --check` exit 0. |
| Quality gates #172 — reconciliação documental | `npm ci` exit 0 (561 pacotes adicionados, 562 auditados, 0 vulnerabilidades); `npm test` exit 0 (300/300); `npm run lint` exit 0 (0 erros, 6 avisos existentes); `npx tsc --project tsconfig.typecheck.json --noEmit` exit 0; `npm run build` exit 0 (36 páginas); `npm audit` e `npm audit --omit=dev` exit 0 (0 vulnerabilidades); `git diff --check` exit 0. Alteração apenas documental; E2E não reexecutado. |
| E2E #171 | Runner canônico headed: Users visual 2/2; superfícies afetadas 12/12 (0/12 combinações falhas, 9/9 candidatos corretamente classificados como `aria-hidden`, 0 controles expostos sem nome); HubImage funcional headed 1/1, incluindo role/nome do botão, clique e teclado. Uma tentativa inicial do teste HubImage falhou por expectativa fixa de cor antiga; o teste passou a comparar o token `--primary` e a reexecução passou. |

O npm também emitiu o aviso local `Unknown project config "shamefully-hoist"`. O diagnóstico anterior encontrou 9 candidatos em 3 superfícies porque contava inputs técnicos ocultos da árvore acessível: um seletor de arquivo acionado pelo dropzone HubImage e três proxies de validação do HubSelect em cada superfície. Após marcar também o seletor de arquivo como `aria-hidden` e corrigir a heurística, 0 controles expostos sem nome foram encontrados nas superfícies reavaliadas. Não foi executado leitor de ecrã. O contraste é uma heurística interna e não uma auditoria WCAG.

Manifest final: `.e2e-debug/design-system-complete-visual-certification-2026-12-02/906ef0454667-mx5yajl7-14zo/capture-manifest.json`. O diretório `.e2e-debug` é local/ignorado pelo Git. `sourceCommit` fixa o HEAD base da execução; `sourceFingerprint` `592a5e48a8dc6e8b7757db92e5695b6069eb462f2e19c8a70a52c25644716463` identifica as fontes modificadas da execução. As capturas não são incluídas no commit.

## 6. Dashboard independente

Percentuais são por indicador, sem média agregada. `Falta 95%` usa `ceil(0,95 × denominador) - numerador`; valores menores que zero viram zero. Baseline anterior é o valor nos relatórios #166-R/#167 ou a primeira medição proposta quando não havia percentual comparável. `N/A` significa indicador sem denominador ou percentual comparável.

| Indicador | Anterior | Atual | Δ pp | Numerador / denominador atual | Falta para 95% | Falta para 100% | Evidência / natureza |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Implementação técnica | 100% | 100% | 0 | 1/1 | 0 | 0 | Relatório #166-R; herdado, não reavaliado |
| IBM Carbon — engenharia | 100% | 100% | 0 | 1/1 | 0 | 0 | Baseline #166-R/#167; herdado, não reavaliado |
| SAP Fiori Horizon — rubrica proposta | 0% formal histórico | 0% PASS | 0 pp* | 0/5 PASS | 5 | 5 | Esta avaliação; nova rubrica, 5 PARTIAL |
| Gerit Hub — objetivos formais herdados | 100% (5/5*) | 100% (5/5*) | 0* | 5/5 | 0 | 0 | #166-R; herdado, não reavaliado, redação histórica ausente |
| Gerit Hub — rubrica proposta | N/A | 0% PASS | N/A | 0/5 PASS | 5 | 5 | Esta avaliação; 5 PARTIAL, 0 NOT_TESTED |
| Homologação funcional | 100% (7/7) | 100% (7/7) | 0 | 7/7 | 0 | 0 | #166-R/#167; herdado, não reexecutado |
| Homologação visual recente | 100% (52/52) | 100% (52/52) | 0 | 52/52 | 0 | 0 | Manifest e hashes verificados; herdado/revalidado quanto à integridade |
| Matriz histórica | 2,27% (2/88) | 2,27% (2/88) | 0 | 2/88 | 82 | 86 | Relatório #166-R; histórico, composição não recuperada |
| Matriz operacional proposta | 96% (96/100) | 96% (96/100) | 0 pp | 96/100 | 0 | 4 | Baseline #171 e atual; 52 herdadas + 44 capturas adicionais; quatro Team Members aguardam decisão funcional e contrato QA |
| Candidatos históricos a nome acessível | 9/9 suspeitos | 9/9 reclassificados | N/A | 9/9 ocultos + 0 expostos sem nome | 0 | 0 | 12 capturas focadas em 3 superfícies; nenhum dos nove está exposto à árvore acessível |
| Segurança — auditorias completas e runtime | 0% pass antes da correção (0/2) | 100% (2/2) | +100 pp | 2/2 gates sem vulnerabilidades | 0 | 0 | Relatório #167 no HEAD; herdado após #460; zero achados |
| Integração em `develop` — PRs #461/#462/#463 | 2/3 (66,67%) | 3/3 (100%) | +33,33 pp | 3/3 PRs integrados | 0 | 0 | Merges verificados por SHA neste ciclo |
| Integração deste documento em `develop` | 0% | 0% | 0 | 0/1 | 1 | 1 | Ainda depende de PR e merge humano; novo |
| Publicação em `main` desta certificação | 0% | 0% | 0 | 0/1 | 1 | 1 | Não houve merge para main ou deploy; novo |

\* Comparação histórica dos critérios formais não equivale a comparação de rubrica: os cinco critérios novos não foram testados como avaliação anteriormente. Para SAP, 0/5 é o placar formal ainda sem critérios históricos recuperados; o delta 0 pp apenas reflete o placar formal não alterado, não aprovação dos novos critérios. O 5/5 Gerit Hub permanece marcador herdado, distinto do 0/5 na proposta nova.

## 7. Lacunas, riscos residuais e backlog

- **P1/P2:** nenhum problema visual ou funcional P1/P2 foi objetivamente demonstrado durante esta revisão documental; por isso, nenhuma correção de aplicação foi iniciada.
- **Cobertura:** 96/100 combinações têm captura técnica. As quatro restantes são Team Members Light/Dark × Desktop/Mobile. A especificação OpenAPI em QA confirma ausência de `/v1/team-members/paged`; a retomada depende de decisão e entrega API independente, não de mudança inventada no contrato frontend.
- **Julgamento humano:** SF01–SF03 dependem de leitura visual humana; a documentação e screenshots não substituem a aprovação explícita.
- **Acessibilidade:** GH04 permanece `PARTIAL` no escopo completo. O diagnóstico mede DOM/contraste/foco, mas não cobre leitor de ecrã e não demonstra WCAG.
- **Adoção de tokens e reutilização:** GH01/GH03 têm evidência de exemplos, não auditoria exaustiva de duplicações ou valores divergentes.
- **Proveniência:** manifests antigos das 52 capturas não têm `sourceCommit` nem `sourceFingerprint`; os manifests recentes incluem ambos. Neles, `sourceCommit` identifica o HEAD-base da execução, enquanto `sourceFingerprint` identifica as fontes avaliadas; quando houve alterações locais ainda não commitadas, o SHA-base sozinho não identifica integralmente o código executado. Preservar essa distinção ao interpretar capturas e hashes.
- **Histórico:** matriz 22×4 não reconstruída. Não preencher as 86 combinações faltantes por inferência.
- **P3 opcional:** automatizar inventário de imports compartilhados/tokens; completar capturas da matriz operacional se o escopo for aprovado; incluir metadados source commit em novos manifests; executar auditoria de acessibilidade completa para o escopo aprovado.

## 8. Condições para certificação final

A certificação final interna requer revisão humana e decisão registrada sobre: (1) redação/condições SF01–SF05 e GH01–GH05; (2) escopo da matriz operacional e aliases; (3) as quatro combinações Team Members ainda não testadas por dependência de decisão funcional/contrato API em QA; (4) julgamento visual dos itens identificados; e (5) alcance de acessibilidade. A integração dos PRs #461/#462/#463 e os gates não substituem essas decisões. Até a decisão do domínio Team Members, a classificação correta deste ciclo é `GERIT_TEAM_MEMBERS_BUSINESS_DECISION_REQUIRED`; a certificação global permanece parcial.

## 9. Documentos e evidências relacionados

- `docs/design-system-visual-homologation-2026-12-02.md` — execução visual #165/#166-R, 52/52, 118 capturas e histórico.
- `docs/security-dependency-remediation-2026-12-02.md` — correção #167 e gates de dependência.
- `.e2e-debug/visual-fidelity-2026-12-02/after/capture-manifest.json` — metadados das 118 capturas elegíveis.
- `.e2e-debug/visual-fidelity-2026-12-02/before/` e `after/` — evidências originais e corrigidas; artefatos locais ignorados pelo Git.
- `.e2e-debug/visual-homologation-2026-12-02-final/` — baseline #165 preservado.
- `tests/e2e/design-system-read-only-visual-journey.spec.ts` — runner visual das sete capabilities.
- `tests/shared/hub-grid-accessibility.test.mjs` — verificações focadas do HubGrid.
