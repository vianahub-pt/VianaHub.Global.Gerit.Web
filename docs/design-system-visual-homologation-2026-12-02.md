# Gerit Design System — homologação visual (2026-12-02)

## Resultado

**Homologação formal: PARTIAL.** Foram executadas e arquivadas as 52 combinações da matriz em runner oficial Playwright headed, com autenticação QA e leitura real dos dados de cada capability. A página não teve overflow horizontal em nenhuma combinação. A avaliação visual das capturas registrou **50 PASS e 2 PARTIAL**, sem FAIL, NOT_TESTED ou BLOCKED.

Os dois PARTIAL são as combinações de Preferências em tema escuro. O tema de renderização foi aplicado somente ao documento local da captura para não acionar autosave no QA; por isso, o cartão de opção continua indicando “Claro” enquanto a superfície está renderizada em escuro. A captura confirma o aspecto escuro, mas não confirma um estado de preferência escura coerente.

Os cinco critérios formais SAP Fiori e os cinco critérios formais Gerit Hub mencionados nos prompts de homologação anteriores não foram encontrados com definições textuais no intake disponível nem na documentação versionada. Este relatório não os inventa. O placar Fiori permanece **0/5** até os critérios serem recuperados e aplicados. O placar Gerit Hub parte do **4/5** registrado anteriormente; o item pendente de responsividade renderizada foi demonstrado nesta execução, elevando o placar herdado a **5/5**. A matriz não representa certificação Fiori.

O resultado anterior de **7/7 funcional** é um baseline de CRUD prévio. Esta execução foi read-only e não revalida operações de escrita. As referências anteriores de implementação, publicação técnica e IBM Carbon permanecem baselines e não foram recalculadas por esta matriz.

## Matriz de 52 combinações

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

### Contagem e origem dos dados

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

## Correção aplicada

A revisão mobile revelou que o `table-fixed w-full` do HubGrid comprimia colunas até sobrepor cabeçalhos em tabelas estreitas. O componente agora define largura mínima proporcional à quantidade de colunas — 9rem por coluna — e preserva o contêiner `overflow-x-auto`. Os smoke assertions confirmam mínimo de 96 px por cabeçalho em mobile; os testes de componente garantem a largura mínima e a região rolável.

## Evidências

Os relatórios JSON e as 116 imagens capturadas foram preservados localmente em `.e2e-debug/visual-homologation-2026-12-02-final/` (artefato ignorado pelo Git, fora do commit). Há contact sheets para os quatro temas/viewports: `contact-light-desktop.png`, `contact-light-mobile.png`, `contact-dark-desktop.png` e `contact-dark-mobile.png`. A pasta anterior de evidências não foi sobrescrita.

## Auditoria de dependências (npm audit)

`npm ci` instalou 561 pacotes e auditou 562. `npm audit` terminou com exit code 1: **2 vulnerabilidades preexistentes** (1 critical, 1 moderate). Nenhuma dependência foi atualizada nesta correção.

| Pacote instalado | Alcance | Severidade / advisory | Versão corrigida | Contexto observado |
| --- | --- | --- | --- | --- |
| `cross-spawn@7.0.6` | Transitive, dev, via ESLint 9.39.4 | Critical — [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) | `7.1.0` | A advisory descreve command injection no Windows quando argumentos não confiáveis chegam a batch files executados via `cmd.exe`. A cadeia encontrada é de tooling de desenvolvimento; não foi feita correção de dependência nesta entrega. |
| `i18next@23.16.8` | Direta, runtime | Moderate — [GHSA-6jcc-5g8w-32mx](https://github.com/advisories/GHSA-6jcc-5g8w-32mx) | `26.3.4` | A advisory requer dados controlados por atacante passados a `addResourceBundle` com deep merge e overwrite. Nenhuma chamada a `addResourceBundle` foi encontrada no código do projeto. Continua sendo dependência runtime vulnerável e exige tratamento próprio. |

As duas ocorrências são independentes da alteração visual. O achado critical fica documentado para triagem prioritária; a alteração aqui não tenta atualizar versões nem alterar o lockfile.

## Quality gates e revisão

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
