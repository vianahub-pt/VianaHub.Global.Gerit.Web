# Gerit — Contexto operacional Playwright

**Processo atual:** 8/10 — Consolidação da governança comum e separação operacional do Playwright.

**Próximo processo:** 9/10 — Instalação, configuração e integração do CodeGraph, com telemetria desativada.

## Responsabilidade e instruções aplicáveis

Este diretório é exclusivamente o contexto operacional de homologação funcional e visual da Gerit. Não é um repositório Git nem contém uma cópia da infraestrutura de testes.

Antes de atuar, ler integralmente `C:\git\Gerit\AGENTS.md` e `C:\git\Gerit\VianaHub.Global.Gerit.Web\AGENTS.md`. O `AGENTS.md` do Web governa os runners, preflights, opt-ins, manifests, cleanup e requisitos técnicos da homologação.

## Contexto Codex Desktop

Usar um contexto/tarefa dedicado do Codex Desktop associado à pasta `C:\git\Gerit\Playwright`. Antes da execução, confirmar que o contexto efetivo permite alcançar o repositório Web e que a execução ocorre no Windows Host autenticado e autorizado. A pasta Playwright, por si só, não concede acesso ao Web nem altera permissões.

Não presumir que `.codex/config.toml` do Web se aplica a um contexto iniciado nesta pasta. Não alterar configurações globais, ampliar permissões, solicitar Full Access, elevação ou alteração de ACL. Confirmar o contexto e as autorizações efetivas pelos mecanismos disponíveis antes de iniciar uma operação que dependa deles. Se o host não estiver disponível para homologação headed, reportar `HOST_EXECUTION_BLOCKED` e não simular a homologação.

O runner canónico resolve a raiz e os artefactos a partir do repositório Web. Executar os comandos e scripts a partir dos mecanismos existentes no Web, no contexto autorizado. Não copiar runners, dependências, configurações ou testes para esta pasta.

## Execução canónica

- Usar exclusivamente Playwright Test, Chromium headed e os scripts/runners existentes no repositório Web.
- Efetuar login real através da UI e confirmar a resposta HTTP 200 da autenticação conforme a jornada aplicável.
- Maximizar a janela. Usar cursor visível e slow motion quando previstos pela configuração e helpers existentes.
- Executar somente os fluxos funcionais e combinações visuais relevantes ao impacto aprovado; validar pesquisa, filtros, formulários, mensagens, confirmações, estados, temas e responsividade conforme a capability.
- Aplicar os critérios obrigatórios do Design System Gerit Web, incluindo componentes oficiais, tokens, Light/Dark, acessibilidade e idiomas quando aplicáveis.
- Guardar screenshots, traces, relatórios e demais evidências pelos mecanismos existentes. Não criar novos runners, manifests, locks, scripts, especificações ou infraestrutura E2E.

## Autorização, preflight e cleanup

As mutações funcionais necessárias em QA/HML têm autorização permanente segundo a governança Gerit e não exigem novo pedido humano por capability. Essa autorização não substitui os opt-ins técnicos específicos de cada execução, o preflight, a validação do destino e identidade, os grants, o isolamento por tenant, os manifests, o cleanup ou os requisitos de segurança do Web.

Executar apenas as jornadas e mutações permitidas pelos contratos do runner. Uma autorização técnica/flag é requisito do mecanismo, não nova autorização funcional. Nunca executar mutações em produção. Não acessar ou alterar diretamente a base de dados nem contornar guards.

Executar cleanup determinístico através dos mecanismos existentes. Confirmar o resultado do cleanup; se falhar ou ficar incompleto, preservar manifests e evidências e reportar a condição sem apagar dados ou estado por tentativa.

## Identidade das evidências

Associar as evidências ao repositório Web, capability, ambiente, execução e SHA exato homologado. Confirmar branch e HEAD antes da execução e registar o SHA nos resultados do relatório. Após a execução, confirmar que o HEAD não mudou; se mudou, não atribuir as evidências ao novo HEAD. Distinguir PASS, falha, execução incompleta e verificação não executada.

Não expor credenciais, tokens, cookies, dados pessoais desnecessários ou valores de variáveis de ambiente em logs, screenshots, traces ou relatórios. Preservar a configuração local do mantenedor.

## Proibições

- Não usar Playwright MCP, Computer Control, automação genérica de desktop ou evidências artificiais.
- Não duplicar ou ampliar a infraestrutura E2E.
- Não alterar nesta pasta os workflows, a configuração Playwright, scripts, testes, manifests, locks, variáveis, credenciais, dependências, builds ou diretórios de evidências do Web.
- Não fazer commits, pushes, merges ou deploys sem autorização aplicável; o merge permanece humano.

Todos os relatórios indicam o processo atual e o próximo processo.
