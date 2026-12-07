# Lumyn — contexto para o Claude

Lumyn é um relatório de testes que quer superar o Allure: interface fácil para não técnicos e profundidade de
debug (passos, erros com código, screenshots, vídeos, traces, histórico, flaky). Visão completa, diferenciais e
roadmap: [PLAN.md](PLAN.md). Uso e desenvolvimento: [README.md](README.md).

## Como trabalhar com o usuário

- Conversar em **português (pt-BR)**. Código, comentários, READMEs dos pacotes e mensagens de commit em **inglês**.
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
- **Testes de unidade (Fase 2)**: adaptadores para Jest e Vitest, logo após a Fase 1. Nomes sugeridos
  `jest-lumyn-reporter` / `vitest-lumyn-reporter` — confirmar com o usuário antes de criar.
- **JS e TS**: todo adaptador deve funcionar com projetos JavaScript e TypeScript (publicar JS compilado + `.d.ts`;
  demos cobrindo as duas linguagens).
- **Interface**: um único HTML autocontido (abre via `file://`); idiomas EN (primeiro) e PT; tema claro/escuro;
  painel de detalhes do teste grande (ocupa quase a tela em telas estreitas); resumo encolhe ao abrir um teste.
- Repositório: pasta `lumyn-reporter`, GitHub https://github.com/laerteneto/lumyn-reporter (o nome da pasta/repo
  não muda os nomes dos pacotes npm).

## Estado atual

- **Fase 0 concluída**: núcleo + adaptadores Cypress e Playwright funcionando ponta a ponta.
  - Cypress demo verificado em Electron, Chrome, Edge e Firefox.
  - Playwright demo verificado em Chromium, Firefox e WebKit (Playwright 1.65.2, cujos browsers já estão no cache).
- Próximos passos (Fase 1 — ver PLAN.md):
  1. Testar o Cypress no WebKit (`experimentalWebKitSupport` + `playwright-webkit`).
  2. CI (GitHub Actions) com matriz de browsers rodando os dois demos.
  3. Testes automatizados do núcleo e dos adaptadores.
  4. Playwright: fixture opcional para capturar o console do browser (o reporter não tem acesso).
  5. Cypress: composição de listeners (o Cypress aceita só um handler por evento em `setupNodeEvents`).
  6. Paridade com o Allure: anexos customizados, gráficos, categorias de falha, etc.
- Depois (Fase 2): adaptadores Jest e Vitest; depois (Fase 3): diferenciais (replay, histórico, flaky score…).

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
- **Template do relatório**: o placeholder `__LUMYN_DATA__` deve aparecer uma única vez no HTML; o código da UI
  não pode conter essa string (detecta dados com `startsWith('{')`).

## Ambiente desta máquina

- pnpm 11: builds liberados via `allowBuilds` em `pnpm-workspace.yaml`.
- Bins de pacotes do workspace (`lumyn`) só são linkados se o `dist` existir na instalação: rodar `pnpm build`
  antes e, se faltar o bin, apagar o `node_modules` do exemplo e rodar `pnpm install` de novo.
- Hooks de um plugin local bloqueiam `python3 -c` / `node -e` inline: usar heredoc (`python3 - <<'EOF'`).
- `.claude/launch.json` tem servidores para ver os relatórios dos demos (portas 4173 e 4174) e a UI em dev (5173).

## Comandos

```bash
pnpm install && pnpm build
pnpm demo:cypress        # examples/cypress-demo/lumyn-report/index.html
pnpm demo:playwright     # examples/playwright-demo/lumyn-report/index.html
pnpm typecheck
```
