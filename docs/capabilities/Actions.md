# Actions — Capability Contract

> Auditoria estática do contrato versionado; não é homologação. Data: 2026-11-30.
> Web: develop, SHA e0c469d5c11fcc613ab671dc6c962aae0f6cb5b4. API: develop, SHA 8b6fdcd2b9e1728a6305435c36edfaee3a3bcc05. No Web, main e develop tinham árvores iguais. Os repositórios foram analisados em SHAs independentes.
> Não houve CRUD QA, Playwright, consulta a base remota nem alteração funcional.

## Estado atual do smoke E2E

A implementação E2E anterior de Actions foi removida nesta entrega. A capability funcional, os contratos API/Web e os testes funcionais foram preservados. Uma nova jornada E2E ainda não foi implementada; a homologação E2E de Actions está pendente. O runner recusa explicitamente a execução de Actions até que uma jornada futura seja implementada.

## 1. Visão geral e âmbito

Actions é um catálogo global de operações/grants. RolePermissions associa Action, Role e Resource no âmbito de um tenant. A tabela/modelo Actions não tem TenantId. A Web usa proxy same-origin /api/gerit/v1/actions.

Esta auditoria cobre entidade, mapeamento, DDL versionado, DTOs, serviços, endpoints, autorização, Web e testes. Não executa nem autoriza mutações.

## 2. Modelo de dados

Fontes API: src/VianaHub.Global.Gerit.Domain/Entities/Identity/ActionEntity.cs; Domain/Base/Entity.cs; Infra.Data/Mappings/Identity/ActionMapping.cs; Infra.Data/Context/GeritDbContext.cs; docs/sql/Create-Tables.sql.

| Campo | Contrato encontrado |
| --- | --- |
| Id | Identidade DB, herdada de Entity. |
| Name | Obrigatório na criação, máx. 50; setter privado, sem operação de alteração. Imutável no contrato atual. |
| Description | Obrigatória e editável; limite efetivo API/domínio 255. |
| IsActive | Booleano, default true; editável por PUT e lifecycle PATCH. |
| IsDeleted | Estado interno, default false; não é campo de request. |
| CreatedBy | ID de quem criou, preenchido por ICurrentUserService.GetUserId(); não é TenantId. |
| CreatedAt | Auditoria UTC herdada. |
| ModifiedBy/ModifiedAt | Identidade e instante UTC da última edição, lifecycle ou exclusão lógica. |

ActionEntity.Update altera Description e IsActive opcional, nunca Name. Delete define IsDeleted=true, IsActive=false e auditoria.

### Persistência, globalidade e relações

- dbo.Actions não tem TenantId no entity, mapping, DTO ou DDL consultado.
- Name NVARCHAR(50); Description NVARCHAR(500); IsActive BIT default 1; IsDeleted BIT default 0.
- UX_Actions_Name é índice único filtrado por IsDeleted=0 e não inclui TenantId: unicidade global dos registos não eliminados. A aplicação também verifica duplicados e reporta 409. Collation e corrida no DB remoto não foram verificadas.
- CK_Actions_Active_Deleted impede IsActive=1 e IsDeleted=1 simultaneamente.
- GeritDbContext aplica filtro global de IsDeleted.
- RolePermissions.ActionId referencia Actions.Id com delete restrict. Delete da API é lógico e preserva vínculos.
- O script SQL de RLS inclui RolePermissions, não Actions. Coerente com catálogo global no código, mas não confirma uma instalação remota.
- Não foi encontrada migration específica de Actions nos caminhos examinados. DDL deriva do script inicial e EF mapping; banco remoto não foi consultado.

Respostas: Actions é global; CreatedBy e ModifiedBy são IDs de utilizador para auditoria; Name é imutável; unicidade é global; mudanças de estado/soft delete podem afetar todos os tenants que consomem a Action por RolePermissions. Não confundir Actions com RolePermissions.

## 3. Multi-tenancy, autenticação, autorização e E2E

**Negócio:** Name, Description, IsActive, IsDeleted. DTOs de Actions não aceitam TenantId e os requests da Web não o enviam.

**Autenticação:** sessão/JWT contêm identidade e tenant. AuthAppService carrega RolePermissions do tenant e forma claims. O refresh usa TenantId no contrato de autenticação para validar o contexto do refresh; não é payload de Action.

**Autorização:** CustomAuthorize valida identidade, roles e grant recurso/ação do endpoint. A API é autoridade final.

