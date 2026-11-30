# Capability Contract — Resources

> Estado: auditoria por leitura; sem testes/QA executados nesta tarefa. Data: 2026-11-30.
> Web: `develop` / `c0ec640abeecc3afb28881e9823c5358fe0ecd17`. API: `develop` / `8b6fdcd2b9e1728a6305435c36edfaee3a3bcc05`.
> Resources é catálogo global; tenant na sessão/manifest não é coluna do recurso nem payload de negócio.

## 1. Visão geral e âmbito

Resources administra o catálogo global referenciado por RolePermissions tenant-scoped. Inclui listagem, CRUD lógico, lifecycle e BulkUpload CSV. Não é uma Role e não concede autorização sozinho. A API e seus grants são a autoridade final.

## 2. Modelo de dados

| Campo | Tipo | Obrigatório | Mutável | Default | Fonte/validação |
| --- | --- | --- | --- | --- | --- |
| Id | int | sim | não | gerado | `Entity`, PK `dbo.Resources` |
| Name | string, máx. 100 | sim | não | nenhum | DTO/validator; PUT não muda Name |
| Description | string, máx. 255 na API | sim | sim | nenhum | DTO/validator; coluna SQL até 500 |
| IsActive | bool | sim | sim | true | entidade/DTO; PUT omitido preserva estado |
| IsDeleted | bool | sim | via Delete | false | soft delete também seta inativo |
| CreatedBy/At | int/DateTime | sim | não | usuário/UTC | entidade base/serviço |
| ModifiedBy/At | int?/DateTime? | não | sistema | null | entidade base |

`dbo.Resources` não tem `TenantId`, FK Tenant ou policy RLS tenant. Índice filtrado único global `UX_Resources_Name` considera `IsDeleted=0`. DDL permite 500 caracteres em Description, porém validator API permite 255; limite funcional é 255. Create/bulk normalizam texto, consulta de duplicidade normaliza e o índice cobre corrida concorrente. DELETE é lógico; GET de excluído retorna 410.

### Relações

| Relação | Escopo | Exclusão | Efeito |
| --- | --- | --- | --- |
| Resource → RolePermissions | Resource global → permission tenant-scoped | FK restritiva; soft delete mantém registro | catálogo comum a Roles de vários tenants |
| RolePermission → Role | tenant | FK composta `(RoleId,TenantId)` | impede role cross-tenant |
| RolePermission → Action | permission tenant → catálogo | FK | completa o grant |

RolePermissions tem TenantId/RLS; Resource é global. Lifecycle/soft delete do Resource pode repercutir transversalmente em permissões que o referenciam. Efeito final sobre tokens não foi validado.

## 3. Multi-tenancy, autenticação, autorização e E2E

- `ResourceEntity`, `ResourceMapping`, DTOs e DDL não têm TenantId. O teste SQL nomeado `ResourcesSchemaHasExpectedConstraintsAndNoTenantRls` confirma esse desenho no código de teste.
- `CreatedBy` vem de `ICurrentUser.GetUserId()`. Tenant e user da sessão/JWT servem para identidade, autorização e ownership do E2E, não para particionar Resource nem compor request.
- `/v1/resources` requer login, role base Admin/BackOffice/Manager e grant `Resources/*` por operação. A API revalida autorização.
- Nome único global, e lifecycle/delete alteram catálogo compartilhado. Logo, os guards mutativos, opt-ins, marker, creator e manifests continuam essenciais; não são redundantes por ausência de TenantId.
- Manifest guarda tenant como contexto autenticado/recovery. Propriedade do recurso é demonstrada por execução, ID, marker e `CreatedBy` conforme helper; o tenant do manifest não cria scoping de API.
- Antes de CRUD ou cleanup recovery, a jornada também compara o userId/tenantId coerentes entre sessão e JWT com `E2E_RESOURCES_QA_EXPECTED_USER_ID` e `E2E_RESOURCES_QA_EXPECTED_TENANT_ID`. Esses valores devem vir da referência de provisionamento aprovada da conta/tenant QA, não da própria sessão/JWT; ausência ou divergência bloqueia antes da mutação. Este pinning é necessário porque o catálogo e seus efeitos são globais, assim como em Actions.

