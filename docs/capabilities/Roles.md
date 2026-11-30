# Capability Contract — Roles

> Estado: auditoria por leitura; sem testes/QA executados nesta tarefa. Data: 2026-11-30.
> Web: `develop` / `c0ec640abeecc3afb28881e9823c5358fe0ecd17`. API: `develop` / `8b6fdcd2b9e1728a6305435c36edfaee3a3bcc05`.
> Código confirmado, evidência histórica, inferência e lacuna são distinguidos. Não se descreve intenção como homologação.

## 1. Visão geral e âmbito

Roles administra papéis de autorização **por tenant**. A capability inclui listagem, CRUD lógico, lifecycle, permissões associadas e BulkUpload CSV. Depende de Resources (catálogo global) e UserRoles (atribuição ao utilizador). API/RLS/grants são autoridade de segurança.

## 2. Modelo de dados

| Campo | Tipo | Obrigatório | Mutável | Default | Fonte/validação |
| --- | --- | --- | --- | --- | --- |
| Id | int | sim | não | gerado | `Entity`, PK `dbo.Roles` |
| TenantId | int | sim | não | sessão autenticada | `RoleEntity`, mapping e DDL |
| Name | string, máx. 100 | sim | não | nenhum | DTO/validator; imutável no PUT |
| Description | string, máx. 255 API | sim | sim | nenhum | DTO/validator; coluna SQL aceita 500 |
| IsActive | bool | sim | sim | true | entidade e DTO; PUT omitido preserva valor |
| IsDeleted | bool | sim | via Delete | false | soft delete também seta IsActive=false |
| CreatedBy/At | int/DateTime | sim | não | usuário/UTC | entidade base e serviço |
| ModifiedBy/At | int?/DateTime? | não | sistema | null | entidade base |

Tabela `dbo.Roles`; unicidade filtrada `(TenantId,Name)` para `IsDeleted=0`; chaves tenant compostas e RLS. A coluna Description é 500, mas a validação da API limita a 255. Unicidade do serviço é case-insensitive; índice SQL cobre concorrência. Delete é lógico; GET de registro ausente/excluído resulta 410.

### Relações

| Relação | Escopo | Exclusão | Efeito |
| --- | --- | --- | --- |
| Role → UserRoles | tenant | FK restritiva; soft delete não cascata | atribuições permanecem armazenadas |
| Role → RolePermissions | tenant | FK restritiva; soft delete não cascata | grants persistem; não são novas claims para Role inativa/excluída |
| RolePermission → Resource | permission tenant → catálogo global | FK | Resource não é do tenant da Role |
| RolePermission → Action | permission tenant → catálogo | FK | identifica a ação concedida |

## 3. Multi-tenancy, autenticação, autorização e E2E

- `RoleAppService.CreateAsync` deriva TenantId e CreatedBy de `ICurrentUser.GetTenantId/GetUserId`; request não contém TenantId. Não o enviar do Web.
- `RoleMapping` documenta RLS; DDL inclui filter/block predicates. Contexto SQL decorre da sessão da API; DB remoto não foi consultado.
- Sessão/JWT contém identidade e tenant (`sub`, `tenant_id`) e grants; isso é contexto, não payload do Role.
- Endpoints requerem autenticação, role base `Admin`, `BackOffice` ou `Manager` e grant específico `Roles/*`. API revalida autorização; permissões de UI não são controle suficiente.
- E2E exige login UI, email configurado, sessão/claims coerentes (userId, tenantId), role e grants; aprovação mutativa específica, bloqueio em CI e manifest. O tenant no manifest comprova contexto/ownership, não substitui derivação server-side.
- Allowlist, grants, opt-ins, CI guard e cleanup recovery não são redundantes: limitam privilégio, execução e propriedade dos dados sintéticos.

## 4. Contrato API

API `/v1/roles`; Web chama proxy same-origin `/api/gerit/v1/roles/`. Fonte: `RoleEndpoint`.

| Operação | Rota | Payload/resultado | Grant | HTTP |
| --- | --- | --- | --- | --- |
| Listar | GET `/` | lista por Name | GetAll | 200 |
| Paginado | GET `/paged` | items e metadados; Search, IsActive, sort/page | GetPaged | 200 |
| Detalhe | GET `/{id}` | não excluído | GetBy | 200; 410 inexistente/excluído |
| Criar | POST `/` | name, description, isActive opcional; sem TenantId; retorna id | Create | 201; 400 inválido; 409 duplicado |
| Atualizar | PUT `/{id}` | description, isActive opcional; sem name/TenantId | Update | 200; 400; 410 |
| Ativar | PATCH `/{id}/activate` | lifecycle | Activate | 200; 410 |
| Desativar | PATCH `/{id}/deactivate` | lifecycle | Deactivate | 200; 410 |
| Excluir | DELETE `/{id}` | soft delete | Delete | 200; 410 |
| CSV | POST `/bulk-upload` | multipart campo `file`, cabeçalho Name/Description, delimitador `;` | BulkUpload | 200; 400; 409 |

