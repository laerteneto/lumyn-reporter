# Lumyn — contexto para o Claude

Lumyn é um relatório de testes que quer superar o Allure: interface fácil para não técnicos e profundidade de
debug (passos, erros com código, screenshots, vídeos, traces, histórico, flaky). Visão completa, diferenciais e
roadmap: [PLAN.md](PLAN.md). Uso e desenvolvimento: [README.md](README.md).

## Como trabalhar com o usuário

- Conversar em **português (pt-BR)**. Código, comentários, READMEs dos pacotes e mensagens de commit em **inglês**.
- Mensagens de commit em **Conventional Commits** (`feat(scope): …`, `fix:`, `docs:`, `ci:`, `chore:`…), validadas
  pelo hook `commit-msg` e pelo CI. Escopos sugeridos: lumyn, cypress, playwright, report, schema, demo, ci, deps.
- **Textos para pessoas** (READMEs, documentação, templates, textos que o usuário pedir) não podem parecer escritos
  por IA: **nunca usar travessão "—"** (usar vírgula, dois-pontos, parênteses ou outra frase) e evitar rótulos em
  negrito em todo item, floreios do tipo "não é X, é Y", introduções/conclusões de enchimento e adjetivos de marketing.
- Antes de entregar qualquer mudança, rodar `pnpm check` (tipos, ESLint, Prettier, Markdown, testes).
- **Todo recurso visível para o usuário só está pronto com documentação** (README do pacote afetado e, se for
  configuração de CI, o guia de CI do `lumyn`). Ex.: o histórico documenta o padrão local, a opção `history.storage`,
  os exemplos de cache por provedor de CI e o aviso no CI, que aponta para essa documentação.
- **Commit, push ou publicação no npm só quando o usuário pedir.**
- O usuário define nomes e escopo; antes de mudar nomes de pacotes ou o roadmap, perguntar.

## Decisões já tomadas

- **Arquitetura igual à do Allure, num monorepo**: núcleo compartilhado + adaptador fino por framework.
  - `lumyn` (packages/lumyn): núcleo publicado — tipos, `ResultsWriter`, `writeReport`, interface HTML, CLI `lumyn`.
  - `cypress-lumyn-reporter` (packages/cypress) e `playwright-lumyn-reporter` (packages/playwright): adaptadores.
  - `@lumyn/schema` e `@lumyn/report` são privados e embutidos no `lumyn` no build.
  - Diferente do Allure, o adaptador gera o relatório sozinho no fim da execução.
- **Cypress: somente versão 16+.** Nada de compatibilidade com versões antigas.
- **Browsers a cobrir**: Chrome, Edge, Firefox, WebKit (Safari) e Electron — no Cypress e no Playwright.
- **Testes de unidade (Fase 2)**: adaptadores para Jest e Vitest, logo após a Fase 1. Nomes confirmados:
  `jest-lumyn-reporter` e `vitest-lumyn-reporter`.
- **Imagens no README**: o usuário quer screenshots/GIFs da interface no README. Combinado fazer perto do
  lançamento (Fase 3), quando a interface estiver estável — antes disso as imagens ficariam desatualizadas.
- **Tabela comparativa no README**: o usuário quer uma tabela bem simples com as grandes vantagens do Lumyn
  frente a concorrentes (Allure, Mochawesome, relatório HTML do Playwright, Cypress Cloud, ReportPortal…).
  Fazer junto com as imagens (Fase 3): só listar o que já estiver pronto e conferir cada recurso dos
  concorrentes nas fontes oficiais antes de publicar.
- **Bots do GitHub** (ver PLAN.md › Automação do repositório): feitos antes da Fase 3. O usuário quer **coisas
  simples**: Dependabot (`.github/dependabot.yml`, grupos, commits `chore(deps): …`, sem auto-merge) no lugar do
  Renovate; CodeQL (`.github/workflows/codeql.yml`), labeler por pacote e templates de issue/PR. A tag da imagem
  Docker do Playwright no `ci.yml` sobe à mão junto com o `@playwright/test`. No GitHub: alertas e atualizações de
  segurança do Dependabot e "Private vulnerability reporting".
  release-please (CHANGELOG, versões por pacote, publicação npm) fica para o lançamento.
