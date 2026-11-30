# Capability Contract — Template

> Estado: [auditoria por leitura / contrato validado por testes / homologação]. Data: [AAAA-MM-DD].
> Web: [branch/SHA]. API: [branch/SHA].
>
> Separe código confirmado, evidência realmente executada, inferência e lacuna. Não descreva comportamento desejado como implementação.

## 1. Visão geral

- Capability e objetivo:
- Estado:
- Dependências:
- Fontes canónicas:

## 2. Âmbito e evidência

- Incluído/excluído:
- Confirmado pelo código:
- Executado e observado (comando, ambiente, data, exit code/HTTP):
- Inferência:
- Lacunas:

## 3. Modelo de dados

| Campo | Tipo | Obrigatório | Mutável | Default | Fonte/validação |
| --- | --- | --- | --- | --- | --- |
| [campo] | [tipo] | [sim/não] | [sim/não] | [valor/nenhum] | [fonte] |

- Entidade/tabela e chave:
- Índices, unicidade e constraints:
- Soft/hard delete:
- Auditoria:
- Migrations/DDL:
- DB remoto consultado? evidência:

### Relações

| Relação | Cardinalidade | Global/tenant | Regra de exclusão | Efeito |
| --- | --- | --- | --- | --- |
| [relação] | [1:N/etc.] | [escopo] | [cascade/restrict/soft] | [efeito] |

## 4. Globalidade e multi-tenancy

Não presumir TenantId para toda capability.

- Escopo entidade: [global/tenant/misto/desconhecido].
- TenantId no modelo/DDL/DTO?
- Como tenant é derivado e validado:
- Relações tenant-scoped, RLS e filtros:
- Dados de autenticação/autorização que não são negócio:
- Tenant em sessão, refresh ou manifest:
- Consequências da globalidade:

| Guard | Fonte | Garantia | Redundância comprovada? | Recomendação |
| --- | --- | --- | --- | --- |
| [guard] | [fonte] | [o que prova] | [sim/não/desconhecido] | [ação] |

Só classifique como redundante se ambas as validações oferecerem a mesma garantia.

## 5. Contratos API

- Raiz/versão e autenticação:

| Operação | Método/rota | Request | Response/status | Regra/efeito | Roles/grant | Fonte |
| --- | --- | --- | --- | --- | --- | --- |
| [operação] | [HTTP] | [DTO] | [status] | [regra] | [grant] | [símbolo] |

- Pesquisa, filtros, paginação, ordenação:
- ID ausente/eliminado:
- Validações/limites e conflitos:
- Importação CSV: formato, encoding, delimitador, limites, atomicidade, grant:
- Exportação CSV: suportada/não suportada/evidência:
- Limites centralizados não determinados:

## 6. Regras de negócio

- Create/defaults:
- Campos editáveis/imutáveis:
- Estado/lifecycle:
- Exclusão:
- Normalização/unicidade:
- Auditoria:
- Relações e regras particulares:

## 7. Segurança e permissões

| Operação | Roles | Grant | Contexto tenant | Enforcement API |
| --- | --- | --- | --- | --- |
| [operação] | [roles] | [recurso/ação] | [escopo] | [fonte] |

- Identidade de auditoria:
- Sessão/claims:
- Validação no servidor:
- Campos que não devem ser enviados:
- Riscos:

## 8. Contrato Web

- Rotas e API client/proxy:
- Formulários create/read/edit:
- ReadOnly/disabled:
- Switch, badge e lifecycle:
- Grid, busca, filtros, paginação e ordenação:
- Toast/erro/loading/empty:
- Light/Dark:
- Traduções:
- Divergências API × Web:

## 9. Matriz de testes

| Requisito | Evidência API | Evidência Web | Teste | Classificação | Executado? |
| --- | --- | --- | --- | --- | --- |
| [requisito] | [fonte] | [fonte] | [teste] | [alinhado/redundante/incompleto/incorreto/sem evidência] | [sim/não] |

## 10. Plano E2E

Estado: [planeado/mockado/QA real].

1. Login UI e HTTP:
2. Identidade, tenant, roles, grants:
3. Navegação, busca e filtros:
4. Fluxos e persistência:
5. Erros/conflitos:
6. Screenshots/temas:
7. Manifest e cleanup:
8. Evidência:
9. Opt-in/autorização:

Mocks não comprovam persistência real.

## 11. Dados sintéticos e cleanup

- Identificador único:
- Manifest antes da mutação:
- Prova de ownership:
- Contexto de tenant:
- Sequência e status de cleanup:
- Falha/timeout e recuperação:
- Bloqueio de novas execuções:
- Prova de ausência de resíduos:
- Sanitização de credenciais/PII:

## 12. Critérios de homologação

| Critério | Evidência exigida | Estado |
| --- | --- | --- |
| [critério] | [request/response/assert/captura] | [pendente/pass/fail/n/a] |

## 13. Lacunas, riscos e recomendações

| Prioridade | Tipo | Evidência | Impacto | Próxima ação |
| --- | --- | --- | --- | --- |
| [P0–P3] | [teste/contrato/segurança/visual] | [fonte] | [impacto] | [ação] |

Separar defeito de teste, redundância comprovada, falta de cobertura e divergência funcional. Não aplicar correções durante auditoria documental.

## 14. Evidências e referências

### API

- [arquivo/símbolo, branch/SHA]

### Web

- [arquivo/símbolo, branch/SHA]

### Execuções

| Comando/jornada | Ambiente | Data | Exit/HTTP | Resultado | Evidência |
| --- | --- | --- | --- | --- | --- |
| [execução] | [local/CI/QA] | [data] | [código] | [resultado] | [artefacto sanitizado] |

## 15. Limites e aprovação

- O que foi auditado:
- O que não foi executado:
- Riscos aceites:
- Aprovação humana:
- Próximo passo:
