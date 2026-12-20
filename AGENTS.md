# Gerit Web — Instruções técnicas

Aplicar integralmente a [governança comum](docs/governance/workspace/AGENTS.md) e o [Playbook Gerit](docs/governance/workspace/GERIT_PLAYBOOK.md), inclusive em checkouts isolados. No workspace unificado, conferir a cópia operacional e a fonte canônica no Web. Se uma instrução obrigatória estiver ausente, identificar a lacuna e impedir apenas a operação dependente. A portabilidade documental não autoriza execução Cloud. Este documento contém somente as particularidades do Web.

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

## Segurança e integração Web

- Valide autorização no servidor e mantenha isolamento por tenant. Não confie em permissões de UI como controle de acesso. Não enviar `TenantId` explicitamente quando o contrato determina sua derivação da autenticação.
- O Web e seus smokes não acessam nem alteram diretamente a base de dados. Limitar fixtures/mutações aos dados de teste autorizados, comprovando propriedade e cleanup através dos mecanismos existentes; preservar dados reais.
- O deploy da aplicação é controlado por `.github/workflows/deploy.yml`; mudanças funcionais não promovem branches automaticamente.
- Para smoke visual, ler e aplicar `C:\git\Gerit\Playwright\AGENTS.md`. Os runners, preflights, flags/opt-ins, guards, manifests, locks, isolamento de tenant, cleanup e configurações canónicas são os existentes no repositório Web. Identificar e validar o runner efetivo e seus contratos antes de executar. Não criar mecanismos paralelos.

## Quality Gates específicos

- Gates padrão: `git diff --check`, `npm ci`, `npm run lint`, `npm run build` e `npx tsc --project tsconfig.typecheck.json --noEmit`.
- Aplicar testes automatizados existentes, classificador de impacto, revisões de segurança/código e validações adicionais exigidas pelo diff e pela política oficial. Conferir scripts em `package.json`; não inventar suites. Selecionar smokes conforme classificador/impacto e comprovar a homologação funcional e visual quando aplicável.
- Na verificação final de integridade do Web, confirmar ausência de alteração indevida em `next-env.d.ts`.
