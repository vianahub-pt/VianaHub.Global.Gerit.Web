# Gerit Web E2E preflight

## Classificação dos ambientes

O responsável pelo projeto classifica os ambientes Gerit atuais como testes, QA e homologação:

| Origem | Classificação e uso |
| --- | --- |
| https://gerit-api.vianahub.pt | API QA/Homologação |
| https://gerit.vianahub.pt | Web QA/Homologação |
| http://127.0.0.1:3100 | Web local de desenvolvimento e E2E |
| GitHub Environment production-vianahub | Nome técnico legado; não classifica o ambiente |

Domínio público, HTTPS, Cloudflare, publicação de containers, workflows, deploy remoto e nomes de Environments não alteram essa classificação.

## Autorização e opt-ins

- read-only limita a execução à leitura e autenticação.
- Jornadas mutativas precisam de autorização funcional concedida fora do runner e dos opt-ins técnicos específicos de cada execução. Um flag registra intenção técnica; não concede autorização funcional.
- --mutating-approved é obrigatório para qualquer jornada mutativa local. Actions, Roles, Resources, Teams, UserPreferences e Users também exigem a opção específica indicada na tabela.
- O preflight só autoriza capabilities com contrato explícito. Uma capability desconhecida ou sem contrato falha fechada.
- Mutação em produção nunca é permitida por estes contratos. O destino deve ser a API QA e a aplicação local em http://127.0.0.1:3100.
- Credenciais, tokens e o UUID de Users não devem ser persistidos em ficheiros versionados. O UUID de Users é uma variável efémera do processo.

| Capability | Opt-ins do runner | Requisitos adicionais |
| --- | --- | --- |
| EquipmentTypes | --mutating-approved | Manifesto de cleanup anterior limpo; a spec confirma DELETE HTTP 200 e leitura posterior HTTP 410. |
| Actions | --mutating-approved --actions-qa-approved | Identidade QA configurada e manifesto limpo; recuperação de cleanup usa também --actions-cleanup-recovery. |
| Roles | --mutating-approved --roles-qa-approved | Identidade QA configurada e manifesto limpo; recuperação de cleanup usa também --roles-cleanup-recovery. |
| Resources | --mutating-approved --resources-qa-approved | Identidade QA configurada e manifesto limpo; recuperação de cleanup usa também --resources-cleanup-recovery. |
| Teams | --mutating-approved --teams-qa-approved | Identidade QA, destino QA exato e reconciliação determinística dos registos e CSV no finally. |
| UserPreferences | --mutating-approved --user-preferences-qa-approved | Identidade QA, destino QA exato e restauração do snapshot API e do storage do browser no finally. |
| Users | --mutating-approved --users-qa-approved | E2E_USERS_QA_MUTATION_APPROVAL deve conter um UUID novo no ambiente do processo; API QA exata, identidade configurada e inventário cleanup aprovado. |
| Clients | --mutating-approved | Requer E2E_CLIENT_QA_MUTATION_APPROVAL=true; modos mockado e somente leitura continuam separados. |

Users só seleciona tests/e2e/users-journey.spec.ts quando a variável contém um UUID válido. Sem UUID, o runner seleciona users-self-password.spec.ts, que é uma regressão não mutativa. Um UUID inválido com intenção mutativa falha antes do build.

A configuração do UUID de Users é lida somente do ambiente do processo; qualquer valor encontrado em .env.e2e.local é ignorado. Isto evita reutilizar acidentalmente uma aprovação por execução.

## Preflight, identidade e cleanup

O runner valida Windows Host, workspace, worktree registada, HEAD, estado e escopo dos ficheiros alterados, URL local, origem QA, credenciais, capability, spec canónica, contrato de cleanup, porta e fingerprint do build. O estágio prepare permite que o runner gere um build E2E fresco; o estágio execution valida esse build antes de iniciar Playwright.

Os journeys mutativos confirmam a identidade, tenant e grants necessários antes das operações. A API deriva o tenant da autenticação; não envie TenantId explícito.

- EquipmentTypes, Actions, Roles e Resources mantêm manifestos persistentes de criação, conflito, exclusão e GET 410. Manifestos pendentes ou ambíguos bloqueiam uma nova execução.
- Teams reconcilia os IDs próprios e descobre/remover apenas os registos CSV do run atual.
- UserPreferences captura os valores originais, restaura os dados persistidos e o storage local mesmo em falhas e verifica a igualdade com o snapshot.
- Users usa inventário por run, remove os registos criados e as associações abrangidas pela jornada, e verifica a exclusão por leitura posterior.
- Se um cleanup falhar, o run falha e novas mutações devem aguardar reconciliação.