## 4. Contrato API

API `/v1/resources`, Web usa proxy same-origin `/api/gerit/v1/resources/`; fonte `ResourceEndpoint`.

| Operação | Rota | Payload/resultado | Grant | HTTP |
| --- | --- | --- | --- | --- |
| Listar | GET `/` | catálogo ordenado por Name | GetAll | 200 |
| Paginado | GET `/paged` | items/metadados; Search, IsActive, page/sort | GetPaged | 200 |
| Detalhe | GET `/{id}` | registro não excluído | GetBy | 200; 410 ausente/excluído |
| Criar | POST `/` | name, description, isActive opcional; sem TenantId; retorna id | Create | 201; 400 inválido; 409 duplicado global |
| Atualizar | PUT `/{id}` | description, isActive opcional; Name imutável | Update | 200; 400; 410 |
| Ativar | PATCH `/{id}/activate` | lifecycle | Activate | 200; 410 |
| Desativar | PATCH `/{id}/deactivate` | lifecycle | Deactivate | 200; 410 |
| Excluir | DELETE `/{id}` | soft delete global | Delete | 200; 410 |
| CSV | POST `/bulk-upload` | multipart `file`, UTF-8, `;`, Name/Description | BulkUpload | 200; 400; 409 |

Name/Description requeridos, trim e limites 100/255. IsActive default true; PUT omisso preserva. Busca por Name/Description e filtro status; resultados não incluem soft-deleted. CSV valida duplicados do lote e existentes e executa inclusão transacional quando relacional. Testes verificam limite de 10.000/10.001 linhas; configuração exata de bytes/tipo não foi confirmada. Operação é global e CreatedBy vem do usuário autenticado.

## 5. Regras de negócio e riscos

Name é imutável; Description/IsActive são atualizados por PUT; PATCH permanece ação separada da HubGrid. Soft delete não apaga referências. Como catálogo é global, criação pode colidir com qualquer tenant, e lifecycle/delete pode afetar permissões associadas a Roles de múltiplos tenants. `AuthAppService` lê RolePermissions para claims; no trecho analisado não ficou comprovado filtro por `Resource.IsActive/IsDeleted`, portanto não afirmar que desativação revoga claims existentes. É lacuna de contrato a validar.

## 6. Contrato Web

Rotas `/resources/`, `/resources/new/`, `/resources/[resourceId]/`; `domains/operations/resources/{resources-page.tsx,resource-form-page.tsx,resource-contract.ts}` e App Router.

- HubGrid faz GET paged, pesquisa/filtro, paginação, ordenação, estados loading/empty/error e ações por grant: create, detalhe/edição, lifecycle, delete, BulkUpload.
- Form usa Input Name `maxLength=100`, readOnly em edição, Textarea Description `maxLength=255` e HubSwitch. Layout 12 colunas: Name `sm:8/md:10`, Estado `sm:4/md:2` alinhado à direita, Description `sm:12`; badge reflete estado persistido.
- Footer flexível alinhado à esquerda: Voltar → Guardar ou Voltar → Eliminar → Guardar; ArrowLeft, Trash2, Save/Loader2 e confirmação via ConfirmDialog/HubConfirmDialog. Sucesso 2xx mostra toast e retorna lista; erro mantém formulário.
- BulkUpload usa input `.csv`, multipart `file`, feedback/loading e grant `Resources/BulkUpload`; Web usa fetch autenticado same-origin.
- Traduções pt-PT, pt-BR, en-US, es-ES. Light/Dark usa tokens; inspeção visual não foi executada. Captura inicial E2E não força explicitamente Light; capturas de edit não comprovam matriz Light/Dark.

## 7. Matriz de rastreabilidade

