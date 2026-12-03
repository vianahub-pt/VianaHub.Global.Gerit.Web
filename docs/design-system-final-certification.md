# Certificação final do Design System Gerit Web

> **Snapshot histórico Prompt #175 — 2026-12-02, metodologia anterior:** PR #466 foi integrado em `develop` no merge `9b97bf87cdd270598bf417c731f151934fd9f8fd`. O mantenedor aprovou o recorte complementar **24 superfícies × quatro combinações = 96/96**; a matriz original permaneceu em **96/100**, com as quatro combinações Team Members como `NOT_TESTED`. A classificação histórica nessa metodologia foi **9/10, GH04 PARTIAL**; foi substituída pela decisão #178 abaixo e permanece registrada apenas como histórico. Não constitui certificação oficial SAP Fiori, IBM Carbon ou WCAG.

**Data da atualização #178:** 2026-12-03
**Branch de trabalho da atualização #173 (histórico):** `feature/design-system-final-technical-closure`
**Baseline #173 (histórico):** `develop` no merge SHA `5cc2b5b0ea00fef2ced4d89467a05bc5530239e9` (PR #464)
**Classificação #173 (histórico):** `GERIT_DESIGN_SYSTEM_TECHNICAL_CLOSURE_READY_FOR_HUMAN_REVIEW`; a fotografia #175 e a classificação vigente #178 estão distinguidas na secção 8.
**Decisão de escopo #175:** aprovada nesta sessão em 2026-12-02; manter acessível a rota Team Members até decisão funcional separada. Esta decisão aprova o recorte de avaliação visual e não transforma as quatro combinações ausentes em PASS.

**Evidência #175:** 52/52 combinações da matriz original foram recapturadas com o runner oficial, `toast` transitório excluído, 116 PNGs com hash e relatórios persistidos por execução; 44/48 combinações adicionais existentes foram aproveitadas, totalizando 24 superfícies × 4 temas/viewports = 96/96 no recorte aprovado. Sete execuções Playwright headed read-only passaram (14 testes); nenhuma escrita empresarial chegou à API QA. A revisão das contact sheets não encontrou sobreposição ou corte persistente nas capturas limpas.

> **Decisão metodológica Prompt #178 — 2026-12-03:** o mantenedor aprovou a metodologia automatizada existente como suficiente para a aceitação interna de GH04 nesta migração. **GH04: PASS segundo a metodologia revista; Narrator: NOT_TESTED**, como atividade complementar não bloqueante. O denominador permanece dez critérios; não há equivalência declarada com leitor real nem conformidade WCAG. Certificação interna: **10/10 — 100%**; SAP Fiori: **5/5**; Gerit Hub: **5/5**. Matriz complementar: **96/96**; matriz original histórica: **96/100**.
>
> **Baseline #178:** branch `feature/design-system-gh04-final-certification`; `develop` em `77019c3e0c7513fefe93b8830cdf04d2eff60d93`, merge humano do PR #468. A tentativa autorizada com Computer Control terminou antes da validação: não houve ativação efetiva da janela Narrator, abertura da Speech Recap ou navegação das superfícies. A exceção está encerrada e Narrator permanece `NOT_TESTED`.
>
> **Evidência integrada #178:** relatório Playwright oficial `FOCUSED_PASS`, `sourceCommit` igual ao baseline e fingerprint coincidente; 12/12 combinações, screenshots e hashes verificados. O relatório mais recente contém 730 amostras heurísticas de contraste sem violações; o relatório anterior aprovado com 707 amostras é preservado como execução distinta e de commit anterior.

## 1. Objetivo e referências

Este relatório fecha a reconciliação documental da migração, sem reiniciá-la ou iniciar modernização arquitetural. O modelo mantém SAP Fiori Horizon como referência de qualidade visual enterprise; IBM Carbon como referência complementar de engenharia, tokens, semântica e acessibilidade; e Gerit Hub como sistema próprio de componentes, identidade, responsividade e comportamento.

Não foram instalados SAPUI5 nem Carbon React, e não se pretende copiar integralmente identidades externas. Os nomes SAP Fiori Horizon e IBM Carbon expressam referências internas, não certificação dos respetivos produtos.

A rubrica SF01–SF05 e GH01–GH05 abaixo é avaliada com evidência visual, testes, manifests e código. A redação histórica original e a composição das antigas 22 superfícies não foram recuperadas; esse histórico não altera os resultados atuais.

## 2. Baseline Git e proveniência

- PR #459 integrado em `develop` pelo merge `0d562cc953649f4448c2878fa08deef92170f5e3`.
- PR #460 integrado em `develop` pelo merge `faee5d3b96b667c9d9e1297aca2921613b8f5d13`.
- PR #461 integrado em `develop` pelo merge `906ef0454667de67e81c42c1f047ffbfb97835fd`.
- PR #462 integrado em `develop` pelo merge `e16d212c6b2f15ed7935e4bd9b795046f6cbabf0`.
- PR #463 integrado em `develop` pelo merge `428b3de21050deccbfa29b80d63a7fe30c922ce6`.
- PR #464 integrado em `develop` pelo merge `5cc2b5b0ea00fef2ced4d89467a05bc5530239e9`.
- `develop` estava atualizado nesse SHA; a working tree estava limpa antes da documentação; havia uma worktree.
- A branch #171 `fix/design-system-final-gap-resolution` parte do merge #462 atualizado em `develop`; sua working tree estava limpa antes do trabalho.
- Branches e alterações anteriores foram preservadas; o Prompt #170 acrescenta correções do runner E2E e de contraste em HubGrid. Não foram usados checkpoints Agentic.
- A diff do PR #460 posterior ao merge #459 não continha alterações em `app/`, `domains/`, `shared/` ou `platform/`; o PR #460 alterou dependências, lockfile, teste de segurança e documentação. Esta continuação #170, em separado, altera `shared/hub-grid/` e exige a validação visual documentada abaixo.

A captura visual foi produzida no ciclo #166-R e está contextualizada pelos relatórios versionados e pela integração #459. O manifest JSON não inclui o SHA Git de origem. Portanto, a associação com o commit de captura não é comprovável criptograficamente a partir do próprio artefato; a ausência dessa propriedade é uma limitação de proveniência, não motivo isolado para invalidar as capturas. O diff de runtime desde #459 foi inspecionado e não apresenta mudanças.

