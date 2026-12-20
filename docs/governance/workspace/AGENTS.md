# Gerit — Governança comum do workspace

## Âmbito, autoridade e contexto

- O único mecanismo oficial de execução é o Chat do Codex Desktop no projeto unificado Gerit, `C:\git\Gerit`. Não criar ou reintroduzir frameworks de orquestração, supervisores externos ou agentes personalizados. O foco é entregar funcionalidades de negócio; infraestrutura só pode ser alterada mediante autorização humana explícita.
- O diretório pai não é um repositório Git. Não inicializar Git nele. `VianaHub.Global.Gerit.Api` e `VianaHub.Global.Gerit.Web` são repositórios independentes (históricos, branches, worktrees, CI, gates, PRs e releases). `Playwright` é apenas contexto documental de homologação, não repositório nem runner independente.
- Antes de agir, ler integralmente este documento, o AGENTS.md específico do repositório efetivamente trabalhado e o Playbook Gerit aplicável em `VianaHub.Global.Gerit.Web/docs/governance/workspace/GERIT_PLAYBOOK.md` (caminho canônico relativo a `C:\git\Gerit`), identificados no workspace. Em tarefas cross-repository, ler os dois específicos; para homologação visual, ler também `Playwright/AGENTS.md`. Registrar versões/hashes dos documentos utilizados. Não presumir que a descoberta automática do Codex inclui o diretório pai ou repositórios irmãos. Não procurar documentos fora do workspace sem autorização explícita. Se faltar uma instrução obrigatória, identificar a lacuna e impedir apenas a operação que dela depende.
- A governança comum define regras operacionais permanentes; os AGENTS.md específicos definem apenas requisitos técnicos do respectivo contexto. Requisitos técnicos não revogam a governança comum. O prompt delimita objetivo, tarefas, ambientes e autorizações; não cria exceções implícitas. Restrições da plataforma e permissões efetivas são sempre vinculativas. Em caso de conflito material, indicar a divergência e continuar as atividades independentes autorizadas.
- Não alterar AGENTS.md, Playbooks ou padrões oficiais de governança sem autorização humana explícita. As exceções operacionais históricas de Teams CRUD e Roles CRUD expiraram e não constituem autorizações vigentes. Comunicação em português (pt-BR no Web).

## Regra Zero — execução e segurança

- Utilizar o Windows Host original, autenticado e autorizado para as operações Gerit. Não iniciar trabalho num ambiente restrito como alternativa automática ao host. A execução em contexto restrito só é admitida quando expressamente autorizada e tecnicamente compatível, sem ampliar permissões. Se uma operação exige o host e ele não está disponível, reportar `HOST_EXECUTION_BLOCKED` para essa operação; continuar as atividades independentes executáveis no contexto autorizado.
- Perímetro de arquivos: `C:\git\Gerit`. Não procurar, enumerar, ler ou modificar arquivos externos sem autorização humana explícita. Não solicitar Full Access, administrador, elevação ou alteração de ACL; não usar Computer Control, Computer Use, automação genérica de desktop, controle de janelas, rato ou teclado do usuário. Não contornar controles de acesso, gates ou políticas da plataforma.
- Não criar cópias de repositórios ou worktrees temporárias para contornar bloqueios. Worktrees e branches existentes são preservadas; uma worktree de isolamento Git só pode ser criada quando autorizada para o trabalho, não como substituto de uma permissão ausente. Não alterar configurações globais do mantenedor.
- Não procurar, instalar, configurar, investigar ou executar Playwright MCP; usar exclusivamente os runners Playwright Test existentes para smoke visual. Não criar infraestrutura paralela de homologação.
- Nunca imprimir, copiar, gravar, anexar, commitar ou versionar segredos: passwords, tokens/JWT, cookies, chaves privadas, connection strings, variáveis sensíveis ou dados pessoais desnecessários; sanitizar logs, screenshots, traces, relatórios e evidências. Não renovar, extrair ou substituir credenciais funcionais sem necessidade e autorização.
- O único ambiente publicado existente é QA/HML; não existe ambiente de produção Gerit. Nome técnico legado como `production-vianahub` não altera a classificação funcional. Não alterar VPS, Cloudflare, Traefik, Docker, schema, GitHub Environments, secrets ou configuração de ambiente fora de escopo e autorização explícita; não realizar deploy manual sem autorização específica.
- Mutações funcionais de teste necessárias em QA/HML têm autorização permanente, independentemente da capability. Não pedir nova autorização funcional. Não substituir opt-ins técnicos, preflights, validação de destino/identidade/grants, isolamento tenant, propriedade de fixtures, manifests ou cleanup determinístico. Usar exclusivamente dados de teste da própria execução ou fixtures autorizadas, nunca dados reais compartilhados por inferência. Nunca executar mutações em produção. Uma tarefa que restrinja expressamente mutações prevalece nessa tarefa. Acesso direto ou mudança de dados/schema por SQL exige escopo e autorização específicos; o Web e seus smokes não acessam diretamente a base.

