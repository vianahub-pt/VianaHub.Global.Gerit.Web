# Design System global — Gerit Web

## Fonte de verdade

`app/globals.css` é a fonte central dos tokens de cor, com valores Light em `:root` e valores Dark em `.dark`. `tailwind.config.js` expõe esses tokens como utilities semânticas; não defina cores de interface em componentes, estilos inline, utilities arbitrárias ou paletas locais.

Mapeie tokens HSL com `hslToken("nome-do-token")`, que produz `hsl(var(--nome-do-token) / <alpha-value>)`. Isso mantém a utility sem modificador (`bg-primary`) e permite opacidades (`bg-primary/18`) sem duplicar cores. Ao criar um token, defina-o nos dois temas, mapeie-o no Tailwind, valide o CSS compilado e acrescente cobertura de Light/Dark, opacidade e contraste.

A escala de opacidade estende os valores não padrão usados pela interface: 14, 18, 55, 72 e 88. Os valores padrão do Tailwind continuam disponíveis.

Componentes de UI devem estar incluídos em `content` no Tailwind. O scanner de cores examina os diretórios de apresentação existentes, incluindo `components`, `hooks` e `lib`, e não deve ser ampliado para artefactos gerados ou dependências.

## Cores semânticas e scrims

Use tokens conforme a intenção: `primary`, `success`, `warning`, `info`, `destructive`, estados `*-soft`, superfícies, bordas, texto e foco. Um overlay modal usa o token central `scrim` com intensidade declarada pelo consumidor, por exemplo `bg-scrim/50` ou `bg-scrim/80`. O token é preto nos temas Light e Dark para continuar a atenuar o conteúdo em ambos.

Não substituir scrims por `background`, `primary`, `card` ou `muted`. Não alterar intensidade modal sem validação visual.

## Auditoria e ativos de marca

Executar `node scripts/design-system/audit-colors.mjs`. O gate de estilo exige zero violações fora das fontes centrais. O relatório mantém visíveis os valores de SVG classificados como `static-brand-artwork-color`, mas eles não são findings de estilo migráveis; aguardam uma política específica para ativos de marca. A lista `clockfy` é proibida.

O teste `tests/shared/color-token-audit.test.mjs` mantém cobertura positiva e negativa do scanner e exige tolerância zero. `tests/shared/design-system-css.test.mjs` compila utilities com o Tailwind instalado e verifica cobertura de conteúdo, tokens com e sem alfa, scrims e resolução das variáveis de tema.

## Elevação e validação visual

Os tokens `elevation-*` representam superfícies e bordas, enquanto utilities genéricas `shadow-*` ainda definem níveis visuais usados por diferentes componentes. Não mapear sombras para níveis de elevação sem uma revisão visual específica; a consistência de intensidade e a futura semântica de sombras permanecem itens para essa revisão.

A revisão visual desta fundação continua separada dos testes de compilação CSS. Na execução que introduziu os scrims, a validação visual headed não pôde ser realizada porque o checkout não tinha configuração E2E local (`.env.e2e.local`) nem build E2E (`.next-e2e`). A homologação visual atual e a correção da fidelidade das capturas estão registradas em [Gerit Design System — homologação visual de 2026-12-02](design-system-visual-homologation-2026-12-02.md). O resultado #165 permanece apenas como baseline histórico; as capturas #166-R usam dados sintéticos e verificam a persistência Dark de UserPreferences.