### Atualização #171 — dependência API e reavaliações

- PR #463 foi integrado por merge humano em `develop` no SHA `428b3de21050deccbfa29b80d63a7fe30c922ce6`.
- PR #464 foi integrado por merge humano em `develop` no SHA `5cc2b5b0ea00fef2ced4d89467a05bc5530239e9`; `develop` foi atualizado por fast-forward antes desta atualização #173.
- A leitura read-only do Gerit API confirmou `develop` em `8b6fdcd2b9e1728a6305435c36edfaee3a3bcc05`. No commit API `d83a125cc2a54a1600bc3b7c42b0b6c8badfc56a` (“Evolução da aplicação”, 2026-04-09), a migração renomeou os endpoints, entidades, repositórios e mappings TeamMember para Employee e mudou o endpoint de vínculos `TeamMembersTeams` para `EmployeeTeams`. O commit está associado ao PR API #37 (“Refatoando ClientFiscalData”); não foi encontrada issue ou decisão funcional específica que explique a retirada da página global ou o destino da função.
- Comparação de domínio: `TeamMember` e `Employee` compartilham `Id` (identity), `TenantId`, `Name`, `TaxNumber` (nullable, até 20 caracteres), `IsActive`, `IsDeleted`, auditoria, contatos e endereços. `TeamMember` possuía `FunctionId` obrigatório com FK composta por tenant; `Employee` não tem `FunctionId`. `EmployeeTeam` introduz vínculo separado Employee × Team, `IsLeader`, datas de início/fim e ciclo de vida; suas consultas são aninhadas sob `/v1/employees/{employeeId}/teams`, e não oferecem listagem global por equipe. Há sobreposição de campos, mas não prova de preservação/transformação de dados ou equivalência integral.
- A API documenta `EmployeeTeams` como child/sub-resource e marca o valor de negócio como `needs product decision`, observando que não se deve exigir uma página global artificial. `EmployeeFiscalData` também é child/sub-resource e tem TaxNumber em DTO próprio, enquanto o agregado Employee atual igualmente mantém `TaxNumber`; não se deve inferir que esse recurso substitui a propriedade no contrato anterior.
- A busca no repositório API não identificou uma migration versionada que documente transformação de `TeamMembers` em `Employees`; scripts/esquemas SQL encontrados não demonstram por si só execução nem preservação dos dados existentes. O commit renomeia/substitui os artefatos de domínio e persistence, mas não permite concluir a estratégia aplicada ao banco de QA/produção.
- O contrato Web atual mantém a rota global `/teamMembers/`, menu, lista HubGrid com pesquisa por nome/função e estado, formulário Nome/Função/Número fiscal, operações de criação/edição/ativação/desativação/exclusão e bulk upload, além de permissões e traduções. O cliente continua chamando `/api/gerit/v1/team-members/...`; a capability está presente, mas o endpoint correspondente não está no API publicado em QA. Apontá-la para Employee/EmployeeTeam mudaria a semântica sem contrato aprovado.
- A coleção Postman do API ainda contém chamadas `team-members`, mas está desatualizada em relação ao código e ao OpenAPI atual. A especificação publicada em QA respondeu HTTP 200 no caminho OpenAPI documentado, `info.version: v1`, e lista Employees paginados, mas não `team-members/paged`. O smoke anterior observou 404 no mesmo recurso por meio do proxy same-origin. A causa é endpoint ausente na versão API publicada/configurada em QA, não composição de URL, método ou paginação do Web. O OpenAPI não expõe um número de build/deployment que permita identificar o SHA publicado.
- Nenhuma alteração será feita no Gerit API. Pelo Prompt #173, Team Members permanece dependência funcional legada independente do fechamento visual. Não será recriado o endpoint, nem implementada a substituição por Employees/EmployeeTeams ou removida a capability. As quatro combinações permanecem `NOT_TESTED` na matriz original e exigem decisão funcional e contrato QA para futuras jornadas.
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

A matriz operacional original reúne **25 × 4 = 100** combinações: **96 PASS, 4 NOT_TESTED** (Team Members). A cobertura complementar aprovada é **24 × 4 = 96/96**, sem substituir nem alterar a matriz original. A análise #171 confirmou a rota ausente do OpenAPI QA; não houve nova chamada ao endpoint.

As rotas públicas de login/termos, rotas administrativas de plataforma e páginas gerais/placeholder (`catalogs`, `workspace`, dashboard e landing) foram identificadas no inventário do router, mas não contadas entre as 25 superfícies de negócio propostas: pertencem a outras jornadas ou não são superfícies de capability CRUD da migração descrita nos prompts anteriores. Esta delimitação é uma proposta, não prova da composição da matriz histórica; a revisão humana pode alterar a elegibilidade sem apagar dados ou evidências.

### 3.3 Reconciliação histórica Clients

A referência histórica disponível é 22 superfícies × 2 temas × 2 viewports = 88 e resultado comprovado 2/88. Os relatórios anteriores identificam Clients como a origem das duas capturas, mas não identificam de modo recuperável as duas rotas/estados, temas, viewports e critérios. A evidência de Clients não foi adicionada às 52 combinações recentes nem foi presumida equivalente a uma das três superfícies Clients atuais. O inventário encontrou caminhos ativos e aliases, mas não reconstrói a lista histórica das 22.

Assim, os indicadores ficam separados: histórico **2/88 (2,27%)**; execução recente herdada **52/52 (100%)** na matriz de 13 superfícies; operacional proposta **96/100 (96%)** após #169/#170. Não se soma 52+2, não se presume que faltam exatamente nove superfícies, e não se reduz o denominador de 100 para melhorar a percentagem.

### 3.4 Cobertura complementar das superfícies suportadas

| Medida | Capturas PASS | Denominador | Resultado | Delimitação |
| --- | ---: | ---: | ---: | --- |
| Matriz operacional original | 96 | 100 | **96%** | Preservada; inclui as quatro combinações Team Members como `NOT_TESTED`. |
| Superfícies atualmente suportadas | 96 | 96 | **100%** | Exclui analiticamente a lista Team Members (Light/Dark × Desktop/Mobile); não muda a matriz nem aprova o encerramento funcional. |