## Engenharia, autonomia e conclusão

- Analisar código vigente, contratos, modelo de dados, regras de negócio, autorização, dependências, logs e evidências pertinentes antes de propor ou implementar. Referenciar arquivos, símbolos, refs Git, comandos e resultados. Distinguir `FACT`, `HYPOTHESIS`, `GAP` e `NOT_VERIFIED`; não inventar endpoints, campos, regras, requisitos ou resultados. Código local não prova a versão efetivamente publicada.
- A API é a fonte de evidências dos contratos REST implementados e regras de negócio; o Web usa os contratos verificados. Regras de negócio pertencem à API/domínio; preservar integridade e segurança da persistência. Verificar arquitetura e escopo antes de mudar contratos. Em alterações transversais, analisar separadamente dependências, impacto e gates de cada repositório e coordenar a homologação Web se a jornada for afetada. Não duplicar runners, contratos ou configurações específicas entre repositórios.
- Prompts devem ser objetivos, com fase atual/próxima, objetivo, baseline/referências, escopo, restrições específicas, critérios e resultado esperado. Referenciar regras permanentes em vez de as repetir. Não inventar decisões funcionais/arquiteturais materiais; esclarecer somente as que não podem ser resolvidas nas fontes existentes. Reutilizar decisões e evidências válidas; não reabrir análise certificada sem mudança relevante.
- Diagnosticar causa raiz com evidência reproduzível antes de corrigir; não trabalhar por tentativa e erro nem repetir operações bloqueadas sem mudança nas condições. Não ampliar escopo por suposição.
- Executar autonomamente análise, implementação, testes, revisão técnica e de segurança, smoke, correções, commit, push, PR e acompanhamento de CI quando autorizados. Reservar a intervenção humana normal para decisões materiais não autorizadas, aprovações exigidas pela plataforma e revisão/merge. Não pedir autorização novamente para atividades já autorizadas.
- Corrigir, complementar ou recriar mecanismos existentes (opt-ins, runners, preflights, testes) quando indispensável à entrega e autorizado, preservando o objetivo de segurança de cada controle. Não criar infraestrutura paralela, alterar configuração por tentativa e erro ou eliminar controles. Fazer autorrevisão do diff, invariantes, autorização, tenant, dados, dependências e cleanup; após correção reexecutar gates afetados.
- Planejamento, inventário ou relatório parcial não são execução completa. Continuar enquanto existirem atividades pendentes tecnicamente viáveis dentro do escopo autorizado. Um critério pendente não é por si só bloqueio técnico. Resolver falhas recuperáveis; limitar impedimentos à parte afetada. Declarar conclusão somente com critérios de aceitação comprovados. Não inventar PASS nem reprovação; distinguir falha, pendência, não executado e não aplicável com fundamento.
- Bloqueio definitivo exige ação pendente específica, causa comprovada, evidência, alternativas autorizadas consideradas e intervenção mínima necessária. Em interrupção inevitável (contexto, quota, runtime, permissão), preservar o progresso, branch/diff, evidências e ponto exato de retomada. Não prometer execução ilimitada, contornar segurança, inventar reset de quota ou fazer sondagem contínua.