**E2E:** actions-journey.spec.ts lê gerit.auth.session.v1, compara userId/tenantId/email com claims sub/tenant_id, e valida roles/grants. A jornada completa também exige E2E_ACTIONS_QA_EXPECTED_USER_ID e E2E_ACTIONS_QA_EXPECTED_TENANT_ID antes de mutar. O manifest de cleanup guarda identidade, tenant, executionId, nome sintético, ID e respostas HTTP, para renovar sessão, restringir ownership e reconciliar; não muda o DTO de Action.

Comparar sessão e claims prova consistência interna, não que se trata do principal QA aprovado. Comparar com IDs esperados é pinning independente do alvo mutativo, não redundância demonstrada. Não remover. Nesta auditoria não foi comprovada nenhuma validação de segurança redundante; possíveis repetições entre preflight e spec precisam ser comparadas pela garantia que cada uma fornece. Se houver leitura repetida no preflight e spec, pode-se centralizar a implementação, preservando a comparação com o alvo aprovado.

## 4. Contrato API

Raiz /v1/actions; Web usa /api/gerit/v1/actions. Fonte: Api/Endpoints/Identity/ActionEndpoint.cs, Application/Services/Identity/ActionAppService.cs, DTOs, validadores, ActionDataRepository e ActionMapper.

| Operação | Método/payload | Resultado | Roles e grant |
| --- | --- | --- | --- |
| Lista | GET / | 200; id/name/isActive, não eliminados | Admin/BackOffice/Manager/Operator; Actions/GetAll |
| Detalhe | GET /{id} | 200 detalhado; ausente/eliminado 410 | mesmas roles; Actions/GetBy |
| Paginado | GET /paged; PagedFilterRequest | 200 items,totalItems,pageNumber,pageSize,totalPages | mesmas roles; Actions/GetPaged |
| Criar | POST /; name,description,isActive? | 201 GenericResponse{id}; duplicado 409; inválido 400 | Admin/BackOffice; Actions/Create |
| Atualizar | PUT /{id}; description,isActive? | 200 bool; mantém Name; ausente/eliminado 410; inválido 400 | Admin/BackOffice; Actions/Update |
| Ativar | PATCH /{id}/activate | 200; ausente/eliminado 410 | Admin/BackOffice; Actions/Activate |
| Desativar | PATCH /{id}/deactivate | 200; ausente/eliminado 410 | Admin/BackOffice; Actions/Deactivate |
| Excluir | DELETE /{id} | 200 lógico; ausente/eliminado 410; GET posterior 410 | Admin/BackOffice; Actions/Delete |
| BulkUpload | POST /bulk-upload multipart ficheiro | 200 bool; inválido 400; duplicado 409 | Admin/BackOffice/Manager; Actions/BulkUpload |

- Create trim Name; Name obrigatório até 50, Description obrigatória até 255, IsActive omitido = true; CreatedBy vem da identidade.
- Update aceita Description e IsActive opcional; Name não pertence ao DTO.
- Paged exclui soft-deleted; procura Name/Description, filtra IsActive opcional, página default 1, pageSize entre 10 e 1000; repository aplica ordenação com ID de desempate.
- Divergência física/lógica: coluna Description suporta 500, validadores API/domínio aceitam no máximo 255. O contrato público é 255.
- BulkUpload: UTF-8, cabeçalho Name/Description, delimitador ;, trim/sanitização, ambos obrigatórios; GetMaxCsvRows define limite de linhas. Validação de tipo/tamanho é central; valor concreto não foi apurado. Duplicados internos/existentes são verificados antes de CreateMany; transação quando provider relacional. Testes devem preservar atomicidade.
- Não há endpoint de hard delete/restauro identificado.

## 5. Regras de negócio e riscos

Create defaulta IsActive=true, inclusive BulkUpload. Update altera Description/IsActive, nunca Name. PATCH no HubGrid é independente do PUT do formulário. Delete marca IsDeleted e desativa, sem apagar fisicamente. RolePermissions permanece ligada por FK.

**Inferência a verificar:** o trecho de AuthAppService que constrói claims não filtra explicitamente Action.IsActive. Não afirmar que desativar uma Action revoga imediatamente grants ou tokens. Testar emissão/refresh antes de alterar essa semântica.

## 6. Contrato Web

Fontes: domains/operations/actions/{actions-page.tsx,action-form-page.tsx,action-contract.ts}; App Router actions pages; shared/ui/{hub-switch.tsx,hub-grid.tsx}; platform/auth; locales/{pt-PT,pt-BR,en-US,es-ES}/common.json.