Uma worktree suja só é aceite para smoke mutativo quando todos os ficheiros alterados estão na allowlist da capability selecionada. Isto permite testar a correção em desenvolvimento sem aceitar alterações não relacionadas.

## Comandos

Todos os exemplos usam o runner oficial. Em Windows local, o runner prepara o build, repete os preflights, inicia Chromium headed, maximiza a janela e aplica o slow motion configurado.

### Teams

    $env:E2E_VISUAL = "true"
    npm run test:e2e:capability -- --scope teams --mutating-approved --teams-qa-approved teams

### UserPreferences

    $env:E2E_VISUAL = "true"
    npm run test:e2e:capability -- --scope user-preferences --mutating-approved --user-preferences-qa-approved user-preferences

### Users

    $env:E2E_VISUAL = "true"
    $env:E2E_USERS_QA_MUTATION_APPROVAL = [guid]::NewGuid().ToString()
    npm run test:e2e:capability -- --scope users --mutating-approved --users-qa-approved users
    Remove-Item Env:E2E_USERS_QA_MUTATION_APPROVAL

Use um UUID novo em cada execução. Não reutilize nem grave o UUID em .env.e2e.local.

### Parametrização

AddressTypes (`address-types`), StatusDomain (`status-domains`), StatusDefinition (`status-definitions`) e FileTypes (`file-types`) usam uma execução separada por capability. No Windows Host autorizado, escolher um slug e passar o respetivo opt-in:

    $env:E2E_VISUAL = "true"
    npm run test:e2e:capability -- --scope address-types --mutating-approved --address-types-qa-approved address-types
    npm run test:e2e:capability -- --scope status-domains --mutating-approved --status-domains-qa-approved status-domains
    npm run test:e2e:capability -- --scope status-definitions --mutating-approved --status-definitions-qa-approved status-definitions
    npm run test:e2e:capability -- --scope file-types --mutating-approved --file-types-qa-approved file-types

Cada execução exige a origem QA exata, identidade e grants próprios, e um manifest limpo em `.e2e-debug/<slug>-journey/cleanup-manifest.json`. O POST fica registado antes do envio; o DELETE da UI fica registado antes da confirmação. O cleanup verifica ID, marcador e tenant quando o DTO o expõe, lista autenticada, HTTP 200 no DELETE e HTTP 410 na leitura posterior. Um DELETE ambíguo nunca é repetido automaticamente.

Se um manifest válido ficar pendente, a recuperação usa o mesmo comando com `--parameterization-cleanup-recovery` antes do slug final. Esta opção só tenta reconciliar o registo da execução anterior; não cria dados. Uma ausência ou ambiguidade do marcador bloqueia a recuperação e exige análise manual.

Se `.codex/config.toml` estiver alterado, acrescentar `--preserve-codex-config-sha256 <SHA-256>` ao comando aprovado. O runner compara o snapshot antes, durante e depois da execução. O preflight continua a rejeitar alterações fora da allowlist da capability selecionada.

Para verificar apenas os pré-requisitos mutativos antes do build, o preflight aceita --stage prepare, por exemplo:

    node scripts/e2e/preflight.mjs teams --mode mutating --stage prepare --mutating-approved --teams-qa-approved

O runner oficial repete esse preflight e também executa a validação do build antes do browser; prefira-o para smokes.

### Autotestes sem rede ou mutações

    node scripts/e2e/preflight.mjs --self-test
    node scripts/e2e/select-capabilities.mjs --self-test
    node scripts/e2e/run-capability.mjs --self-test

Os testes comportamentais do preflight e dos contratos Users também fazem parte de npm test.

## Incluir uma futura capability mutativa

1. Adicionar o slug exato a MUTATING_QA_CAPABILITIES e declarar o opt-in específico em MUTATING_QA_APPROVAL_OPTIONS, quando aplicável.
2. Exigir no runner scope único, --mutating-approved, o opt-in próprio, e propagar as variáveis apenas em execução local.
3. Implementar no preflight verificações explícitas de destino QA, identidade/grants e cleanup; não conceder autorização por wildcard nem apenas por a capability existir.
4. Proteger a spec contra execução direta sem opt-in e exigir o destino local/QA apropriado.
5. Adicionar testes comportamentais positivos e negativos para a autorização, UUIDs, destino, cleanup, seleção da spec e rejeição de capabilities desconhecidas.
6. Documentar o comando, variáveis efémeras e verificação de cleanup antes de ativar a capability.

Uma autorização técnica válida nunca substitui a autorização funcional, a validação de identidade, o isolamento por tenant ou o cleanup determinístico.