Name e Description são requeridos, trim, limites 100/255. IsActive default true; PUT sem valor preserva o estado. Busca cobre Name/Description; paginação e status existem; soft-deleted são excluídos das consultas. CSV usa UTF-8 no Web, valida lote e duplicados internos/existentes; inclusão é transacional quando relacional. Testes verificam fronteira 10.000/10.001 linhas; limite de bytes/tipos do arquivo não foi confirmado. Tenant e CreatedBy vêm da identidade autenticada.

## 5. Regras de negócio e riscos

Name é imutável; PUT muda Description/IsActive. POST pode definir IsActive; PATCH da HubGrid é operação independente. Delete marca inativo e excluído sem apagar UserRoles/RolePermissions. `AuthAppService` filtra papéis ativos, não excluídos e do tenant ao compor novas claims. Inferência: tokens já emitidos podem conservar claims até expirar/renovar; efeito temporal não foi validado.

## 6. Contrato Web

Rotas `/roles/`, `/roles/new/`, `/roles/[roleId]/`; `domains/operations/roles/{roles-page.tsx,role-form-page.tsx,roles-contract.ts}` e App Router.

HubGrid usa GET paged, pesquisa/filtro/paginação/ordenação, loading/vazio/erro, lifecycle PATCH, delete com confirmação, criação, detalhe e BulkUpload por grant. Form usa Input, Textarea, HubSwitch; Name readOnly na edição (coerente com API), grid 12 colunas (Name sm8/md10, Estado sm4/md2, Description sm12) e badge de estado persistido. Rodapé à esquerda: Criar Voltar → Guardar; Editar Voltar → Eliminar → Guardar. Confirmação, ícones ArrowLeft/Trash2/Save e Loader2. Sucesso toast + lista; erro mantém dados. Usa `fetchWithAuth` e proxy same-origin. Traduções pt-PT, pt-BR, en-US, es-ES. Light/Dark usa tokens, mas não foi inspecionado visualmente nesta tarefa.

## 7. Matriz de rastreabilidade

| Requisito | API | Web | Teste | Estado |
| --- | --- | --- | --- | --- |
| Criar | POST 201, sem TenantId, 409 duplicado | form Name/Description/IsActive | Roles journey + `RoleHttpIntegrationTests` | Alinhado; sem smoke atual |
| Consultar | GET/paged/detalhe; 410 | HubGrid e detalhe | journey + HTTP tests | Alinhado |
| Editar | PUT Description/IsActive, 200 | Name readOnly; PUT | journey + `RoleIsActiveAppServiceTests` | Alinhado, mas spec tem defeito P0 |
| Lifecycle | PATCH Activate/Deactivate | ações HubGrid | jornada usa registro do próprio run | Alinhado |
| Excluir | soft delete 200, depois GET 410 | diálogo/grant | cleanup da jornada | Alinhado por contrato; não executado |
| Autorizar | role base + grants por endpoint | comandos condicionados a grants | sessão/claims/grants antes da mutação | Alinhado; API é decisiva |
| Cleanup | leitura e DELETE protegidos por ownership | formulário não define ownership | manifest, ID, marker, owner/tenant/run; 200+410 | Alinhado por desenho |
| BulkUpload | multipart, validação/atomicidade | input CSV/feedback | API cobre; journey Roles não faz bulk | Incompleto na jornada |

### Classificação das jornadas

| Caso | Classificação | Evidência |
| --- | --- | --- |
| `tests/e2e/roles-journey.spec.ts` CRUD | Incorreto — P0 | `Locator.evaluate((element) => ... marker.length)` usa `marker` Node dentro de callback executado no browser; `ReferenceError`, portanto journey não conclui. Não comprova defeito da API/Web. |
| Identidade/grants/opt-in | Alinhado | email + claims sub/tenant_id, role base/grants; duas aprovações locais; CI bloqueado |
| Manifest/recovery | Alinhado | intent antes do POST, ID após 201, leitura exata e ownership; DELETE 200 + GET 410 |
| CSV na journey | Incompleto | API tem testes bulk; journey não cobre importação |
| Light/Dark | Incompleto | capturas incluem Dark, porém inicial não força Light e não cobre estados em ambos temas |

Uma ocorrência `marker` foi encontrada em Roles e outra em Resources; demais callbacks `page.evaluate` examinados passam argumentos serializados. Correção recomendada: fornecer `marker.length` como argumento ao `evaluate` ou usar matcher Locator. Nenhuma correção foi feita.

## 8. Plano E2E real — não executado

