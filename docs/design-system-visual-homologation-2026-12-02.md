# Gerit Design System — homologação visual (2026-12-02)

## Atualização posterior #167 — auditoria de dependências

Os resultados de `npm audit` registrados na atualização #166-R são o snapshot anterior à remediação. A branch candidata `fix/security-dependency-remediation` agora valida auditoria completa e runtime com zero vulnerabilidades; a integração ainda aguarda PR e merge humano. A evidência, a análise de compatibilidade e o dashboard subsequente estão em [Remediação de dependências — Prompt #167](security-dependency-remediation-2026-12-02.md).

## Atualização #166-R — evidências fiéis e resultado atual (02/12/2026)

**Estado da homologação visual atual: 52/52 PASS (100%)**, com screenshots corrigidas, metadados por imagem e validação adicional de persistência Dark em UserPreferences. Esta atualização substitui o resultado 50/52 abaixo; o conteúdo posterior, até à secção de gates, descreve o baseline histórico #165.

**Classificação global da certificação: GERIT_DESIGN_SYSTEM_VISUAL_CERTIFICATION_PARTIAL.** A fidelidade técnica e as 52 combinações passaram; a certificação formal permanece parcial porque não recuperamos os critérios formais originais SAP Fiori/Gerit Hub nem a definição da matriz histórica de 22 superfícies. A correção técnica seguirá para PR e merge humano.

### Causa raiz e correção

A spec anterior escondia o container completo do perfil, inputs, textareas e todos os elementos `[role=combobox]`; uma regra CSS também tornava transparente o texto de todas as células das tabelas. Isso removia avatar, HubSelect, valores de pesquisa e conteúdo das grids. O seletor de idioma era um HubSelect e estava incluído na regra ampla. A função `applyCaptureTheme` alternava diretamente `html.classList`, alterando a aparência sem atualizar o cartão de preferência.

A causa foi exclusivamente o código de captura; nenhum componente React de produção foi alterado.

A spec atual usa os controles reais do tema e o radio de UserPreferences; espera a raiz correta da superfície, as linhas de dados, `document.fonts.ready` e a decodificação de imagens; deixa o perfil, seletor de idioma, tema e comboboxes visíveis; substitui o avatar por DV e valores pessoais em campos/grids por dados determinísticos sintéticos. Células de estado e ações são preservadas. Inputs file são excluídos da substituição de valor, permanecendo apresentados pela UI. O menu do perfil é fechado antes de capturar.

A primeira reexecução de Actions revelou que browsers impedem atribuir valor a inputs file. Esse caso foi corrigido e coberto por teste; a tentativa e o seu contexto foram preservados em `.e2e-debug/visual-fidelity-2026-12-02/after/failed-actions-sanitizer/`.

As allowlists read-only e mutativa do preflight receberam apenas os caminhos desta tarefa (duas specs e dois documentos). Testes demonstram que um ficheiro não relacionado continua a bloquear a mutação.

### UserPreferences Dark e cleanup

A jornada canónica realizou seleção pela UI, recebeu HTTP 200 da API, recarregou a página, confirmou `appearance=dark` e cartão Dark selecionado, e capturou:

- Dark Desktop — 1440×900, SHA-256 `9b937e476feb3795dc36ee33a6e8e1793c1612cfc5f33d508c474f48e8a70d32`.
- Dark Mobile — 390×844, SHA-256 `16c5482e48b026b2c7b3f587395449b8b891459ae94bd3c413b6ff78f5f8f524`.

O passo `Restore complete API snapshot and storage` passou. A verificação reportou `cleanup=PASS`, `apiRestored=true` e `storageRestored=true`. No smoke read-only, 13 tentativas de persistência de tema foram abortadas antes da rede QA; `reachedQa=false` em todos os sete relatórios. As mutações funcionais ocorreram somente no journey UserPreferences explicitamente aprovado e foram restauradas.

### Matriz atual

A matriz fixa mantém 52 combinações: 12 superfícies de lista/criação mais UserPreferences, nos temas e viewports definidos. O relatório agregado valida 52 combinações, 116 screenshots do smoke read-only e duas capturas Dark persistidas; **118 imagens no total**, cada uma com SHA-256 conferido contra o PNG arquivado e resolução conferida.

| Superfície | Light desktop | Light mobile | Dark desktop | Dark mobile |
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

* Evidência composta: matriz read-only verifica a superfície renderizada, responsividade e ausência de overflow; captura canónica adicional confirma API persistida e cartão Dark selecionado após reload.

### Evidências atuais