| Requisito | API | Web | Teste | Estado |
| --- | --- | --- | --- | --- |
| Criar | POST 201, sem TenantId, 409 global | form e contrato TS | journey + `ResourceHttpIntegrationTests` | Alinhado, journey bloqueada por P0 |
| Consultar | GET/paged/detalhe; 410 | HubGrid/detalhe | journey + HTTP tests | Alinhado |
| Editar | PUT Description/IsActive 200; Name imutável | readOnly Name; PUT | journey + testes IsActive API | Alinhado, spec tem defeito |
| Lifecycle | PATCH independente | botões na linha conforme grant | journey sobre recurso próprio | Alinhado |
| Excluir | soft delete 200; GET 410 | confirmação/grant | helper com ownership | Alinhado por contrato; não executado agora |
| Autorizar | role base + Resources grant específico | `hasPermission` para ações | sessão, role/grants antes da mutação | Alinhado; API é decisiva |
| Cleanup | leitura/DELETE com prova de propriedade | sem atribuição de ownership | manifest, ID, marker, creator, tenant/run, 200+410 | Alinhado por desenho |
| BulkUpload | multipart 200/400/409 e transação | input CSV e feedback | journey 200, GET, CreatedBy, cleanup; API bulk tests | Alinhado; sem execução atual |

### Classificação das jornadas

| Caso | Classificação | Evidência |
| --- | --- | --- |
| `tests/e2e/resources-journey.spec.ts` CRUD | Incorreto — P0 | `Locator.evaluate` usa `marker.length` dentro de callback browser sem passá-lo; `ReferenceError` interrompe a journey. Defeito de teste, não prova bug de produto. |
| Grant GetAll no precheck | Redundante — P2 | jornada exige `getall`, mas usa `/paged` para listagem/precheck e não chama GET `/`. É requisito E2E excedente; grant e endpoint reais permanecem protegidos na API. |
| Identidade/opt-in/CI | Alinhado | email e claims user/tenant, role base/grants, approvals específicas, CI bloqueado |
| Cleanup/recovery | Alinhado | manifest antes de criar, ID/marker/creator/owner, não age em ambiguidades, DELETE 200 + GET 410 |
| BulkUpload | Alinhado | CSV exclusivo, HTTP 200, leitura de ID/CreatedBy e inclusão no cleanup |
| Light/Dark | Incompleto | Dark explícito, Light não é forçado na captura inicial, estados não cruzados com ambos temas |
| API integration/SQL | Alinhado | valida DTO, estado, duplicado, bulk, ausência de RLS; não executados nesta tarefa |

Uma ocorrência equivalente de `marker` foi encontrada na spec Roles. Os outros callbacks `page.evaluate` inspecionados usam argumentos explícitos. Solução recomendada para as duas specs: passar o comprimento como argumento de Locator.evaluate ou usar matcher Locator; não aplicada.

GetAll é grant legítimo de endpoint separado. Não remover autorização da API ou da UI; decidir apenas se a jornada deve testar GET-all explicitamente ou não exigir esse grant para o cenário que não o usa.

## 8. Plano E2E real — não executado

Pré-condições: QA/HML autorizado; login UI 200; role base e GetPaged/GetBy/Create/Update/Activate/Deactivate/Delete/BulkUpload; opt-ins específicos fora de CI; manifest clear. Resource não recebe TenantId. Confirmar marker global ausente; POST ativo 201, ID no manifest, GET 200; editar por PUT 200 e confirmar sem Name/TenantId; reativar por PUT; testar PATCH independente apenas no item próprio. CSV UTF-8 `;` com `Name;Description`, upload `file`, 200, leitura por marker, ID/CreatedBy e ownership manifestado. Testar conflitos apenas com alvo da mesma execução. Cancelar diálogo sem mutação. Cleanup exige pre-read exato, owner/marker/ID, DELETE 200, GET 410 para cada registro e manifest clear. Ambiguidade interrompe mutações. Capturar Light/Dark explícitos desktop/mobile, sem PII. Nenhuma etapa foi executada nesta auditoria.

## 9. Dados sintéticos e cleanup