## Processo operacional Gerit — dez fases

O processo operacional é comum ao Gerit API e ao Gerit Web, respeitando as particularidades técnicas, funcionais e arquiteturais de cada aplicação.

### Regras de execução e continuidade

- Executar as fases na ordem e no ponto de continuidade aplicáveis. Tarefas isoladas realizam somente as fases necessárias ao escopo.
- Não criar processos adicionais de desenvolvimento, certificação ou orquestração, nem repetir fases comprovadas sem necessidade.
- Quando uma fase não for aplicável, registrar N/A com justificativa objetiva. Uma fase não aplicável não constitui impedimento à continuidade.
- Lotes de capabilities somente quando a compatibilidade de contratos, dependências, escopo, critérios de aceitação e capacidade de homologação estiver comprovada. Manter rastreabilidade individual e Quality Gates próprios.
- O Codex deve avançar autonomamente entre as fases aplicáveis e autorizadas, sem solicitar confirmações intermediárias para decisões técnicas dentro do escopo.
- Investigar e resolver impedimentos técnicos utilizando evidências verificáveis e os mecanismos existentes, respeitando a arquitetura, a segurança, as permissões e a governança vigente.
- Não interromper a execução por dificuldades intermediárias tecnicamente solucionáveis dentro do escopo autorizado.
- Não trabalhar por tentativa e erro. Fundamentar decisões em código, contratos, documentação, testes e evidências verificáveis, distinguindo fatos, hipóteses e lacunas.
- A intervenção humana fica reservada aos gates obrigatórios de revisão, aprovação e merge, às decisões que extrapolem o escopo autorizado e aos impedimentos efetivamente comprovados que não possam ser resolvidos autonomamente.
- Informar a fase atual, o progresso, as evidências relevantes, as pendências e a próxima fase aplicável.
- Não declarar PASS, conclusão ou certificação sem evidências suficientes do cumprimento dos critérios obrigatórios.
- Uma nova sessão deve retomar o trabalho a partir do último estado comprovado, preservando as entregas anteriores e evitando reiniciar desnecessariamente o processo.

### 1. Análise técnica e funcional

- Identificar a capability, os requisitos funcionais e não funcionais, o contexto de negócio e o escopo autorizado.
- Analisar contratos REST, modelo de dados, regras de negócio, validações, autorização, isolamento de tenant, dependências e integrações aplicáveis.
- Identificar a implementação existente na API e no Web, conforme o escopo.
- Verificar as evidências da versão efetivamente servida em QA/HML quando relevante.
- Identificar impactos técnicos, funcionais, arquiteturais, de segurança e de persistência.
- Registrar riscos, dependências, lacunas e incompatibilidades comprovadas.
- Não iniciar o desenvolvimento enquanto existirem ambiguidades materiais que comprometam a implementação.

### 2. Definição da implementação

- Definir os requisitos, o escopo, a abordagem técnica, as dependências, os impactos e os critérios de aceitação.
- Identificar componentes, serviços, contratos e mecanismos existentes que possam ser reutilizados.
- Quando houver impacto Web, identificar os componentes oficiais e os padrões do Design System Gerit aplicáveis.
- Definir os testes, Quality Gates e mecanismos de homologação necessários.
- Considerar compatibilidade, segurança, integridade de dados, regressões e estratégia de rollback quando aplicável.
- Preservar a arquitetura existente e evitar abstrações, dependências ou complexidade desnecessárias.
- Eliminar ambiguidades materiais antes de iniciar o desenvolvimento.
- Avançar autonomamente quando a implementação estiver suficientemente fundamentada e dentro do escopo autorizado.

### 3. Desenvolvimento