As evidências anteriores foram preservadas sob `.e2e-debug/visual-fidelity-2026-12-02/before/`. Novas evidências, traces e relatórios estão sob `.e2e-debug/visual-fidelity-2026-12-02/after/`. O manifest `capture-manifest.json` contém caminhos relativos estáveis, capability, superfície, tema, viewport, resolução, SHA-256, prontidão, sanitização, elementos protegidos, critérios e resultado. Contact sheets são apenas índice; as 118 imagens originais continuam disponíveis.

Comparação Actions Dark Mobile antes/depois: `.e2e-debug/visual-fidelity-2026-12-02/after/comparison-actions-dark-mobile.png`. Contact sheets: `contact-light-desktop.png`, `contact-light-mobile.png`, `contact-dark-desktop.png` e `contact-dark-mobile.png`.

![Comparação de captura Actions Dark Mobile antes e depois](../.e2e-debug/visual-fidelity-2026-12-02/after/comparison-actions-dark-mobile.png)

### Critérios e reconciliação histórica

Os prompts #160–165 confirmam os objetivos estratégicos: SAP Fiori Horizon para experiência enterprise, hierarquia, elegância, densidade e consistência; IBM Carbon para engenharia, tokens, semântica e acessibilidade; Gerit Hub para reutilização, consistência própria e responsividade. Não foi encontrada a redação original dos cinco critérios formais SAP Fiori, dos cinco Gerit Hub nem a definição das 22 superfícies que compõem a matriz antiga de 88 combinações.

Por isso, Fiori permanece 0/5 formalmente homologado e a matriz histórica permanece 2/88. Nenhuma combinação foi adicionada à matriz histórica sem equivalência documentada. A responsividade renderizada que faltava no objetivo Gerit Hub foi confirmada nesta execução; o placar herdado passa de 4/5 para 5/5 no objetivo reportado, mas a redação original dos cinco critérios continua por recuperar.

Proposta para validação humana posterior, sem atribuição retroativa: critérios SAP Fiori — interação enterprise coerente, hierarquia, refinamento visual, densidade legível e consistência entre superfícies; critérios Gerit Hub — reutilização, consistência de comportamento, aplicação de tokens/temas, semântica acessível e responsividade renderizada. IBM Carbon permanece no baseline técnico 100%, sem reavaliação formal nesta mudança.

### Dashboard

Percentual-alvo de 95% usa arredondamento para cima do numerador necessário.

| Indicador | Anterior | Atual | Δ pp | Numerador atual | Falta para 95% | Falta para 100% | Evidência |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Implementação técnica | 100% | 100% | 0 | 1/1 | 0 | 0 | Correções e testes no branch |
| Publicação técnica anterior | 100% | 100% baseline | 0 | 1/1 baseline | 0 | 0 | Não é publicação desta mudança |
| IBM Carbon — engenharia | 100% | 100% baseline | 0 | 1/1 baseline | 0 | 0 | Não recalculado nesta homologação |
| Homologação funcional | 7/7 — 100% | 7/7 — 100% baseline | 0 | 7/7 | 0 | 0 | CRUD completo não foi repetido |
| Gerit Hub — objetivo herdado | 4/5 — 80% | 5/5 — 100%* | +20 | 5/5* | 0 | 0 | Responsividade renderizada validada |
| SAP Fiori Horizon — formal | 0/5 — 0% | 0/5 — 0% | 0 | 0/5 | 5 | 5 | Rubrica original indisponível |
| Execução visual | 52/52 — 100% | 52/52 — 100% | 0 | 52/52 | 0 | 0 | Sete relatórios e manifest agregado |
| Homologação visual reportada | 50/52 — 96,15% | 52/52 — 100% | +3,85 | 52/52 | 0 | 0 | 118 PNGs verificados |
| Matriz visual histórica | 2/88 — 2,27% | 2/88 — 2,27% | 0 | 2/88 | 82 | 86 | Definição das 22 superfícies ausente |
| Integração desta correção em develop | 0/1 — 0% | 0/1 — 0% | 0 | 0/1 | 1 | 1 | PR ainda pendente |
| Publicação desta correção em main | 0/1 — 0% | 0/1 — 0% | 0 | 0/1 | 1 | 1 | Nenhum merge ou deploy |

* Indicador herdado do objetivo de responsividade; não equivale a recuperação da redação formal dos critérios.

### Auditoria e gates

`npm audit` foi executado novamente e terminou com exit code 1: duas ocorrências no lockfile, independentes do diff visual: `cross-spawn@7.0.6` transitiva de desenvolvimento, Critical, corrigida em 7.1.0; `i18next@23.16.8` direta runtime, Moderate, corrigida a partir de 26.3.4. O uso de `addResourceBundle` não foi encontrado no código. Nenhuma dependência foi alterada. O gate de segurança global permanece reprovado até essas ocorrências serem tratadas em trabalho próprio.