- Rotas: /actions/, /actions/new/, /actions/{actionId}/.
- Criação: Name/Description editáveis; status inicia true; POST envia isActive.
- Edição: Name readOnly; GET carrega detalhe; Description/status editáveis segundo grants; Guardar envia PUT description/isActive. Switch apenas altera estado local, sem PATCH.
- Sucesso: toast e redirect à lista; erro permanece no form e preserva valores.
- HubGrid: pesquisa, filtro de estado, paginação, ordenação, detalhe, create/edit, PATCH lifecycle, delete confirmado, import CSV.
- Usa fetchWithAuth via proxy; UI não substitui autorização do servidor.
- CSS prevê temas Light/Dark; sem inspeção visual nesta auditoria, logo os temas não estão visualmente confirmados.

## 7. Matriz de rastreabilidade

Classificação por inspeção; nenhum teste abaixo foi executado nesta alteração documental.

| Requisito | Evidência API | Evidência Web | Teste | Resultado |
| --- | --- | --- | --- | --- |
| DTO/payload, IsActive, Name imutável | DTOs/validators/services | action-contract/form | tests/actions/action-contract.test.mjs; immutable-name-inputs.test.mjs | Alinhado; não prova HTTP real |
| CRUD/paginação/permissões | endpoint/service/repo | proxy/grid | API ActionHttpIntegrationTests | Alinhado por código; não executado aqui |
| Índice e constraint | mapping/DDL | — | API ActionSqlIntegrationTests | Alinhado; não confirma DB remoto |
| CSV não grava parcialmente | service/transação | multipart UI | API HTTP tests de duplicate/malformed; ActionReadinessUnitTests | Alinhado; limites centralizados incompletos |
| Form POST/PUT e lifecycle do grid | endpoints | form/grid | actions-form-mocked-journey.spec.ts | Alinhado para mocks; não é homologação |
| Identidade, tenant, grants | claims/CustomAuthorize | sessão UI | actions-journey.spec.ts | Guarda necessária; não executado aqui |
| Ownership/cleanup | soft delete/GET 410 | manifest | actions-cleanup.test.mjs | Alinhado mockado; não prova QA |
| Name readOnly | Update DTO omite Name | Input readOnly | unit + journeys | Coberto com defeito de evaluate descrito abaixo |
| Busca/filtro/paginação | repository | HubGrid | journeys | Cobertura existe; não executada |
| Traduções | — | quatro common.json | actions-i18n.spec.ts | Chaves/strings; não prova estética |
| Light/Dark | — | estilos | nenhuma captura explícita de ambos encontrada | Sem evidência visual suficiente |
| ID ausente/eliminado | GET 410 | estado de erro | actions.spec.ts/journey | Confirmar que as assertions distinguem 410 de auth/rede |
| Acessibilidade completa | — | HubSwitch | testes partilhados/mocked parciais | Incompleta |

### Classificação das jornadas

- actions-journey.spec.ts: smoke focado e jornada mutativa canónica; contrato geral alinhado, com closure defect.
- actions-form-mocked-journey.spec.ts: form, grants e PATCH independente do grid com mocks; não prova persistência.
- actions-cleanup.test.mjs: manifest pendente, bloqueio de novas criações, ownership, fresh session, uma tentativa DELETE e GET 410; mockado.
- actions.spec.ts: cobertura legada de grid/detalhe/ID inexistente; não é spec canónica no mapeamento Actions atual, embora possa ser incluída pela regra específica de breadcrumb. Está incorreta para o contrato atual onde espera POST sem isActive, navegação após create para o detalhe, botões Activate/Deactivate no detalhe e PUT só com Description. O contrato atual envia isActive em POST e PUT, retorna à lista e mantém lifecycle independente no HubGrid. Corrigir estas expectativas preservando a cobertura dos PATCH do grid e dos estados.
- API: tests/VianaHub.Global.Gerit.Tests/Actions/{ActionHttpIntegrationTests,ActionSqlIntegrationTests,ActionReadinessUnitTests}.cs; encontrados, não executados nesta entrega.

## 8. Plano de E2E real — não executado

1. Runner oficial Windows Host, Chromium headed maximizado, cursor/slow motion conforme configuração.
2. Login UI HTTP 200 e workspace autenticado.
3. Conferir user/tenant da sessão vs claims e IDs QA esperados; roles/grants.
4. Manifest clear antes de qualquer mutação.
5. Sidebar, pesquisa e filtros.
6. Criar Action sintética única; manifest registra intenção antes do POST; associar ID só após POST 201 válido.
7. GET 200 confirma Name, Description e IsActive.
8. Editar Description/status; PUT 200, sem PATCH do form; GET readback.
9. PATCH lifecycle independente apenas no registo próprio da execução.
10. 409 só com dados sintéticos e fluxo seguro, sem alterar alvo preexistente.
11. DELETE apenas IDs comprovadamente próprios; confirmar 200 e GET posterior 410.
12. Manifest verified, sem resíduos; screenshots/traces sem segredos/PII.
13. Capturar Light/Dark separadamente quando requisito de aceitação.