- Executar o desenvolvimento em branch isolada autorizada, baseada na referência Git adequada e atualizada.
- Respeitar a arquitetura existente, os AGENTS.md aplicáveis e o Playbook Gerit vigente.
- Implementar os requisitos e critérios de aceitação definidos na fase anterior.
- Preservar contratos, segurança, autorização, isolamento de tenant, integridade de dados e trabalho preexistente.
- Quando houver impacto Web, utilizar os componentes oficiais e os padrões do Design System Gerit.
- Implementar ou atualizar os testes necessários conforme o impacto da alteração.
- Não ampliar o escopo sem fundamentação e autorização quando necessária.
- Não criar infraestrutura, mecanismos de orquestração ou frameworks adicionais sem necessidade comprovada e autorização aplicável.

### 4. Quality Gates

- Executar os Quality Gates obrigatórios e aplicáveis de cada repositório, utilizando os mecanismos existentes.
- Incluir testes unitários, testes de integração, testes de regressão, análise estática, build, segurança, lint e typecheck, conforme o impacto e a tecnologia.
- Na API, validar adicionalmente persistência, integridade referencial, transações, autorização e isolamento de tenant quando afetados.
- No Web, validar adicionalmente contratos, componentes, comportamento, acessibilidade e conformidade técnica com o Design System quando afetados.
- Investigar e corrigir autonomamente as falhas relacionadas com o escopo autorizado.
- Não desativar, enfraquecer, ignorar ou contornar Quality Gates para obter aprovação.
- Registrar os comandos executados, resultados e SHA efetivamente avaliado.
- Não avançar enquanto existirem falhas obrigatórias relacionadas com a entrega.
- Quality Gates aprovados não substituem a homologação funcional nem a homologação visual.

### 5. Homologação funcional

- Homologar os contratos, requisitos, regras de negócio e jornadas afetadas utilizando os mecanismos oficiais existentes.
- Validar cenários positivos, negativos, limites, permissões, autorização, isolamento de tenant e tratamento de erros, conforme aplicável.
- Na API, validar o comportamento efetivo dos endpoints, serviços e operações de persistência afetados.
- No Web, validar as jornadas funcionais, integração com a API, formulários, operações, validações, estados e respostas efetivas.
- Realizar homologação em QA/HML quando aplicável, utilizando a versão correspondente ao escopo avaliado.
- Garantir que as evidências correspondam à versão efetivamente homologada. Não atribuir à implementação candidata resultados obtidos exclusivamente sobre uma versão anterior.
- Executar as mutações necessárias em QA/HML conforme a autorização funcional vigente, respeitando os preflights, opt-ins técnicos e mecanismos de cleanup determinístico existentes.
- Registrar os cenários executados, resultados, evidências e limitações.
- Não considerar testes automatizados aprovados como substituição da homologação funcional exigida.
- Não declarar homologação funcional concluída enquanto existirem critérios obrigatórios sem comprovação.

### 6. Homologação visual

- Aplicável exclusivamente ao Gerit Web quando houver impacto em interfaces, componentes visuais ou jornadas de utilizador.
- Quando não aplicável, registrar N/A com justificativa objetiva e avançar para a próxima fase.
- Executar smoke E2E visual através do Playwright Test, utilizando os runners e mecanismos oficiais existentes.
- Executar no Windows Host autorizado, utilizando Chromium em modo headed, janela maximizada, cursor visível e slow motion.
- Realizar autenticação real pela interface e navegação pelas jornadas efetivamente afetadas.
- Validar listagens, pesquisas, filtros, ordenação, paginação, formulários, ações, mensagens e estados aplicáveis.
- Validar aderência ao Design System Gerit, incluindo utilização dos componentes oficiais, tokens, espaçamentos, tipografia, alinhamentos e comportamento visual.
- Validar os temas light e dark, responsividade desktop, tablet e mobile, internacionalização, acessibilidade, hover, foco e navegação por teclado, conforme o impacto e os critérios aplicáveis.
- Validar estados de carregamento, vazio, sucesso, erro e indisponibilidade quando pertinentes.
- Respeitar os preflights, opt-ins técnicos, autorização funcional, ambiente QA/HML e cleanup determinístico previstos na governança.
- Recolher evidências visuais e resultados verificáveis dos cenários executados.
- Não substituir a homologação visual obrigatória por análise estática, testes unitários, execução exclusivamente headless ou capturas isoladas sem validação das jornadas.
- Não utilizar Computer Control como substituição dos mecanismos oficiais de homologação visual.
- Não declarar homologação visual concluída enquanto existirem critérios obrigatórios sem comprovação.

