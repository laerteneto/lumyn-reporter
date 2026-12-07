# Lumyn — contexto para o Claude

Lumyn é um relatório de testes que quer superar o Allure: interface fácil para não técnicos e profundidade de
debug (passos, erros com código, screenshots, vídeos, traces, histórico, flaky). Visão completa, diferenciais e
roadmap: [PLAN.md](PLAN.md). Uso e desenvolvimento: [README.md](README.md).

## Como trabalhar com o usuário

- Conversar em **português (pt-BR)**. Código, comentários, READMEs dos pacotes e mensagens de commit em **inglês**.
- Mensagens de commit em **Conventional Commits** (`feat(scope): …`, `fix:`, `docs:`, `ci:`, `chore:`…), validadas
  pelo hook `commit-msg` e pelo CI. Escopos sugeridos: lumyn, cypress, playwright, report, schema, demo, ci, deps.
- Antes de entregar qualquer mudança, rodar `pnpm check` (tipos, ESLint, Prettier, Markdown, testes).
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

- **Fases 0 e 1 concluídas** (detalhes em PLAN.md › Progresso). **Próxima: Fase 2** — adaptadores
  `jest-lumyn-reporter` e `vitest-lumyn-reporter`, cada um com demo, `lumyn.expected.json` e job no CI.
  - Testes: `pnpm test` (Vitest, 29 testes: núcleo, plugin Cypress, reporter Playwright).
  - Demos verificados por `scripts/verify-report.mjs` contra `examples/*/lumyn.expected.json`:
    Cypress em Electron, Chrome, Edge, Firefox e WebKit; Playwright em Chromium, Firefox e WebKit.
  - CI (`.github/workflows/ci.yml`) verde no GitHub: quality gates, Conventional Commits, matriz de browsers e
    relatório mesclado como artefato.
- Depois (Fase 3): diferenciais (replay, histórico, flaky score…), imagens e tabela comparativa no README.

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
  `environment` (valores livres exibidos na seção Ambiente).
- `cy.lumynStep` usa o agrupamento do Command Log (`Cypress.log({ groupStart: true })` + `endGroup()`); o nível de
  cada comando vem de `groupLevel` no `log:added` e vira `depth` no passo.
- Categorias de falha (`categorizeFailure` no núcleo): erros de assert do Playwright sempre trazem
  "waiting for locator" no call log — isso sozinho não significa elemento ausente.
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