Plano não é autorização futura. Mocks não provam persistência real.

## 9. Dados sintéticos e critérios de homologação

Cleanup regista userId, tenantId, executionId, nome, ID e respostas HTTP. Intenção é persistida antes do POST; resposta ambígua deixa pendência e bloqueia novas criações. Ownership requer associação do POST próprio e leitura que confirme ID/nome. Cleanup renova sessão, confere identidade/tenant, faz DELETE autorizado e exige GET 410. 401/403/404/rede não provam exclusão. Não usar SQL DELETE.

Aceitação: login 200; grants corretos; listagem/pesquisa/filtro; POST 201+GET 200; PUT 200 e persistência sem PATCH no save; PATCH lifecycle independente; 409 em cenário seguro; DELETE lógico 200+GET 410; manifest reconciliado; evidências visuais headed; sem resíduos.

## 10. Lacunas e correções recomendadas (não aplicadas)

### P0 — implementação dos testes

1. tests/e2e/actions-journey.spec.ts, assertActionDetail: Locator.evaluate callback referencia action.name.length. O callback executa serializado no browser e não fecha sobre a variável Node; pode lançar ReferenceError. Passar comprimento como argumento serializável ou usar matcher equivalente, preservando asserção.
2. tests/e2e/actions.spec.ts repete o problema com actionName.length.
3. actions.spec.ts mantém expectativas históricas do formulário/lifecycle incompatíveis com o contrato refatorado; atualizá-las preservando cobertura de negócio antes de reativar essa seleção.

### P1 — segurança/contrato

- Manter pinning dos IDs de identidade QA e grants; centralizar validação apenas se preservar alvo exato.
- Testar efeito de IsActive na criação/renovação de grants.
- Resolver limite concreto do validador central de ficheiros.

### P2 — cobertura

- Capturas Light e Dark explícitas se a aprovação visual exigir ambos.
- Create com IsActive=false, conflitos 409 e limites CSV, sem mutar dados preexistentes.
- Relatório E2E distingue 401, 403, 410 e erro de rede.

### P3 — persistência

- Confirmar collation, concorrência e esquema real apenas numa tarefa autorizada.
- Explicar sempre que Description tem limite API 255 e coluna 500.

## 11. Evidências e referências

### API — develop 8b6fdcd2b9e1728a6305435c36edfaee3a3bcc05

- Domain/Entities/Identity/ActionEntity.cs; Domain/Base/Entity.cs.
- Infra.Data/Mappings/Identity/ActionMapping.cs; Infra.Data/Context/GeritDbContext.cs; docs/sql/Create-Tables.sql.
- Application/DTOs Request/Response Identity/Action; Application/Services/Identity/ActionAppService.cs.
- Api/Endpoints/Identity/ActionEndpoint.cs; Api/Validators/Identity/Action; Domain/Validators/Identity/Action.
- Infra.Data/Repository/Identity/ActionDataRepository.cs; Application/Mappings/Identity/ActionMapper.cs.
- RolePermissions entity/mapping; Application/Services/Identity/AuthAppService.cs.
- tests/VianaHub.Global.Gerit.Tests/Actions/ActionHttpIntegrationTests.cs; ActionSqlIntegrationTests.cs; ActionReadinessUnitTests.cs.

### Web — develop e0c469d5c11fcc613ab671dc6c962aae0f6cb5b4

- domains/operations/actions/actions-page.tsx, action-form-page.tsx, action-contract.ts; páginas App Router.
- shared/ui/hub-switch.tsx, hub-grid.tsx; platform/auth.
- locales pt-PT, pt-BR, en-US, es-ES common.json.
- tests/actions/action-contract.test.mjs, immutable-name-inputs.test.mjs.
- tests/e2e/actions-journey.spec.ts, actions-form-mocked-journey.spec.ts, actions-cleanup.test.mjs, actions-i18n.spec.ts, actions.spec.ts.
- scripts/e2e/select-capabilities.mjs, run-capability.mjs, preflight.mjs.

Não houve execução de teste, acesso a ambiente QA/produção ou verificação visual. Resultados históricos não são PASS desta alteração.

## 12. Aprovação

Próximo passo recomendado: goal separado para corrigir defects do teste e, após gates, homologar com autorização específica e cleanup verificado. Esta especificação aguarda revisão/merge humano.