| Comando | Código | Resultado |
| --- | ---: | --- |
| `npm ci` | 0 | PASS; 561 pacotes instalados, 562 auditados; encontrou as duas vulnerabilidades abaixo |
| `npm test` | 0 | PASS; 295 testes, 0 falhas |
| `npm run lint` | 0 | PASS; 0 erros, 6 avisos em ficheiros preexistentes fora do diff |
| `npx tsc --project tsconfig.typecheck.json --noEmit` | 0 | PASS |
| `npm run build` | 0 | PASS |
| `npm audit` | 1 | FAIL; 1 Critical e 1 Moderate preexistentes, sem correção nesta alteração |
| `git diff --check` | 0 | PASS |
| Sete smokes `npm run test:e2e:capability -- --scope <capability> --read-only-visual <capability>` | 0 cada | PASS; 14 testes, 52 combinações, 13 tentativas de preferência bloqueadas antes da rede QA |
| Journey `npm run test:e2e:capability -- --scope user-preferences --mutating-approved --user-preferences-qa-approved user-preferences` | 0 | PASS; tema persistido após reload; snapshot API e storage restaurados e verificados |

A revisão de segurança não declara PASS global: o gate npm audit continua falhando pelas ocorrências acima. Não houve alteração de dependências, API ou componentes de produção. Nenhuma escrita read-only chegou ao QA; o journey mutativo autorizado terminou com cleanup verificado.

### Entrega e integração

- Commit funcional: `75bbf1f19b49a8ad23a353f92d35a4966fcefb4f` (`fix(design-system): restore visual evidence fidelity`).
- PR #459 para `develop`: [fix(design-system): restore visual evidence fidelity](https://github.com/vianahub-pt/VianaHub.Global.Gerit.Web/pull/459).
- Checks CI verificados no GitHub para o commit funcional: Build PASS, Lint PASS e Typecheck PASS; estado do PR `OPEN`, `MERGEABLE`, merge state `CLEAN`.
- `npm audit` local continua FAIL (exit 1) pelos dois achados preexistentes registados acima; aprovação dos checks CI não altera essa classificação de segurança.
- Não houve merge nem deploy.

## Baseline histórico #165 (substituído pela atualização #166-R)


### Resultado do baseline #165

**Homologação formal: PARTIAL.** Foram executadas e arquivadas as 52 combinações da matriz em runner oficial Playwright headed, com autenticação QA e leitura real dos dados de cada capability. A página não teve overflow horizontal em nenhuma combinação. A avaliação visual das capturas registrou **50 PASS e 2 PARTIAL**, sem FAIL, NOT_TESTED ou BLOCKED.

Os dois PARTIAL são as combinações de Preferências em tema escuro. O tema de renderização foi aplicado somente ao documento local da captura para não acionar autosave no QA; por isso, o cartão de opção continua indicando “Claro” enquanto a superfície está renderizada em escuro. A captura confirma o aspecto escuro, mas não confirma um estado de preferência escura coerente.

Os cinco critérios formais SAP Fiori e os cinco critérios formais Gerit Hub mencionados nos prompts de homologação anteriores não foram encontrados com definições textuais no intake disponível nem na documentação versionada. Este relatório não os inventa. O placar Fiori permanece **0/5** até os critérios serem recuperados e aplicados. O placar Gerit Hub parte do **4/5** registrado anteriormente; o item pendente de responsividade renderizada foi demonstrado nesta execução, elevando o placar herdado a **5/5**. A matriz não representa certificação Fiori.

O resultado anterior de **7/7 funcional** é um baseline de CRUD prévio. Esta execução foi read-only e não revalida operações de escrita. As referências anteriores de implementação, publicação técnica e IBM Carbon permanecem baselines e não foram recalculadas por esta matriz.

### Matriz de 52 combinações no baseline #165

`PASS` significa que a superfície foi capturada, a aparência do tema foi confirmada, a página não excedeu a viewport e, para listas mobile, os cabeçalhos permaneceram legíveis dentro de uma região com rolagem horizontal. Em formulários, os campos vazios foram exibidos para avaliação. `PARTIAL` identifica uma captura cujo tema e estado selecionado não coincidem.

| Superfície | Light desktop | Light mobile | Dark desktop | Dark mobile |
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
| User Preferences | PASS | PASS | PARTIAL | PARTIAL |

#### Contagem histórica e origem dos dados