- **JS e TS**: todo adaptador deve funcionar com projetos JavaScript e TypeScript (publicar JS compilado + `.d.ts`).
  Os demos misturam as duas de propósito: Cypress com support e `login.cy.ts` em TS e o resto em JS; Playwright
  com `login.spec.js` em JS (checado com `checkJs`) e o resto em TS.
- **Quality gates**: ESLint (flat config, typescript-eslint, react-hooks), Prettier, markdownlint-cli2, `tsc` em
  pacotes, testes e demos, Husky + lint-staged + commitlint. O CI roda tudo antes dos demos.
- **Interface**: um único HTML autocontido (abre via `file://`); idiomas EN (primeiro) e PT; tema claro/escuro;
  painel de detalhes do teste grande (ocupa quase a tela em telas estreitas); resumo encolhe ao abrir um teste.
- Repositório: pasta `lumyn-reporter`, GitHub <https://github.com/laerteneto/lumyn-reporter> (o nome da pasta/repo
  não muda os nomes dos pacotes npm).

## Estado atual

- **Fases 0, 1 e 2 concluídas; Fase 3 em andamento** (detalhes em PLAN.md › Progresso). Histórico local feito
  (`history.ts` no núcleo: `analyzeHistory`, `flakyScore`, `updateHistory`; opção `history` nos 4 adaptadores; CLI
  `--history`). **Decisão de armazenamento (PLAN.md › Histórico):** `local` (padrão) + `git` (recomendado: branch
  `lumyn-history` no próprio repo, qualquer provedor git/CI; `branch: 'gh-pages'` publica no Pages) + receitas para
  armazenamento próprio. Nome genérico `git` — nunca `gh-pages` como opção. Lumyn Server fora do roadmap; o usuário
  quer infraestrutura simples e o histórico de longo prazo é prioridade.
  Agrupamento de falhas feito (`grouping.ts`: assinatura = categoria + mensagem normalizada + `arquivo:linha`).
  Falta: armazenamento `git` do histórico, replay, Visão Executiva, README com imagens e tabela comparativa.
  - Adaptadores: Cypress, Playwright, Jest e Vitest. Testes: `pnpm test` (Vitest, 43 testes).
  - Demos verificados por `scripts/verify-report.mjs` contra `examples/*/lumyn.expected.json`: Cypress em Electron,
    Chrome, Edge, Firefox e WebKit; Playwright em Chromium, Firefox e WebKit; Jest; Vitest.
  - CI (`.github/workflows/ci.yml`): quality gates, Conventional Commits, matriz de browsers, demos de unidade e
    relatório mesclado de todos os frameworks como artefato.

## Armadilhas técnicas já descobertas

- **Cypress 16 fechou o canal interno do `cy.task`** (`run:privileged`). O support file envia os dados ao Node por
  XHR **síncrono** para um servidor HTTP local do plugin; a porta vai para o browser via `config.expose` /
  `Cypress.expose()` (não `Cypress.env`).
- **O Cypress registra no Command Log toda requisição `xhr`/`fetch`** — por isso só existe uma mensagem por
  tentativa (no `test:after:run`) e o support filtra passos cuja URL é a do coletor.
- Screenshots do Cypress são associadas à próxima mensagem `test:end` (a de falha é tirada antes do fim da tentativa).
- Nome do hook de cada passo: `Cypress.state('runnable')` com `type === 'hook'` no momento do `log:added`.
- Playwright 1.65: o título do passo é curto (`Click`); o alvo (locator/URL) vem em `step.subtitle`.
  Dispositivos (`devices[...]`) usam `defaultBrowserType`, não `browserName`.
- **Cypress no WebKit**: o Cypress não gera code frame nem stack com source map nos erros (limitação dele);
  o verificador aceita isso via `noCodeFrameBrowsers`.