O denominador complementar aprovado é 24 superfícies × quatro combinações. Evidência: 52/52 recapturas limpas da matriz base e 44/44 adicionais. Essa métrica não altera a matriz original de 100 combinações.

## 4. Rubrica proposta, critérios objetivos e avaliação

As condições abaixo preservam a rubrica. `PASS` requer todas as condições aplicáveis; `PARTIAL` indica evidência incompleta; `FAIL`, uma violação observada; e `NOT_TESTED`, ausência de avaliação suficiente. A classificação #175 é histórica. A decisão metodológica #178 aplica a evidência automatizada existente à aceitação interna de GH04 nesta migração, mantendo explicitamente o leitor real como `NOT_TESTED`.

### 4.1 SAP Fiori Horizon — referência visual interna

| ID | Condição de aprovação proposta, definida antes da avaliação | Evidência disponível | Resultado e lacuna |
| --- | --- | --- | --- |
| SF01 — Hierarquia visual | Em cada superfície do escopo aprovado, título, secções, conteúdo e ações mantêm ordem identificável, sem sobreposição ou corte. | Contact sheets 01–08; 52/52 capturas base recapturadas sem toast transitório; 44/44 adicionais com hashes/resoluções válidos. | **PASS** — hierarquia legível nas 24 superfícies e quatro combinações; as quatro Team Members ficam fora do recorte aprovado e continuam `NOT_TESTED` na matriz original. |
| SF02 — Refinamento visual | Tipografia, espaçamentos, cores, bordas e alinhamentos usam padrões Gerit definidos, sem clipping ou desalinhamento observável. | Capturas limpas Light/Dark × Desktop/Mobile; auditoria de cores; 56 usos tipográficos arbitrários substituídos por 18 tokens semânticos com valores CSS preservados. | **PASS** — contact sheets e capturas individuais não mostram clipping ou desalinhamento persistente no escopo aprovado; escalas tipográficas têm tokens nomeados e teste de paridade CSS. |
| SF03 — Densidade informacional | Listas/formulários mostram conteúdo representativo e legível; grids estreitas mantêm scroll contido e cabeçalhos de pelo menos 96 px em mobile. | Capturas 24×4, `tests/shared/hub-grid-accessibility.test.mjs` e verificações de overflow/scroll das execuções visuais. | **PASS** — amostras legíveis, scroll de tabela contido e sem overflow de página nas combinações aprovadas. |
| SF04 — Experiência de interação | Jornadas elegíveis validam navegação, pesquisa/filtro, submissão, validação, confirmação/feedback e estados de erro aplicáveis. | Homologação funcional herdada 7/7; `npm test` 302/302 no HEAD integrado; sete smokes Playwright headed read-only 14/14. | **PASS** — evidência funcional existente cobre as sete capabilities; esta atualização é documental, sem alteração de contratos ou mutações de negócio. |
| SF05 — Consistência visual | Cada superfície operacional aprovada passa em Light/Dark × Desktop/Mobile, dimensões 1440×900 e 390×844, raiz pronta e sem overflow; Dark persistido quando aplicável. | 96/96 no recorte aprovado; relatório responsivo complementar 44/44 e execução base recapturada 52/52. | **PASS no escopo aprovado** — decisão de escopo registrada; matriz original preservada em 96/100, sem promover as quatro Team Members. |

SAP Fiori Horizon — avaliação interna #178: **5/5 PASS** no escopo formalmente aprovado em #175. Não constitui certificação oficial SAP.

### 4.2 Gerit Hub — implementação e comportamento próprios

| ID | Condição de aprovação proposta, definida antes da avaliação | Evidência disponível | Resultado e lacuna |
| --- | --- | --- | --- |
| GH01 — Reutilização | Nas superfícies suportadas, componentes compartilhados aplicáveis são importados de `shared/`; duplicação relevante deve estar inventariada e justificada. | Inventário estático existente: HubGrid, HubSelect, HubImage, HubSwitch e HubTabs nos consumidores aplicáveis; wrappers delegam aos shared components; nenhum clone equivalente identificado. | **PASS** — reutilização e adaptadores locais estão identificados; não há duplicações P1/P2 sem justificativa no escopo. |
| GH02 — Consistência funcional | Testes de contrato/jornada validam comportamento, estados, validação e mensagens previstos para todas as capabilities elegíveis. | Homologação funcional herdada 7/7; `npm test` 302/302 no HEAD integrado; contratos HubGrid, HubSelect, HubImage e CSS; smoke visual read-only 7/7 capabilities. | **PASS** — evidência funcional existente e gates passam; nenhuma alteração de contrato de negócio nesta entrega. |
| GH03 — Design tokens | Cores, superfícies, tipografia e estados usam tokens semânticos; Light/Dark mantêm pares; sem literal divergente na auditoria. | Auditoria 258 ficheiros/110 definições/zero violações externas de cor; classes arbitrárias `text-[…]`/`tracking-[…]` removidas; teste compila 18 tokens e confirma os valores CSS anteriores. | **PASS** — 56 usos migrados para tokens nomeados; a varredura exige ausência de classes tipográficas arbitrárias em todas as raízes de produção. |
| GH04 — Acessibilidade | Nomes/semântica, contraste, foco, teclado e comportamento de leitor de ecrã são considerados pelo critério interno revisto nesta migração. | Execução integrada #178: relatório `FOCUSED_PASS` do Playwright headed; 12/12 combinações/screenshots e hashes válidos; 12/12 pares ARIA snapshot/Chromium AX; 0 controlos expostos sem nome; 0 referências explícitas inválidas de cabeçalho; 730 amostras heurísticas sem violações; foco visível 12/12 e ciclo Tab desktop completo 6/6; 546 registos de controlo incluem papel e nome; labels, tabelas e regiões live registadas nos alvos aplicáveis. Não houve escrita empresarial em QA; quatro escritas de preferência foram bloqueadas antes da rede. O relatório anterior #176 de 707 amostras permanece preservado como execução de commit anterior. | **PASS — metodologia automatizada aprovada pelo mantenedor no #178 para esta certificação interna.** Narrator permanece `NOT_TESTED`; ARIA/AX e heurística não são equivalentes a leitor real nem declaram WCAG. |
| GH05 — Responsividade | Todas as combinações do escopo aprovado renderizam nos dois viewports, sem overflow; grids mantêm scroll e cabeçalhos; formulários/navegação permanecem utilizáveis. | Recorte aprovado 96/96; manifest adicional 44/44 e recaptura base 52/52; checks de overflow e scroll. | **PASS no escopo aprovado** — decisão formal registrada, sem alterar a matriz original 96/100. |