### 7. Integração em develop

- Confirmar o repositório, branch base, branch de trabalho, HEAD, working tree e escopo autorizado.
- Revisar o diff efetivo, os ficheiros alterados, os contratos, os riscos, as regressões e os critérios de aceitação.
- Confirmar a aprovação dos Quality Gates e homologações aplicáveis. Quando uma validação depender da publicação oficial, registrar previamente essa dependência e executá-la na fase de release, sem declarar antecipadamente a sua aprovação.
- Executar stage explícito exclusivamente dos ficheiros pertencentes ao escopo autorizado.
- Criar o commit e publicar a branch de trabalho através dos mecanismos Git/GitHub autorizados.
- Criar o Pull Request da branch de trabalho para develop.
- Acompanhar todos os checks obrigatórios, findings, comentários e review threads aplicáveis ao SHA atual do Pull Request.
- Investigar e corrigir autonomamente as pendências técnicas relacionadas com o escopo.
- Reexecutar as validações impactadas após correções e confirmar os resultados no novo SHA.
- Confirmar o estado de mergeability, as proteções aplicáveis e a ausência de impedimentos acionáveis.
- Disponibilizar o Pull Request para revisão, aprovação e merge humano.
- Não executar merge automaticamente.

### 8. Release em main

- Após o merge humano em develop, confirmar o estado efetivo da integração.
- Validar as referências Git, ancestralidade, diff, escopo e compatibilidade das alterações destinadas ao release.
- Criar o Pull Request de develop para main.
- Acompanhar os checks obrigatórios, findings, comentários e review threads aplicáveis ao SHA atual.
- Resolver autonomamente impedimentos técnicos dentro do escopo autorizado, através do fluxo de integração protegido, sem efetuar alterações diretas em main.
- Disponibilizar o Pull Request para revisão, aprovação e merge humano.
- Após o merge humano, acompanhar o workflow oficial de build, publicação e deploy.
- Confirmar os resultados dos workflows, versão publicada, SHA e digest quando disponíveis.
- Validar o comportamento efetivo da versão publicada em QA/HML e completar as homologações ou validações que dependam dessa publicação.
- Registrar as evidências pós-publicação e eventuais pendências.
- Não considerar a aprovação do Pull Request como comprovação de publicação bem-sucedida.
- O ambiente operacional Gerit é exclusivamente QA/HML. Nomes técnicos de workflows, GitHub Environments ou configurações históricas não alteram essa classificação.
- Não executar merge ou deploy manual automaticamente.

### 9. Sincronização e consolidação

- Após a publicação e validação bem-sucedidas, sincronizar main para develop através do processo Git protegido existente.
- Criar e acompanhar o Pull Request de sincronização quando aplicável, disponibilizando-o para merge humano.
- Confirmar ancestralidade, merge-base, referências Git, árvores e diff entre main e develop.
- Garantir que eventuais divergências estejam identificadas, justificadas e devidamente tratadas.
- Confirmar a integridade da versão publicada, dos repositórios e das alterações entregues.
- Consolidar as evidências de desenvolvimento, Quality Gates, homologações, integração, release e sincronização.
- Identificar e registrar eventuais pendências, riscos e limitações remanescentes.
- Atualizar o roadmap e os registros de acompanhamento pelo mecanismo existente, refletindo exclusivamente o estado efetivamente comprovado.
- Não declarar a entrega integralmente encerrada antes da execução do cleanup obrigatório aplicável.