Pré-condições: destino QA/HML e identidade autorizados; login UI HTTP 200; role/grants GetPaged, GetBy, Create, Update, Activate, Deactivate, Delete; CI falso e opt-ins específicos; manifest clear. Gerar marker único e confirmar ausência antes de criar. POST 201 e GET 200; validar linha e campos; editar Description/IsActive por PUT 200 sem Name/TenantId; GET confirma; testar PATCH independente só no próprio registro. Verificar 409 apenas sobre o registro sintético do run. Cancelar diálogo sem mutação. Cleanup faz pre-read, comprova ID/nome/owner/tenant/run, DELETE 200, GET 410 e manifest clear. Qualquer ambiguidade interrompe mutações. CSV deve ser homologado separadamente (campo file, 200, registros próprios e cleanup) antes de declarar importação validada. Capturar explicitamente Light e Dark desktop/mobile sem PII. Nada disso foi executado nesta auditoria.

## 9. Dados sintéticos e cleanup

`scripts/e2e/roles-cleanup.mjs` guarda manifest persistente em `.e2e-debug/roles-journey/cleanup-manifest.json`. Marker `E2E-ROLE-<executionId>`; intenção precede POST; registro é associado a ID após 201 e a usuário/tenant/run. Recovery exige opt-in, grants de leitura/exclusão, consulta exata e ownership. Cleanup faz pre-read, só elimina correspondência comprovada e exige DELETE 200 seguido de GET 410. Manifest pendente/inválido bloqueia novas criações. QA/manifest não foram consultados aqui.

## 10. Critérios de homologação

Só aprovar com persistência e HTTP conforme contrato; payload sem TenantId e PUT sem Name; autorização/tenant provados; lifecycle independente; DELETE soft 200 + GET 410; CSV coberto se alegado como homologado; manifest clear e sem resíduos; jornada sem P0; capturas Light/Dark/mobile determinísticas. Falha de auth, status ou ownership interrompe novas mutações.

## 11. Lacunas e correções recomendadas (não aplicadas)

### P0 — testes

Corrigir o `marker` não serializado no callback de `Locator.evaluate`. É falha da spec, não defeito funcional confirmado.

### P1 — segurança/contrato

Manter TenantId derivado da sessão, RLS e grants. Em QA confirmar contexto SQL/RLS; apenas código/DDL foram lidos. Esclarecer revogação/validade de claims após lifecycle.

### P2 — cobertura

Adicionar cenário BulkUpload à journey Roles ou manter homologação CSV explicitamente pendente. Tornar capturas Light/Dark determinísticas e cobrir estados em ambos temas.

### P3 — manutenção

Documentar configuração efetiva de tamanho/tipo de CSV; limite de bytes não foi localizado nesta leitura.

## 12. Evidências e referências

### API — `develop` `8b6fdcd2b9e1728a6305435c36edfaee3a3bcc05`

- `Domain/Entities/Identity/RoleEntity.cs`, `Domain/Base/Entity.cs`.
- `Infra.Data/Mappings/Identity/RoleMapping.cs`; `docs/sql/Create-Tables.sql`.
- `Application/Dtos/{Request,Response}/Identity/Role/`; validators de Role.
- `Api/Endpoints/Identity/RoleEndpoint.cs`; `Application/Services/Identity/RoleAppService.cs`; `Infra.Data/Repository/Identity/RoleDataRepository.cs`.
- `AuthAppService.cs`, RolePermission/UserRole mappings/services.
- `RoleHttpIntegrationTests`, `RoleSqlIntegrationTests`, `RoleBulkIntegrationTests`, `RoleBulkBoundaryTests`, `RoleIsActiveAppServiceTests`, `RoleMappingContractTests` em `tests/VianaHub.Global.Gerit.Tests/Roles/`.

### Web — `develop` `c0ec640abeecc3afb28881e9823c5358fe0ecd17`

- `domains/operations/roles/`; `app/(workspace)/roles/`.
- `shared/ui/{hub-grid,hub-switch,hub-confirm-dialog}.tsx`; `platform/auth`.
- `locales/{pt-PT,pt-BR,en-US,es-ES}/common.json`.
- `tests/e2e/roles-journey.spec.ts`, `scripts/e2e/roles-cleanup.mjs`, `tests/e2e/roles-cleanup.test.mjs`, `tests/actions/immutable-name-inputs.test.mjs`.

### Execuções

Nenhum npm test, build, lint, typecheck, Playwright, login, CRUD, QA/HML ou consulta a banco foi executado nesta tarefa. Resultados anteriores são históricos, não PASS deste commit documental.

## 13. Limites e aprovação

Contrato lido em código/testes, sem certificação de DB/QA. Sem alteração funcional/testes/infra. Próximo passo: corrigir a spec em goal separado, decidir cobertura CSV e planejar homologação com autorização específica e cleanup. Aguarda revisão humana.