- APIs públicas dos adaptadores: Cypress usa `cy.lumyn({...})` (severity, owner, description, issue, tms, links,
  parameters, epic, feature, story), `cy.lumynAttach(...)`, `cy.lumynStep(title, fn)` e `composeOn(on)`; Playwright
  usa `annotation` (mesmos campos; `parameter` como `nome=valor`), `testInfo.attach`, `test.step` e a fixture
  `playwright-lumyn-reporter/fixture` (anexo `lumyn-console` lido pelo reporter). Os dois aceitam a opção
  `environment` (valores livres exibidos na seção Ambiente). Jest e Vitest: `lumyn.meta / step / attach` importado
  de `jest-lumyn-reporter/api` / `vitest-lumyn-reporter/api` (Vitest também aceita `annotate`).
- `cy.lumynStep` usa o agrupamento do Command Log (`Cypress.log({ groupStart: true })` + `endGroup()`); o nível de
  cada comando vem de `groupLevel` no `log:added` e vira `depth` no passo.
- Categorias de falha (`categorizeFailure` no núcleo): erros de assert do Playwright sempre trazem
  "waiting for locator" no call log — isso sozinho não significa elemento ausente.
- **Jest**: os testes rodam em workers; a API (`jest-lumyn-reporter/api`) grava eventos JSONL numa pasta temporária
  (variável `LUMYN_JEST_RUNTIME_DIR`, definida no construtor do reporter) e registra um `beforeEach` que marca o
  início de cada tentativa. `retryReasons` só existe com `jest.retryTimes(n, { logErrorsBeforeRetry: true })`;
  flaky = passou com mais de uma execução (`invocations`). Com TypeScript 6, o `ts-jest` exige `rootDir` explícito.
- **Vitest 5**: reporter usa `onTestRunEnd` + `TestCase.attempts()/logs()/meta()/annotations()`; a API grava em
  `task.meta.lumyn` via `TestRunner.getCurrentTest()`. O reporter liga `includeTaskLocation`. Os horários do
  console são em ms inteiros: tentativas no mesmo ms ficam com o console na última.
- Passos da API registram início e fim como eventos separados (`step:start` / `step:end`) para manter a ordem real.
- Ao mesclar frameworks diferentes, specs com o mesmo caminho ficam separadas e ganham o framework como `project`.
- **Template do relatório**: o placeholder `__LUMYN_DATA__` deve aparecer uma única vez no HTML; o código da UI
  não pode conter essa string (detecta dados com `startsWith('{')`).

## Ambiente desta máquina

- pnpm 11: builds liberados via `allowBuilds` em `pnpm-workspace.yaml`.
- Bins de pacotes do workspace (`lumyn`) só são linkados se o `dist` existir na instalação: rodar `pnpm build`
  antes e, se faltar o bin, apagar o `node_modules` do exemplo e rodar `pnpm install` de novo.
- Hooks de um plugin local bloqueiam `python3 -c` / `node -e` inline: usar heredoc (`python3 - <<'EOF'`).
- `playwright-webkit` tem `allowBuilds: false` (o script de instalação baixaria o WebKit).
- **CI e WebKit**: os jobs do Playwright e o do Cypress · WebKit rodam na imagem `mcr.microsoft.com/playwright:vX-noble`
  (browsers e bibliotecas já instalados). Instalar com `apt` no runner chegou a levar 20 min em espelhos lentos.
  Ao atualizar o Playwright, mudar juntos: `@playwright/test`, `playwright-webkit` e a tag da imagem no `ci.yml`.
- Vitest resolve os pacotes do workspace pelo código-fonte (condição `source` no `exports` do `lumyn`).
- `.claude/launch.json` tem servidores para os relatórios dos demos (4173 Cypress, 4174 Playwright, 4175 mesclado)
  e a UI em dev (5173). O servidor Python faz cache: após regenerar, recarregar a página sem cache.

## Comandos

```bash
pnpm install && pnpm build
pnpm check               # tipos + ESLint + Prettier + Markdown + testes
pnpm demo:cypress        # examples/cypress-demo/lumyn-report/index.html
pnpm demo:playwright     # examples/playwright-demo/lumyn-report/index.html
pnpm demo:merged         # examples/merged-report/index.html
pnpm verify:demos
```