Gerit Hub — avaliação interna #178: **5/5 PASS** segundo a metodologia revista aprovada para GH04; o leitor real continua `NOT_TESTED` e não bloqueia esta migração. GH05 PASS aplica-se ao recorte 24×4 aprovado; o indicador original permanece 96/100.

### 4.4 Registo histórico #175 — ação pendente sob metodologia anterior

| Critério | Estado #175 | Única ação necessária |
| --- | --- | --- |
| GH04 — leitor de ecrã | **PARTIAL no retrato #175**; evidências automatizadas foram avaliadas sob a metodologia anterior. | A decisão #178 aceitou a metodologia automatizada existente para esta migração; não há ação manual bloqueante. O Narrator permanece `NOT_TESTED`. |

**Decisões humanas formalizadas:** #175 aprovou o recorte 96/96 e manteve Team Members fora do escopo; #178 aprovou a metodologia automatizada como suficiente para a aceitação interna GH04 nesta migração. A tentativa Narrator encerrada sem observação real não é convertida em PASS.

### 4.5 Protocolo complementar de leitor real — não bloqueante (`NOT_TESTED`)

Este protocolo é preservado como atividade complementar futura. A decisão #178 encerrou a tentativa nesta migração sem observação real; Narrator permanece `NOT_TESTED`, mas isso não bloqueia GH04 nem a certificação interna revista. ARIA snapshots, Chromium AX e heurísticas não são apresentados como equivalentes a um leitor real. Se a atividade complementar for executada noutra iniciativa autorizada, continua a aplicar-se a sequência segura abaixo.