| Capability | Combinações | Overflow horizontal de página | Leituras HTTP 200 | Escritas tentadas no QA |
| --- | ---: | ---: | ---: | ---: |
| Actions | 8 | 0 | 7 | 0 |
| Roles | 8 | 0 | 7 | 0 |
| Resources | 8 | 0 | 7 | 0 |
| Equipment Types | 8 | 0 | 7 | 0 |
| Teams | 8 | 0 | 7 | 0 |
| User Preferences | 4 | 0 | 2 | 0 |
| Users | 8 | 0 | 7 | 0 |
| **Total** | **52** | **0** | **44** | **0** |

Cada execução também rodou um teste sintético que confirmou que POST de negócio e PUT de preferências são abortados antes da rede. A jornada principal fez login e leituras same-origin; não executou CRUD nem alterou preferências do QA. Textos das linhas, campos de pesquisa/filtro e identidade do perfil foram ocultados nas capturas para reduzir exposição de dados.

### Correção HubGrid do PR #458 (baseline histórico)

A revisão mobile revelou que o `table-fixed w-full` do HubGrid comprimia colunas até sobrepor cabeçalhos em tabelas estreitas. O componente agora define largura mínima proporcional à quantidade de colunas — 9rem por coluna — e preserva o contêiner `overflow-x-auto`. Os smoke assertions confirmam mínimo de 96 px por cabeçalho em mobile; os testes de componente garantem a largura mínima e a região rolável.

### Evidências do baseline #165

Os relatórios JSON e as 116 imagens capturadas foram preservados localmente em `.e2e-debug/visual-homologation-2026-12-02-final/` (artefato ignorado pelo Git, fora do commit). Há contact sheets para os quatro temas/viewports: `contact-light-desktop.png`, `contact-light-mobile.png`, `contact-dark-desktop.png` e `contact-dark-mobile.png`. A pasta anterior de evidências não foi sobrescrita.

### Auditoria de dependências no baseline #165

`npm ci` instalou 561 pacotes e auditou 562. `npm audit` terminou com exit code 1: **2 vulnerabilidades preexistentes** (1 critical, 1 moderate). Nenhuma dependência foi atualizada nesta correção.

| Pacote instalado | Alcance | Severidade / advisory | Versão corrigida | Contexto observado |
| --- | --- | --- | --- | --- |
| `cross-spawn@7.0.6` | Transitive, dev, via ESLint 9.39.4 | Critical — [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) | `7.1.0` | A advisory descreve command injection no Windows quando argumentos não confiáveis chegam a batch files executados via `cmd.exe`. A cadeia encontrada é de tooling de desenvolvimento; não foi feita correção de dependência nesta entrega. |
| `i18next@23.16.8` | Direta, runtime | Moderate — [GHSA-6jcc-5g8w-32mx](https://github.com/advisories/GHSA-6jcc-5g8w-32mx) | `26.3.4` | A advisory requer dados controlados por atacante passados a `addResourceBundle` com deep merge e overwrite. Nenhuma chamada a `addResourceBundle` foi encontrada no código do projeto. Continua sendo dependência runtime vulnerável e exige tratamento próprio. |

As duas ocorrências são independentes da alteração visual. O achado critical fica documentado para triagem prioritária; a alteração aqui não tenta atualizar versões nem alterar o lockfile.

### Quality gates do baseline #165

| Comando | Código | Resultado |
| --- | ---: | --- |
| `npm ci` | 0 | PASS; 561 adicionados, 562 auditados; reportou 2 vulnerabilidades |
| `npm test` | 0 | PASS; 294 testes, 0 falhas |
| `npm run lint` | 0 | PASS; 0 erros, 6 warnings preexistentes fora dos arquivos deste diff |
| `npx tsc --project tsconfig.typecheck.json --noEmit` | 0 | PASS |
| `npm run build` | 0 | PASS |
| `node --test tests/shared/hub-grid-accessibility.test.mjs tests/e2e/preflight.test.mjs` | 0 | PASS; 33 testes, 0 falhas |
| `git diff --check` | 0 | PASS |
| Sete `npm run test:e2e:capability -- --scope <capability> --read-only-visual <capability>` | 0 em cada | PASS; duas specs por capability; 52 combinações capturadas |

**Revisão de código:** PASS para o diff funcional — largura mínima permanece dentro do HubGrid e da região rolável; a autorização E2E read-only só aceita a allowlist explícita de cinco arquivos e continua bloqueando alterações fora do escopo.

**Revisão de segurança:** PASS para a mudança — sem novas dependências, sem alteração de API, sem dados pessoais desnecessários nos relatórios e sem escrita em QA. As duas vulnerabilidades existentes de dependência permanecem abertas e estão discriminadas acima; não são tratadas como corrigidas por esta revisão.