### 10. Cleanup e encerramento final

- Executar a política Git vigente após a confirmação da integração, publicação, homologação e sincronização aplicáveis.
- Inventariar branches, worktrees, alterações locais e artefatos temporários relacionados com a entrega.
- Remover branches de trabalho locais e remotas comprovadamente integradas e elegíveis para eliminação, conforme a política Git vigente.
- Remover worktrees temporárias e artefatos descartáveis criados durante a execução, quando elegíveis.
- Preservar integralmente branches protegidas, alterações preexistentes, trabalho não integrado, evidências obrigatórias e artefatos necessários à continuidade.
- Não utilizar operações destrutivas ou forçadas para eliminar trabalho não integrado ou contornar impedimentos.
- Manter somente main e develop quando não existirem outras branches autorizadas ou trabalhos pendentes que devam ser preservados.
- Confirmar o estado final dos repositórios, branches, worktrees, referências Git e working trees.
- Consolidar o resultado final e atualizar o roadmap com o estado efetivo da entrega.
- Declarar a capability integralmente concluída somente quando todas as fases obrigatórias aplicáveis estiverem certificadas e o cleanup obrigatório estiver concluído.
- Quando existirem impedimentos reais ou validações obrigatórias pendentes, registrar objetivamente as evidências, o impacto e a próxima ação necessária, sem emitir certificação de conclusão indevida.

## Git, GitHub, quality gates e release