`scripts/e2e/resources-cleanup.mjs` guarda manifest em `.e2e-debug/resources-journey/cleanup-manifest.json`. Markers `E2E-RESOURCE-<executionId>` e CSV próprio; intenção antes da mutação; IDs após respostas válidas; recovery verifica ID/nome/CreatedBy e owner/tenant/execution; cleanup pré-lê, só apaga propriedade comprovada e exige DELETE 200 + GET 410. Manifest pendente/inválido bloqueia nova criação. Globalidade requer pesquisa de ausência global; tenant em manifest é identidade de execução. Nenhuma consulta ou mutação de QA foi feita.

## 10. Critérios de homologação

Aprovar somente com: status e persistência confirmados; Name imutável e payload sem TenantId; unicidade global; grants e identidade corretos; bulk upload e cleanup de cada ID próprio; lifecycle PATCH separado; DELETE soft 200 + GET 410; manifest clear; P0 resolvido; capturas Light/Dark/mobile determinísticas e sem resíduos. Qualquer incerteza de auth, ownership ou resposta pausa novas mutações.

## 11. Lacunas e correções recomendadas (não aplicadas)

### P0 — teste

Corrigir o `marker` não serializado dentro do callback Locator.evaluate. Falha da spec, não defeito funcional confirmado.

### P1 — segurança/contrato

Validar efeito de IsActive/soft delete de Resource na composição de claims e tokens; o trecho lido não comprova filtro nem revogação. Preservar escopo global e proteção específica por grant.

### P2 — cobertura

Decidir se jornada inclui GET `/` ou não requer `GetAll` como precondição; nunca reduzir autorização API. Capturar Light explicitamente e cruzar estados com Dark.

### P3 — manutenção

Documentar limite configurado de bytes/tipo CSV e impacto em tokens/referências globais.

## 12. Evidências e referências

### API — `develop` `8b6fdcd2b9e1728a6305435c36edfaee3a3bcc05`

- `Domain/Entities/Identity/ResourceEntity.cs`, `Domain/Base/Entity.cs`.
- `Infra.Data/Mappings/Identity/ResourceMapping.cs`; `docs/sql/Create-Tables.sql`.
- `Application/Dtos/{Request,Response}/Identity/Resource/`; validators Resource.
- `Api/Endpoints/Identity/ResourceEndpoint.cs`; `Application/Services/Identity/ResourceAppService.cs`; `Infra.Data/Repository/Identity/ResourceDataRepository.cs`.
- RolePermission entity/service/mapping, `AuthAppService.cs`, `AuthorizationFilter`.
- `tests/VianaHub.Global.Gerit.Tests/Resources/ResourceHttpIntegrationTests.cs`, `ResourceSqlIntegrationTests.cs`; testes RolePermission.

### Web — `develop` `c0ec640abeecc3afb28881e9823c5358fe0ecd17`

- `domains/operations/resources/`; `app/(workspace)/resources/`.
- `shared/ui/{hub-grid,hub-switch,hub-confirm-dialog,confirm-dialog}.tsx`; `platform/auth`.
- `locales/{pt-PT,pt-BR,en-US,es-ES}/common.json`.
- `tests/resources/{resource-contract,resource-ui-contract,resources-cleanup}.test.mjs`; `tests/e2e/resources-journey.spec.ts`; `scripts/e2e/resources-cleanup.mjs`; `scripts/e2e/preflight.mjs`, `run-capability.mjs`.

### Execuções

Nenhum npm test, lint, build, typecheck, Playwright, login, upload, CRUD, QA/HML ou consulta DB foi executado nesta tarefa. Resultados de execução anteriores permanecem históricos.

## 13. Limites e aprovação

Contrato formalizado por leitura de código/testes, sem certificar DB/QA. Nenhuma alteração em app, testes ou infraestrutura. Próximo passo: corrigir spec P0 em tarefa isolada; decidir precondição GetAll; validar semântica de claims e executar homologação global somente com autorização específica e cleanup. Aguarda revisão humana.
