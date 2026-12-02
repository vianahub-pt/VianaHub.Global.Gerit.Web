# Gerit Web — Remediação de dependências (02/12/2026)

## Estado e baseline Git

- PR #459 foi integrado por merge humano em `develop` em 02/12/2026. Merge SHA: `0d562cc953649f4448c2878fa08deef92170f5e3`.
- `origin/develop` foi atualizado em fast-forward para esse SHA. A branch `fix/security-dependency-remediation` foi criada diretamente dele; a branch `fix/design-system-visual-fidelity` foi preservada.
- No início, a working tree estava limpa e havia apenas uma worktree.
- A branch desta remediação aguarda PR para `develop`; merge e deploy não foram executados.

## Achados confirmados

| Pacote | Antes | Origem | Advisory / condição | Corrigida em | Candidato |
| --- | --- | --- | --- | --- | --- |
| `cross-spawn` | 7.0.6, Critical | Transitiva de desenvolvimento: ESLint 9.39.4 declara `^7.0.6` | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m): no Windows, argumentos não confiáveis enviados a batch files executados via `cmd.exe` podiam escapar das aspas e executar comandos | 7.1.0 | 7.1.2 |
| `i18next` | 23.16.8, Moderate | Dependência direta runtime | [GHSA-6jcc-5g8w-32mx](https://github.com/advisories/GHSA-6jcc-5g8w-32mx): `addResourceBundle` com deep merge e overwrite podia recursar por propriedades herdadas e corromper funções compartilhadas | 26.3.4 | 26.3.4 |

As faixas foram confirmadas nos advisories oficiais: `cross-spawn >=7.0.0 <7.1.0` e `i18next <26.3.4`. O primeiro exige exploração em Windows com argumentos controláveis; o segundo depende da chamada pública de merge com parâmetros não padrão. A remediação atualiza ambos, sem depender de a aplicação chamar a API vulnerável.

## Cadeias e decisão técnica

- `cross-spawn@7.0.6` vinha de `eslint@9.39.4`; `^7.0.6` aceita a versão corrigida. O lockfile passou a resolver `7.1.2`, sem override, dependência direta ou atualização do ESLint.
- `i18next@23.16.8` era compartilhado por `next-i18next@15.4.3` e `react-i18next@14.1.3`. Os peers publicados aceitam `i18next >=23.7.13` e `>=23.2.3`, respectivamente. `i18next@26.3.4` é o primeiro release corrigido e sua peer opcional de TypeScript aceita `^5 || ^6`; o projeto usa TypeScript 5.9.3 e Node 24.
- Não há chamadas de `addResourceBundle`, `interpolation.format`, `initImmediate`, `initAsync` ou `showSupportNotice` no código do projeto. A aplicação ativa usa `platform/i18n/TranslationProvider`, dicionários JSON importados estaticamente e persistência própria. Os quatro locales são `pt-PT`, `pt-BR`, `en-US` e `es-ES`.
- `i18n.js` é isolado: `next.config.mjs` não o importa e o Dockerfile não o copia. As rotas, hidratação e troca de idioma atuais não importam `i18next` nem `react-i18next`. Por isso, a troca do núcleo não muda o caminho de renderização ativo. A spec Playwright existente confirmou o comportamento da UI após a atualização.
- O release 15.4.0 de `next-i18next` registra suporte a i18next v24; o contrato peer atual é aberto para versões posteriores, mas não há integração App Router ativa no projeto. Caso esse wrapper volte a ser usado em runtime, deve passar por avaliação própria antes dessa adoção.
- `Dockerfile` usa Node 24 e `npm ci` para instalação e build. Foi inspecionado; não foi alterado nem foi criada imagem Docker.

## Alterações

- `package.json`: fixa `i18next` em `26.3.4`, primeiro release corrigido.
- `package-lock.json`: atualiza `i18next` para `26.3.4` e `cross-spawn` para `7.1.2`, dentro da faixa existente do ESLint. Nenhum outro pacote direto foi atualizado.
- `tests/shared/i18next-security.test.mjs`: regressão reproduz a forma vulnerável de `addResourceBundle` e confirma que `Object.prototype.hasOwnProperty.call` continua íntegro.
- Nenhuma alteração em componentes, API, contratos, locales ou dependências do Design System.

## Auditoria antes/depois

| Verificação | Antes da remediação | Após `npm ci` limpo |
| --- | --- | --- |
| `npm audit --json` | Exit 1; 2 achados (1 Critical, 1 Moderate) | Exit 0; 0 vulnerabilidades |
| `npm audit --omit=dev --json` | Exit 1; 1 Moderate runtime | Exit 0; 0 vulnerabilidades runtime |
| `npm ls cross-spawn --all` | `eslint@9.39.4 → cross-spawn@7.0.6` | Exit 0; `eslint@9.39.4 → cross-spawn@7.1.2` |
| `npm ls i18next --all` | `i18next@23.16.8`, deduplicado nos três consumidores | Exit 0; `i18next@26.3.4`, deduplicado em `next-i18next` e `react-i18next` |
| `npm ls cross-spawn@7.0.6 i18next@23.16.8 --all` | As duas versões estavam instaladas | Exit 1 com `(empty)`; nenhuma das versões vulneráveis está presente |
| `npm ci` | 561 pacotes instalados; 2 vulnerabilidades reportadas | Exit 0; 561 pacotes instalados, 562 auditados, 0 vulnerabilidades |

`npm ls --all --json` saiu com código 0 e não apontou dependências inválidas, ausentes ou conflitos peer. Apontou duas entradas opcionais `extraneous` (`@img/sharp-wasm32@0.35.5` e `@emnapi/runtime@1.11.3`); ambas já constam no lockfile de `origin/develop` e pertencem a caminhos opcionais de Sharp/WASM. Não foram introduzidas por esta mudança nem são vulnerabilidades do audit. Foram preservadas para não misturar a remediação de segurança com alterações de Sharp.

A primeira tentativa isolada de `npm ci` encontrou `ENOTEMPTY` porque uma instalação iniciada por uma chamada PowerShell anterior ainda estava ativa. Após a instalação terminar, foi executado `npm ci` sem concorrência; essa instalação limpa finalizou com código 0 e reproduziu o lockfile.

## Quality gates e smoke

| Comando / execução | Código | Resultado |
| --- | ---: | --- |
| `node --test tests/shared/workspace-header.test.mjs tests/shared/login-toast.test.mjs tests/shared/hub-select-utils.test.mjs tests/preferences/user-preferences-layout.test.mjs` | 0 | 13/13; quatro locales, interpolação, seletor e preferências |
| `node --test tests/shared/i18next-security.test.mjs` | 0 | 1/1; regressão do advisory |
| `npm test` | 0 | 296/296 |
| `npm run lint` | 0 | 0 erros; 6 avisos preexistentes fora do diff |
| `npx tsc --project tsconfig.typecheck.json --noEmit` | 0 | Typecheck aprovado |
| `npm run build` | 0 | Build Next.js 16.4.6 aprovado |
| `git diff --check` | 0 | Aprovado |
| `npm audit --json` / `npm audit --omit=dev --json` | 0 / 0 | Zero vulnerabilidades total e runtime |
| `npm run e2e:prepare` | 0 | Recriou `.next-e2e` obsoleto e validou o fingerprint |
| `$env:E2E_VISUAL=true`, `$env:E2E_READ_ONLY_VISUAL_CAPABILITY=user-preferences`; `npm run test:e2e -- --project=journey --grep "workspace header keeps HubSelect language and theme synchronized across pages"` | 0 | Chromium headed, 1/1; login via UI HTTP 200; quatro locales, menu, Clientes, Preferências, Tipos de Equipamento e temas Light/Dark; 9 writes de preferência interceptados, 0 writes de negócio e 0 erros de página |
| `npm run dev -- --hostname 127.0.0.1 --port 3101` | 1 (Ctrl+C intencional) | Servidor iniciou; `GET /login/` local retornou HTTP 200 com `login-screen-root`; processo foi encerrado intencionalmente após a verificação |

O smoke visual usou o modo headed/maximizado e slow motion já definido na configuração Playwright. Sete screenshots locais foram preservados em `.e2e-debug/workspace-header-visual-review/`. Todas as escritas de preferências foram interceptadas pela spec; nenhuma alteração de preferências ou registros chegou ao QA, portanto não houve cleanup remoto necessário.

O primeiro smoke foi interrompido porque `.next-e2e` estava obsoleto. Após `npm run e2e:prepare`, a chamada inicial ainda exigiu `E2E_READ_ONLY_VISUAL_CAPABILITY` por configuração local; a execução final passou ao fornecer `user-preferences`. As duas interrupções ocorreram antes da execução do teste; não são falhas funcionais.

O Build também reporta o aviso já existente de que Next.js 16 descontinuará suporte a React 18 em Next.js 17. Não houve mudança de React neste escopo.

## Dashboard da migração

Os indicadores não reavaliados permanecem nos valores do relatório visual #166-R. A integração do PR #459, confirmada por merge SHA, agora está concluída. A remediação de segurança está validada na branch de trabalho e aguarda integração humana.

| Indicador | Baseline #166-R | Situação atual desta execução |
| --- | ---: | ---: |
| Implementação técnica | 100% | 100% (não reavaliada) |
| IBM Carbon — engenharia | 100% | 100% (não reavaliada) |
| Homologação funcional | 7/7 — 100% | 7/7 — 100% (baseline preservado) |
| Gerit Hub — objetivo herdado | 5/5 — 100%* | 5/5 — 100%* (não reavaliado) |
| SAP Fiori Horizon — critérios formais | 0/5 — 0% | 0/5 — 0% (rubrica original indisponível) |
| Execução visual | 52/52 — 100% | 52/52 — 100% (baseline preservado) |
| Homologação visual reportada | 52/52 — 100% | 52/52 — 100% (baseline preservado) |
| Matriz visual histórica | 2/88 — 2,27% | 2/88 — 2,27% (definição histórica indisponível) |
| Integração da correção visual #166-R em `develop` | 0/1 | 1/1; PR #459 merged em `0d562cc953649f4448c2878fa08deef92170f5e3` |
| Vulnerabilidades no audit completo | 2 (1 Critical, 1 Moderate) | 0 na branch candidata; audit total 0 |
| Vulnerabilidades no audit runtime | 1 Moderate | 0 na branch candidata; audit runtime 0 |
| Integração desta remediação em `develop` | 0/1 | 0/1 até merge humano |
| Publicação desta mudança em `main` | 0/1 | 0/1; nenhum deploy |

* Indicador herdado de responsividade; não equivale à recuperação dos critérios formais originais. Nenhuma média foi calculada entre indicadores distintos.

## Fontes oficiais

- [Advisory cross-spawn GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)
- [Advisory i18next GHSA-6jcc-5g8w-32mx](https://github.com/advisories/GHSA-6jcc-5g8w-32mx)
- [Changelog next-i18next v15.4.3](https://github.com/i18next/next-i18next/blob/v15.4.3/CHANGELOG.md)
- [Migration guide i18next v23–v26](https://github.com/i18next/i18next-gitbook/blob/master/misc/migration-guide.md)

## Entrega

- Commit da implementação e da documentação inicial: `051c5d29428062d20356bd8fd4dad542f4419ccb` (`fix(security): remediate npm dependency advisories`).
- PR [#460 para `develop`](https://github.com/vianahub-pt/VianaHub.Global.Gerit.Web/pull/460), aberto, `MERGEABLE` e `CLEAN` na verificação do commit de implementação.
- CI no commit `051c5d2`: Build PASS (32s), Lint PASS (29s) e Typecheck PASS (30s).

Este registro de entrega é um commit documental adicional. O resultado dos checks no HEAD final do PR será confirmado antes de encerrar. O merge continua reservado à revisão humana; nenhum deploy foi realizado.