**Pré-condições:** confirmar aplicação e locale `pt-PT`; usar uma conta de teste autorizada; abrir as rotas abaixo já autenticadas; deixar formulários sem submissão e preferências sem alteração persistida; anotar versão do Windows/browser e data. Iniciar e encerrar o Narrator com `Win+Ctrl+Enter`; o modificador padrão é `Caps Lock` ou `Insert`; alternar Scan Mode com `Narrator+Space`. No Chrome/Edge o Scan Mode é ligado por padrão. `Tab` percorre controlos, setas navegam itens conforme o controlo/modo, `Enter`/`Space` ativam; `1`/`2` navegam por headings nível 1/2; `Narrator+Esc` sai do modo de leitura atual. Consultar [comandos oficiais do Narrator](https://support.microsoft.com/en-us/accessibility/windows/narrator/appendix-b-narrator-keyboard-commands-and-touch-gestures), [Scan Mode](https://support.microsoft.com/en-us/accessibility/windows/narrator/chapter-3-using-scan-mode) e [conceitos básicos](https://support.microsoft.com/en-us/accessibility/windows/narrator/chapter-2-narrator-basics) para diferenças de versão.

| Amostra (rota) | Sequência sem mutações | Anúncio esperado em `pt-PT` | PASS / FAIL |
| --- | --- | --- | --- |
| Utilizadores (`/users/`) | Scan Mode: localizar heading principal; percorrer a lista/tabela e cabeçalhos/células; Tab por pesquisa, filtros, paginação e ações sem ativar ações de estado. | Texto visível/localizado; heading com nível; tabela/linhas/cabeçalhos identificáveis; pesquisa e paginação com nome, role e estado/valor; foco acompanha Tab. | PASS se nome, role e estado/valor forem coerentes, leitura de célula associável ao cabeçalho e foco visível; FAIL se elemento interativo não tiver nome, role/estado forem ausentes/errados ou foco se perder. |
| Criar cliente (`/clients/new/`) | Tab por títulos e campos; abrir HubSelect e percorrer opções sem confirmar/submeter; verificar controlos HubImage e abas se presentes; deixar ficheiro sem seleção e não guardar. | Label associado ao campo; HubSelect anunciado como controlo de seleção, com valor/opção e estado aberto/fechado; HubImage anunciado por nome/ação; abas com nome, role e selecionada; instruções/erros têm contexto. | PASS se campos, seleção, imagem e abas forem operáveis por teclado e anunciados com nome/role/estado/valor coerentes; FAIL para silêncio, anúncio ambíguo, ordem de foco impraticável ou ação sem feedback acessível. |
| Preferências (`/preferences/`) | Tab/teclas de controlo pelas abas, switches e selects; só ler valor/estado, não ativar nem persistir alterações; sair sem guardar. | Aba selecionada; switch com label e ligado/desligado; select com label e valor; foco visível e ordem previsível. | PASS se nome/role/estado/valor anunciado corresponde ao estado visível sem modificar preferências; FAIL se estado não for exposto, controle não operável ou foco desaparecer. |

**Registo complementar:** se a sessão real for realizada futuramente, preencher cada amostra com `PASS`, `FAIL` ou `INCONCLUSIVO`, usando transcrição sanitizada e sem dados pessoais; não tratar o resultado como prova de conformidade WCAG. A ausência dessa sessão mantém Narrator `NOT_TESTED`, sem rebaixar o PASS de GH04 aprovado pelo critério metodológico #178 desta migração.

### 4.6 Matriz de lacunas Prompt #174 — histórico superado por #175

As classificações e ações desta matriz são um retrato histórico de #174, superado pelo #175 e pela decisão #178. Os status atuais estão nas tabelas 4.1–4.2 e no dashboard #178; os `PARTIAL` aqui não representam pendências atuais.

`A` técnica resolúvel; `B` evidência existente a consolidar; `C` julgamento visual humano; `D` decisão de produto; `E` execução/ferramenta. A classificação indica a natureza da pendência, não converte `PARTIAL`/`NOT_TESTED` em `PASS`.

| Critério | Requisito original | Evidência / resultado técnico | Condição pendente e causa | Ação, autonomia e julgamento humano | Evidência necessária para PASS | Tipo |
| --- | --- | --- | --- | --- | --- | --- |
| SF01 Hierarquia | Ordem visual identificável de título, secções, conteúdo e ações; sem cortes/sobreposições; leitura confirmada nos dois temas/viewports. | 96/96 suportadas capturadas; sem falha P1/P2 conhecida; não há avaliação rubricada por elemento. | Leitura da hierarquia e quatro combinações Team Members ausentes. | Evidência existente consolidada; revisor avalia os quatro contact sheets e PNGs representativos; sem alteração estética presumida. | Decisão registrada por tema/viewport no escopo aprovado; 4 Team Members seguem NOT_TESTED até decisão de produto. | C, D |
| SF02 Refinamento | Tipografia, espaçamento, cor, borda e alinhamento segundo padrões Gerit, sem clipping; acabamento revisto em todas as combinações aprovadas. | Auditoria de cores sem violações externas; 96/96 imagens suportadas; sem teste comparativo por propriedade. | Juízo de acabamento e de classes tipográficas locais; escala literal não é, isoladamente, defeito visual comprovado. | Revisão humana das contact sheets, com PNG sob demanda; correção só se a rubrica demonstrar violação obrigatória. | Resultado rubricado por temas/viewports no escopo explicitamente aprovado. | C |
| SF03 Densidade | Dados representativos legíveis; títulos/campos legíveis; grid estreita com scroll contido e cabeçalho ≥96 px no teste mobile. | 96/96 capturas, HubGrid largura/scroll/cabeçalhos e testes de contrato aprovados. | Legibilidade global não é inferível só da métrica do grid. | Revisar listas e formulários nos contact sheets, ampliando PNGs quando necessário; nenhuma mudança técnica demonstrada necessária. | Aprovação visual legível em desktop/mobile para cada superfície suportada; documentar quatro não testadas. | C, D |
| SF04 Interação | Navegação, pesquisa/filtro, submissão, validação, confirmação/feedback e erros aplicáveis coerentes nas jornadas elegíveis. | 7/7 herdado; 300/300 testes do repo; contratos e jornadas visuais/read-only anteriores aprovados. | Aceitação da adequação e cobertura da evidência herdada; mutações QA não repetidas neste diff documental. | Consolidar evidência #166-R/#171; revisão aceita ou pede cenário nomeado. Não repetir mutações sem lacuna específica. | Aprovação explícita da cobertura funcional herdada com limitações anotadas; cenário adicional somente se requisito nomeado faltar. | B |
| SF05 Consistência | Todas as superfícies passam Light/Dark × Desktop/Mobile, sem overflow e com tema real; dimensões 1440×900/390×844. | 52/52 herdadas e 44/48 novas; 96/96 superfícies suportadas com hashes/resoluções válidos. | 4 Team Members `NOT_TESTED`; matriz original 96/100. | Sem autonomia para mudar escopo/contrato; pacote de decisão da secção 4.7. | 100/100 na matriz original ou decisão humana formal de escopo e nova rubrica aprovada, sem chamar as 4 combinações de PASS. | D |
| GH01 Reutilização | Imports `shared/` aplicáveis; duplicações relevantes inventariadas e justificadas; sem cópias equivalentes. | Busca sem clones locais de HubGrid/HubSelect/HubImage/HubSwitch/HubTabs; wrappers delegam e adaptadores passam dados. | Ratificação de responsabilidades/exceções contextuais. | Consolidado autonomamente; revisor pode ratificar exceções sem refactor preventivo. | Inventário aceito, sem duplicação relevante sem justificativa. | B |
| GH02 Consistência funcional | Jornadas/contratos cobrem estados, validação e mensagens de todas capabilities elegíveis. | 7/7 homologação herdada, 300/300 testes, contratos e evidência visual; nenhuma falha conhecida. | Aceitar cobertura herdada; E2E de mutação QA não repetido sem impacto funcional. | Revisor valida o índice; executar somente caso concreto ausente. | Evidência de cada requisito elegível associada a teste/jornada e decisão registrada. | B |
| GH03 Tokens | Cor, superfície, tipografia e estados em tokens semânticos; pares Light/Dark; sem literal divergente no escopo. | Auditoria: 258 ficheiros, 110 definições centrais, zero violações de cor externas; CSS testa Light/Dark/alpha; focus ring usa `ring-ring`; classes tipográficas arbitrárias estão listadas na auditoria #173 e não têm falha visual demonstrada. | A rubrica precisa distinguir token requerido de ajuste tipográfico opcional; não há defeito P1/P2 comprovado nem validação por elemento. | Consolidado; auditar exceção só se revisor apontar requisito/token específico. P3 permanece backlog. | Auditoria aplicável sem valor obrigatório fora de token e estados/pares consistentes; exceção justificada pela rubrica, não por preferência. | B, C |
| GH04 Acessibilidade | Nome/semântica, contraste, foco, teclado e leitor de ecrã para controlos aplicáveis. | 12/12 imagens; zero expostos sem nome; 590 amostras sem falha heurística interna; foco 3/3; HubImage/HubSelect teclado/contrato. Narrator instalado, nunca operado. | Experiência real do leitor de ecrã não foi observada; árvore acessível/heurística não a substituem. | Agente não controla UI externa; utilizador pode executar a sessão manual acima numa única vez, sem Computer Control pelo agente. | Registo manual PASS nas amostras, com anúncios de nome/role/estado/valor; sem declarar WCAG. | E |
| GH05 Responsividade | Viewports desktop/mobile em todos os temas e superfícies aprovadas; sem overflow; grid e navegação utilizáveis. | 96/96 suportadas PASS; 4 Team Members NOT_TESTED; manifests/hash confirmados. | Escopo oficial e quatro combinações dependem de decisão funcional; métrica complementar não altera a matriz original. | Consolidado; humano decide escopo formal em 4.7. | Evidência responsiva completa do escopo oficialmente aprovado e denominador publicado; não marcar quatro como PASS por inferência. | D |

### 4.7 Decisão formal Team Members — registada

Em 2026-12-02, o mantenedor aprovou o recorte recomendado: **24 superfícies × quatro combinações = 96 PASS / 96** de cobertura complementar. As quatro entradas **Light/Desktop, Light/Mobile, Dark/Desktop e Dark/Mobile** de Team Members permanecem `NOT_TESTED` na matriz original **96 PASS / 100**. Esta aprovação não reescreve a matriz nem constitui PASS das quatro.

A superfície legada permanece acessível até decisão funcional separada. Nenhuma rota, função, permissão, contrato ou dado foi alterado nesta entrega.

### 4.3 IBM Carbon — engenharia complementar

Indicador herdado **1/1 (100%)**, conforme baseline anterior de engenharia. Esta certificação não reexecutou uma avaliação formal de adoção Carbon; não há dependência Carbon React nem SAPUI5 adicionada. Sem nova rubrica ou prova suficiente neste ciclo para afirmar certificação Carbon.

## 5. Segurança, testes e quality gates

A remediação do PR #460 está no HEAD de `develop`. O relatório [Remediação de dependências](security-dependency-remediation-2026-12-02.md) documenta as versões corrigidas e auditorias anteriores à integração: zero vulnerabilidades completas e runtime. O relatório #166-R contém a auditoria anterior à remediação (dois achados); essa tabela é histórica e foi substituída pelo relatório #167.

O Prompt #170 corrigiu navegação e reuso de rota no runner visual e corrigiu contraste dos controlos textuais de paginação do HubGrid. Não houve alteração de dependências ou contratos de API. A tabela distingue resultados históricos dos gates executados especificamente no ciclo #174; manifests anteriores preservam proveniência, capturas e integridade.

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
| Gates #173 | `npm test` exit 0 (300/300); `npm run lint` exit 0 (0 erros, 6 avisos existentes); `npx tsc --project tsconfig.typecheck.json --noEmit` exit 0; `npm run build` exit 0 (36 páginas); `npm audit` e `npm audit --omit=dev` exit 0 (0 vulnerabilidades); `git diff --check` exit 0. `npm ci` não repetido: dependências/lockfile não mudaram desde o exit 0 do #172. |
| Gates #174 — documentação | `npm test` exit 0 (300/300); `npm run lint` exit 0 (0 erros, 6 avisos preexistentes); `npx tsc --project tsconfig.typecheck.json --noEmit` exit 0; `npm run build` exit 0 (36 rotas); `npm audit` e `npm audit --omit=dev` exit 0 (0 vulnerabilidades); `git diff --check` exit 0. `npm ci` não repetido: lockfile/dependências inalterados. Playwright não repetido por diff exclusivamente documental e sem impacto de runtime; nenhum E2E ou mutação QA novo. Avisos observados: `Unknown project config "shamefully-hoist"`, warnings `MODULE_TYPELESS_PACKAGE_JSON`, aviso de React 18 deprecado no Next.js 16; lint mantém os mesmos seis avisos preexistentes. |
| Gates #175 — tokens e integridade de evidência | `npm test` 301/301 PASS; lint exit 0 (seis avisos preexistentes); typecheck exit 0; build exit 0 (36 rotas). Sete capabilities Playwright headed read-only: 14/14 testes PASS e 52/52 combinações, toast transitório bloqueado; gravações de preferência não chegaram à API QA. Auditoria de dependências não repetida porque nenhum ficheiro de dependência mudou. |
| CI do PR #466 — commit inicial `efbd8f3` | Build PASS (33 s); Lint PASS (40 s); Typecheck PASS (31 s). PR aberto para `develop`, mergeable; checks desta execução concluídos. Qualquer novo commit no PR requer nova confirmação dos checks do head atual. |
| Atualização documental #178 — 2026-12-03 | `npm test` exit 0: 302/302, zero falhas (35,4 s); executado para reconciliar 301/302. `git diff --check` exit 0. Relatório GH04 mais recente e 12 hashes validados por leitura; E2E não repetido. CI do PR #468 — head `80a8198ac7fa40debffffb033bce40654abc8c25` — Build, Lint e Typecheck `SUCCESS`; merge `77019c3e0c7513fefe93b8830cdf04d2eff60d93`. `npm ci`, lint, typecheck e build locais não repetidos: alteração apenas documental; CI será executado novamente no novo PR. |
| Auditoria de cores #173 | `node scripts/design-system/audit-colors.mjs` exit 0 — 258 ficheiros examinados, 110 definições centrais de cores, 0 violações fora das fontes centrais; 24 ocorrências em arte de marca. |
| E2E #173 | Não executado: diff somente documental, sem impacto de runtime; pacote #171 preservado e reutilizado. Nenhuma mutação QA foi feita. |
| E2E #171 | Runner canônico headed: Users visual 2/2; superfícies afetadas 12/12 (0/12 combinações falhas, 9/9 candidatos corretamente classificados como `aria-hidden`, 0 controles expostos sem nome); HubImage funcional headed 1/1, incluindo role/nome do botão, clique e teclado. Uma tentativa inicial do teste HubImage falhou por expectativa fixa de cor antiga; o teste passou a comparar o token `--primary` e a reexecução passou. |

O npm também emitiu o aviso local `Unknown project config "shamefully-hoist"`. O diagnóstico anterior encontrou 9 candidatos em 3 superfícies porque contava inputs técnicos ocultos da árvore acessível: um seletor de arquivo acionado pelo dropzone HubImage e três proxies de validação do HubSelect em cada superfície. Após marcar também o seletor de arquivo como `aria-hidden` e corrigir a heurística, 0 controles expostos sem nome foram encontrados nas superfícies reavaliadas. Não foi executado leitor de ecrã. O contraste é uma heurística interna e não uma auditoria WCAG.

Manifest final: `.e2e-debug/design-system-complete-visual-certification-2026-12-02/906ef0454667-mx5yajl7-14zo/capture-manifest.json`. O diretório `.e2e-debug` é local/ignorado pelo Git. `sourceCommit` fixa o HEAD base da execução; `sourceFingerprint` `592a5e48a8dc6e8b7757db92e5695b6069eb462f2e19c8a70a52c25644716463` identifica as fontes modificadas da execução. As capturas não são incluídas no commit.

## 6. Dashboard independente

Meta ativa: **100%**. Não há indicador ativo “falta para 95%”. Percentuais são independentes, não se calcula média. `Falta` é denominador menos numerador; `N/A` indica ausência de comparação válida. A aprovação de escopo é registada separadamente da evidência de critérios.

| Indicador | Anterior | Atual | Δ pp | Numerador / denominador | Falta p/100% | Evidência / natureza |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Implementação técnica | 100% | 100% | 0 | 1/1 herdado | 0 | #166-R/#175; correção técnica e gates locais executados |
| IBM Carbon — engenharia | 100% | 100% | 0 | 1/1 herdado | 0 | Referência interna; não é certificação oficial |
| Homologação funcional | 100% | 100% | 0 | 7/7 herdado | 0 | Homologação canónica existente; `npm test` 302/302 no HEAD integrado (reconfirmado em #178) |
| Segurança | 100% | 100% | 0 | 2/2 auditorias | 0 | #167 após #460; não houve mudança de dependências |
| Auditoria de tokens — cor/tipografia | 100% | 100% | 0 | 1/1 auditoria + 18/18 tokens | 0 | Cor: 258 ficheiros/110 definições/zero violações externas; tipografia: 56 usos migrados e teste de paridade |
| Matriz operacional original | 96% | 96% | 0 | 96/100 | 4 | 52/52 recapturadas + 44/48 adicionais; quatro Team Members continuam NOT_TESTED |
| Cobertura complementar aprovada | N/A | 100% | N/A | 96/96; decisão 1/1 | 0 | 24 superfícies × quatro combinações; matriz 96/100 mantida sem alteração |
| SAP Fiori — avaliação SF01–SF05 | 0% | 100% | +100 | 5/5 PASS | 0 | Capturas limpas, manifests, evidência funcional e avaliação visual #175 |
| Gerit Hub — avaliação GH01–GH05 | 80% | 100% | +20 | 5/5 PASS | 0 | GH04 PASS sob a metodologia automatizada #178; leitor real permanece `NOT_TESTED`, complementar e não bloqueante |
| Certificação interna Gerit | 90% | 100% | +10 | 10/10 PASS segundo metodologia #178 | 0 | Critérios e denominador 10 preservados; aceitação GH04 automatizada aprovada para esta migração |
| Leitor de ecrã real — atividade complementar | N/A | NOT_TESTED | N/A | 0/1 sessão | N/A | Não integra o denominador de 10 critérios após decisão #178; não é equivalente à árvore ARIA/AX nem declara WCAG |
| Integração técnica GH04 em `develop` | N/A | 100% | N/A | 1/1 PR #468 integrado | 0 | Merge humano `77019c3e0c7513fefe93b8830cdf04d2eff60d93`; Build, Lint e Typecheck do próprio PR passaram |
| Publicação da versão em `main` | N/A | Não iniciada | N/A | 0/1 | N/A | Próxima etapa somente após merge humano desta certificação; sem deploy manual |
| Sincronização `main`/`develop` | 0% | 0% | 0 | 0/1 sincronização pós-release | 1 | Executar pelo fluxo aprovado após release, sem merge automático |

Matriz histórica **2/88 (2,27%)** permanece registro não reaberto e não integra meta ativa desta rubrica. O status Gerit Hub 4/5 de #175 é fotografia histórica sob a metodologia anterior; o status atual #178 é 5/5 PASS. O indicador real Narrator mantém estado independente `NOT_TESTED`.

## 7. Lacunas, riscos residuais e backlog

- **P1/P2:** foi corrigida uma lacuna GH03 (56 usos de escala tipográfica sem token) e uma falha de integridade do smoke que arquivava notificações provocadas por escritas de preferência bloqueadas.
- **Cobertura:** matriz original 96/100; superfícies suportadas 96/96. As quatro restantes são Team Members Light/Dark × Desktop/Mobile. A dependência funcional é mantida fora do fechamento visual e não altera rotas, permissões nem contratos.
- **Acessibilidade:** GH04 é PASS para esta certificação interna pela metodologia automatizada formalmente aprovada em #178. Narrator continua `NOT_TESTED`; a evidência automatizada não é equivalente a leitor real e não declara WCAG.
- **Reutilização/tokens:** GH01 e GH03 passaram por inventário, busca de clones e teste executável de tokens tipográficos/CSS.
- **Proveniência:** cada relatório #175 regista SHA-base e identificador da execução; os PNGs têm SHA-256. A impressão digital do build foi validada no preflight Playwright.
- **Histórico:** matriz 22×4 não reconstruída. Não preencher as 86 combinações faltantes por inferência.
- **P3 sem bloqueio:** espaçamento entre caracteres dos subtítulos; aparência da scrollbar HubTabs mobile; truncamento do nome da organização no cabeçalho mobile. As escalas tipográficas arbitrárias observadas foram convertidas em tokens preservando os valores atuais.

## 8. Condições para certificação final

**Classificação atual:** `GERIT_DESIGN_SYSTEM_100_PERCENT_CERTIFIED_READY_FOR_HUMAN_MERGE`; certificação interna **10/10 — 100% segundo a metodologia revista #178**, com **SF 5/5 PASS**, **GH 5/5 PASS** e GH04 `PASS` pela evidência automatizada aceita para esta migração. Narrator permanece `NOT_TESTED`, atividade complementar não bloqueante; não há equivalência com leitor real nem conformidade WCAG. A matriz complementar permanece 96/96 e a matriz original 96/100. PR #468 já está integrado em `develop`; esta atualização documental será proposta para `develop` e aguarda revisão/merge humano. Não abrir PR de release para `main` nesta etapa.

## 9. Documentos e evidências relacionados

- `docs/design-system-visual-homologation-2026-12-02.md` — execução visual #165/#166-R, 52/52, 118 capturas e histórico.
- `docs/security-dependency-remediation-2026-12-02.md` — correção #167 e gates de dependência.
- `.e2e-debug/visual-fidelity-2026-12-02/after/capture-manifest.json` — metadados das 118 capturas elegíveis.
- `.e2e-debug/design-system-visual-refresh-2026-12-02/` — sete relatórios #175 e 116 PNGs read-only com SHA-256; artefactos locais ignorados pelo Git.
- `.e2e-debug/visual-fidelity-2026-12-02/before/` e `after/` — evidências originais e corrigidas; artefatos locais ignorados pelo Git.
- `.e2e-debug/visual-homologation-2026-12-02-final/` — baseline #165 preservado.
- Pacote da matriz operacional: `.e2e-debug/design-system-complete-visual-certification-2026-12-02/906ef0454667-mx5yajl7-14zo/` — manifest 48/48, 44 capturas PASS, 4 Team Members NOT_TESTED; `sourceCommit=906ef0454667de67e81c42c1f047ffbfb97835fd`, `sourceFingerprint=592a5e48a8dc6e8b7757db92e5695b6069eb462f2e19c8a70a52c25644716463`; 44/44 hashes e resoluções conferem.
- Pacote de acessibilidade #171: `.e2e-debug/design-system-complete-visual-certification-2026-12-02/e16d212c6b2f-mx5zsfqq-1mm0/` — 12/12 capturas em Users/Clients, sem controlos expostos sem nome nem violações de contraste na heurística; fingerprint `9409ce35ff91dfed7f3d8e7be58ed940e3a571752685cd2ddf8150cda7c3c85f`.
- Evidência GH04 mais recente #178: `.e2e-debug/design-system-complete-visual-certification-2026-12-02/77019c3e0c75-mx6jivqw-gjc/read-only-visual-report.json` — `FOCUSED_PASS`, sourceCommit `77019c3e0c7513fefe93b8830cdf04d2eff60d93`, fingerprint `0ae8f4de2c65901c9c78e6b0c219249ac7cef22a2c8370cb3e3bb9fe47a8d2ec`; 12/12 screenshots e hashes conferidos, 12 ARIA snapshots e 12 Chromium AX trees, 730 amostras heurísticas sem violações, zero escrita empresarial em QA. O relatório anterior #176 com 707 amostras permanece na execução distinta `e20132620c3a-mx6bgsb9-19ho`, sourceCommit `e20132620c3ab770a7eb0da09eb25e92feb84e04`; as 12 screenshots e hashes também foram conferidos.
- Os arquivos `.e2e-debug` são locais/ignorados pelo Git e não foram copiados para o PR; as capturas contêm dados de teste. A revisão das imagens deve ocorrer no host autorizado, preservando a minimização de dados.
- `tests/e2e/design-system-read-only-visual-journey.spec.ts` — runner visual das sete capabilities.
- `tests/shared/hub-grid-accessibility.test.mjs` — verificações focadas do HubGrid.

### Índice das contact sheets existentes

| Coorte | Tema / viewport | Contact sheet | Dimensão | SHA-256 |
| --- | --- | --- | --- | --- |
| Matriz herdada, 13 superfícies | Light Desktop | `.e2e-debug/visual-fidelity-2026-12-02/after/contact-light-desktop.png` | 1280×880 | `072A5A1A02427EA41E283CF0B8EEAA8613EF7E21FA7C99848646EB434B3E8C86` |
| Matriz herdada, 13 superfícies | Light Mobile | `.e2e-debug/visual-fidelity-2026-12-02/after/contact-light-mobile.png` | 1280×880 | `4486C13C0BF19F9CD2F8DB30624D40D1F49A5085BA9D63C1150030AFB4E87D69` |
| Matriz herdada, 13 superfícies | Dark Desktop | `.e2e-debug/visual-fidelity-2026-12-02/after/contact-dark-desktop.png` | 1280×880 | `87BFF9C7A96F21EBF1437BCD6243BF80EDE795D0E534FBE939F0541835E76DE6` |
| Matriz herdada, 13 superfícies | Dark Mobile | `.e2e-debug/visual-fidelity-2026-12-02/after/contact-dark-mobile.png` | 1280×880 | `A38466968FDF3A854F468C34CB8283A240F90759DF0FEA6118452981E019892B` |
| Matriz adicional, 11 superfícies suportadas | Light Desktop | `.e2e-debug/design-system-complete-visual-certification-2026-12-02/906ef0454667-mx5yajl7-14zo/contact-light-desktop.png` | 1425×1993 | `4616c89cf0f186758486e39e2e5388dc6316e3c16b1edee07b26493016679d6b` |
| Matriz adicional, 11 superfícies suportadas | Light Mobile | `.e2e-debug/design-system-complete-visual-certification-2026-12-02/906ef0454667-mx5yajl7-14zo/contact-light-mobile.png` | 1425×1993 | `7caf3e9a23188240dcec236ae533c020ee182f538b973de7c346d775b8ee441f` |
| Matriz adicional, 11 superfícies suportadas | Dark Desktop | `.e2e-debug/design-system-complete-visual-certification-2026-12-02/906ef0454667-mx5yajl7-14zo/contact-dark-desktop.png` | 1425×1993 | `fc3f52fb97c0adc0cb152ff81122138d1e1141db0bc9d1025ef1a60f3b51d55f` |
| Matriz adicional, 11 superfícies suportadas | Dark Mobile | `.e2e-debug/design-system-complete-visual-certification-2026-12-02/906ef0454667-mx5yajl7-14zo/contact-dark-mobile.png` | 1425×1993 | `bd31155bc337b98af652b0f1c2595bd0986a836bb125dc058ad079559a259e96` |

Cada contact sheet deve ser revisada junto das imagens PNG individuais e do manifest correspondente. Os contact sheets complementam, mas não substituem, os ficheiros originais e a decisão visual humana.

## 10. Próxima etapa de release (não executada neste PR)

- `main`/`origin/main`: `99955001f0028f94513b212189c365c8f97cb4b9`.
- Baseline de `develop`/`origin/develop`: `77019c3e0c7513fefe93b8830cdf04d2eff60d93` (PR #468 integrado), verificado via GitHub em 2026-12-03.
- PR #468 está integrado por merge humano. Esta atualização #178 é exclusivamente documental e será proposta em PR separado para `develop`; não é PR de release.
- `.github/workflows/deploy.yml` publica imagem em push para `main`; `workflow_dispatch` exige ambiente selecionado. Build publica imagem por digest SHA-256 e deploy usa o ambiente correspondente. O workflow verifica container `running`/rede e espera cinco segundos; não executa jornada HTTP/Playwright pós-deploy.
- Após o merge humano desta certificação em `develop`, preparar a publicação final em `main` pelo workflow oficial, validar pós-deploy apenas em read-only e sincronizar `main` → `develop` pelo fluxo autorizado. Não executar merge, deploy manual ou sincronização neste PR.
- Não houve deploy, acesso a infraestrutura ou mutação de produção.