- Preflight conforme escopo: confirmar repositório físico, branch, HEAD, working tree, worktrees, contexto autorizado, acesso Git/GitHub e runners aplicáveis. Antes de criar branch ou integração remota, confirmar `gh auth status` e `git fetch origin` quando necessários e autorizados. Em análise read-only não executar fetch ou Git mutável não autorizado. Preservar trabalho alheio, não descartar nem sobrescrever alterações.
- Usar git, GitHub CLI (`gh`) ou API/conectores autorizados, nunca automação browser para GitHub. Executar no contexto autenticado autorizado; se escrita GitHub MCP for recusada por permissão, usar uma única vez a operação equivalente via gh autorizado, se permitido, e confirmar resultado. Não repetir chamadas sem mudança de condições. Se autenticação falhar, verificar identidade/contexto/executável do gh/configuração e diferenças entre ambientes sem exibir credenciais; acesso a arquivos externos exige autorização. O incidente histórico PR #530 (HTTP 401 no contexto isolado com LOCALAPPDATA diferente; autenticação válida no perfil Windows) é referência diagnóstica, não autorização para contornar controles.
- Features, correções e melhorias partem de origin/develop atualizado; branches feature/*, fix/* ou nome de trabalho autorizado (ex.: chore/* para governança). PR para develop. Hotfix real de ambiente publicado somente com autorização explícita: base main, hotfix/*, PR para main. Nunca commit/push direto para develop/main, force push, reset --hard, clean -fd, merge automático ou alteração de proteção. Git mutável somente na branch autorizada, fast-forward local seguro e cleanup autorizado.
- Executar gates próprios do repositório conforme impacto, workflows e políticas oficiais. Em mudança documental/estrutural, verificar critérios e gates aplicáveis; não desativar checks obrigatórios. Registrar comando, código de saída, resultado, SHA e evidência sanitizada. Reutilizar evidência somente se equivalência de conteúdo, ambiente e configuração estiver comprovada e a política oficial permitir; distinguir reutilização, reexecução e CI. Falha, skip obrigatório, pendência ou evidência de outro SHA não é PASS.
- Antes de disponibilizar PR: confirmar repositório, base, head, SHA exato, working tree, diff base...head, arquivos e escopo real. Revisar código/segurança e todos os checks obrigatórios aplicáveis ao SHA atual. Identificar workflows não acionados pelas regras de evento sem contorná-los. Rever findings relevantes, comentários e threads (inclusive resolvidas/obsoletas); não resolver artificialmente, ocultar findings nem confundir comentário com aprovação. Verificar remotamente URL/número, head/base, mergeabilidade e estado efetivo REST/GraphQL quando disponível, `reviewDecision`, aprovação exigida e proteção da branch. Mergeable isolado não certifica prontidão: exigir estado limpo CLEAN/clean e ausência de checks/reviews bloqueantes para declarar pronto para merge (aprovação humana pendente deve ser reportada como tal). Não duplicar PR. Entrega com integração termina com PR aberto e checks obrigatórios aprovados, aguardando revisão/merge humano; sem diff/integração, não criar PR artificial.
- Release e sincronização sempre por PR e merge humano, quando necessários. Confirmar main ancestral de develop e igualdade das árvores após sincronização esperada; não criar commits artificiais para forçar PR. Confirmar publicação oficial e versão servida (HTTP 200 isolado não comprova SHA). Merge/publicação não prova homologação não realizada.
- Cleanup obrigatório: após entrega, inventariar branches, HEADs, worktrees, alterações e PRs abertos; atualizar main/develop locais por fast-forward somente quando seguro e posicionar develop; manter apenas main/develop sincronizadas quando seguro. Autorização permanente para eliminar branches locais comprovadamente integradas, HEAD ancestral de origin/develop, sem commits exclusivos, sem necessidade para PR aberto e sem worktree ativa. Usar somente git branch -d, nunca -D. Não eliminar branches remotas, worktrees, dados, manifests ou evidências por inferência; remoção de worktree exige autorização específica e ausência comprovada de trabalho a perder. Preservar alterações e reportar cleanup parcial com causa quando necessário. Confirmar inventário final, HEADs local/remoto, working tree e integridade dos documentos. Não impor limpeza destrutiva.

## Homologação, roadmap e ferramentas

- Selecionar mecanismos e jornadas existentes conforme impacto. Não executar regressão visual integral sem impacto transversal comprovado. A API não duplica Playwright: coordena smoke Web quando afeta jornada visual. O Web aplica obrigatoriamente o Design System e as regras de suas próprias fixtures/contratos. O procedimento visual específico está no AGENTS.md do Playwright; consultar junto ao do Web antes de executar.
- CodeGraph é ferramenta auxiliar de navegação/análise; manter índices independentes API/Web e telemetria desativada. Não tratar como fonte normativa de contratos, regras de negócio ou publicação; não alterar sua infraestrutura sem autorização.
- Atualizar roadmap apenas no documento/mecanismo existente identificado; distinguir entregas publicadas de capabilities encerradas, conjunto prioritário de escopo completo. Até existir roadmap único aprovado, usar matriz/fila API e documentos de capabilities Web como evidências, sem lhes atribuir estado unificado. Interagir com board multi-repositório GitHub Project indicado pela API apenas quando solicitado e autorizado.

## Integridade e relatórios

A cópia operacional `C:\git\Gerit\AGENTS.md` e a cópia canônica versionada `VianaHub.Global.Gerit.Web/docs/governance/workspace/AGENTS.md` devem ser byte a byte idênticas (SHA-256). A atualização é manual, autorizada e sujeita a revisão; não criar sincronização automática. Comparar hashes antes de considerar as cópias equivalentes; se divergirem, reportar e corrigir somente com autorização. O diretório pai não possui histórico Git.

Cada relatório registra objetivo, escopo efetivo, processo atual/próximo, fatos, hipóteses, lacunas, comandos/exit codes/resultados, gates/evidências, estado Git e arquivos alterados, PR/CI/finding/threads/review/mergeability quando aplicável, riscos, impedimentos e cleanup. Confirmar preservação de AGENTS.md, configuração do mantenedor e trabalho preexistente, salvo alteração expressamente autorizada. Não declarar conformidade, homologação, release ou encerramento sem evidência. Manter estados transitórios e resultados no contexto da tarefa, não nestes arquivos permanentes.
