# Lumyn Reporter — Plano do produto

> Marca: **Lumyn** ("ilumina por que o teste falhou") · Pacotes npm: `lumyn` (núcleo),
> `cypress-lumyn-reporter` e `playwright-lumyn-reporter` (adaptadores)

## Posicionamento

O Allure é forte por ser agnóstico de framework — e essa é a fraqueza: trata o Cypress como "mais um adapter".
O Allure 3 (TypeScript) já removeu Java e trouxe arquivo de histórico, então competir só em "instalar fácil" não basta.

**Lumyn = o reporter que entende cada framework por dentro e que qualquer pessoa do time consegue ler.**

Arquitetura igual à do Allure: **um núcleo compartilhado** (formato, relatório, interface, CLI) e **um adaptador
fino por framework**. Diferente do Allure, o adaptador já gera o relatório no fim da execução (sem passo extra).

| Ponto fraco do Allure                       | Resposta do Lumyn                                                                               |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Na falha: stack trace, print e talvez vídeo | **Replay da falha** (DOM navegável por comando, tipo Test Replay do Cypress Cloud — que é pago) |
| Flaky = "passou no retry"                   | **Motor de flakiness**: score, tendência, causa provável, quarentena                            |
| Erros iguais espalhados em vários testes    | **Agrupamento de falhas** por assinatura de erro                                                |
| Interface para técnicos                     | **Dois modos**: Visão Executiva e Visão Debug                                                   |
| Comparar execuções é trabalhoso             | **Diff entre execuções**: novas falhas, corrigidas, persistentes, mais lentas                   |
| Rede/console fora ou como anexo solto       | **Rede, console e erros do app** sincronizados na linha do tempo                                |
| Pouca ajuda no "por que é flaky?"           | **Detector de más práticas** (`cy.wait(ms)`, seletores frágeis, asserts no limite do timeout)   |

## Funcionalidades diferenciais

### Debug profundo

1. Time-travel replay (rrweb no AUT, padrão: guarda só nas falhas)
2. Linha do tempo unificada: comandos, rede, console, exceções, screenshots, vídeo
3. "Por que falhou?" automático por heurísticas (sem IA)
4. Análise com IA opcional (chave do usuário, desligada por padrão)
5. Diff de assert legível (estrutural para objetos/JSON)

### Flaky tests

6. Flaky score por teste baseado em histórico
7. Classificação da causa provável (timing, ordem, dado compartilhado, rede, ambiente)
8. Quarentena via `lumyn.quarantine.json`
9. Ranking "Top 10 que mais custam" (tempo de CI desperdiçado)

### Histórico sem dor

10. Histórico de longo prazo **sem infraestrutura própria**: um arquivo JSON (formato aberto), e o time escolhe onde
    guardá-lo. **Decisão (dez/2026)**, substitui "só local + cache":
    - **`storage: 'local'` (padrão, sem configuração):** `.lumyn/history.json` na pasta do projeto — funciona na hora.
      No CI pode ser mantido com o cache do CI, mas o cache expira (GitHub: 7 dias sem uso): opção rápida, não de longo
      prazo.
    - **`storage: 'git'` (recomendado para times / longo prazo):** o histórico fica numa branch do próprio repositório
      (padrão `lumyn-history`, nome configurável), um arquivo por branch de código. Permanente, grátis, funciona em
      qualquer provedor git (GitHub, GitLab, Bitbucket, Azure Repos…) e qualquer CI (GitHub Actions, Jenkins, GitLab
      CI, Bitbucket Pipelines…), desde que o CI possa fazer push. Mais execuções por padrão (100–200 por branch),
      limpeza de branches sem execução há N dias (configurável), nova tentativa em conflito de push e nunca derrubar a
      execução dos testes se a gravação falhar (só avisar). Bônus: com `branch: 'gh-pages'` + GitHub Pages (ou GitLab
      Pages), o relatório fica publicado num link fixo.
    - **Armazenamento próprio (S3, Azure Blob, servidor de arquivos…):** sem integração no código — receita na
      documentação: baixar o arquivo antes dos testes e enviar depois (`history.path`).
    - **Documentação:** permissão de push no CI com exemplo por provedor (GitHub, GitLab, Bitbucket, Jenkins),
      publicação opcional no Pages e receitas de armazenamento próprio.
    - **Aviso no CI:** se o Lumyn detectar um CI sem armazenamento configurado, avisa que o histórico não vai
      sobreviver entre execuções e aponta a documentação.
    - **Documentação obrigatória na entrega:** seção "History" no README do `lumyn` (padrão, `history.storage`,
      exemplos de cache em GitHub Actions, GitLab, CircleCI, Azure DevOps e Jenkins, limitações do cache) e a opção na
      tabela de cada adaptador.
11. Tendências: taxa de sucesso, regressão de duração, testes novos/removidos

### Não técnicos

12. Visão Executiva: semáforo "Pronto para release", health score 0–100, falhas por funcionalidade de negócio
13. Quality gates configuráveis (também definem o exit code no CI)
14. Exportar PDF / resumo
15. Interface pt-BR / en, tema claro/escuro

### Colaboração

16. Comentário automático no PR (GitHub/GitLab)
17. Notificações Slack / Teams / Discord
18. Triagem de falhas (produto / teste / ambiente) + link para Jira/GitHub
19. Deep links para teste, passo e momento do replay

### Experiência

20. Um único HTML autocontido (abre com duplo clique, `file://`)
21. Busca e atalhos de teclado (`/`, `j`/`k`, `f`)
22. `npx lumyn init` configura tudo
23. Integrações: cypress-axe, cucumber/Gherkin, visual testing

## Arquitetura

```text
packages/
  lumyn/       lumyn                      Núcleo publicado: API (ResultsWriter, writeReport…), tipos, interface HTML, CLI `lumyn`
  cypress/     cypress-lumyn-reporter     Adaptador Cypress 16+: plugin (Node) + support (browser)
  playwright/  playwright-lumyn-reporter  Adaptador Playwright: Reporter API
  schema/      @lumyn/schema (privado)    Tipos do formato de resultados, embutidos no `lumyn`
  report/      @lumyn/report (privado)    UI React + Vite → um único index.html, embutido no `lumyn`
examples/
  shop-app/          App de demonstração compartilhado
  cypress-demo/      Demo Cypress
  playwright-demo/   Demo Playwright (Chromium, Firefox, WebKit)
```

- **Formato único em disco** (`spec-*.json`, `run-*.json`, `attachments/`) para todos os adaptadores, gravado
  pelo `ResultsWriter` do núcleo. Execuções paralelas e de frameworks diferentes podem ser mescladas.
- **Cypress — browser** (support file): Command Log (`log:added`/`log:changed`), `test:before:run`/`test:after:run`,
  `console.error`/`warn` do AUT, `uncaught:exception`; envia ao Node via servidor HTTP local do plugin
  (o canal do `cy.task` é fechado no Cypress 16).
- **Cypress — Node** (plugin): associa screenshots (`after:screenshot`), grava um JSON por spec em `after:spec`
  e gera o relatório em `after:run`.
- **Playwright** (reporter): `onTestEnd` por tentativa (passos com hooks e `test.step`, erro com code frame,
  screenshots, vídeo, trace); `onEnd` agrupa por arquivo + projeto e gera o relatório.
- **Novos frameworks** (Jest, Vitest, WebdriverIO…): só um adaptador fino usando a API do `lumyn`.
- **Jest / Vitest** (testes de unidade): reporter nativo de cada framework (`reporters: [...]`); sem browser, então
  sem screenshots/vídeos — a interface já esconde seções vazias. Passos opcionais via uma API `lumyn.step('…')`.

## Roadmap

| Fase                                 | Entrega                                                                                                                                                                  | Objetivo                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| **0. Fundação**                      | Núcleo `lumyn`, adaptadores Cypress e Playwright, HTML único com testes, status, erro, passos, screenshots, vídeos, traces                                               | Ponta a ponta funcionando                    |
| **1. Base sólida + paridade Allure** | CI com matriz de browsers, testes automatizados, Cypress no WebKit, anexos, tags, filtros, gráficos, merge de execuções paralelas                                        | Nada básico faltando, sem regressões         |
| **2. Testes de unidade**             | Adaptadores `jest-lumyn-reporter` e `vitest-lumyn-reporter`, API opcional `lumyn.step()`                                                                                 | Cobrir também unidade/integração, em JS e TS |
| **3. Diferenciais**                  | Replay rrweb, timeline com rede/console, histórico, flaky score, clustering, Visão Executiva, README com imagens/GIFs da interface e tabela comparativa com concorrentes | O "uau" do lançamento                        |
| **4. Time**                          | Comentário no PR, notificações, quality gates, triagem, quarentena                                                                                                       | Uso diário no CI                             |
| **5. Plataforma**                    | Mais adaptadores (WebdriverIO…)                                                                                                                                          | Escala                                       |

Lançamento público recomendado ao fim da Fase 3.

### Automação do repositório (bots do GitHub)

- **Feito (antes da Fase 3):** Dependabot para atualizar dependências (escolhido no lugar do Renovate por ser mais
  simples: nativo do GitHub, um arquivo só, sem app para instalar) — PRs semanais validados pelo CI, grupos
  (Playwright, lint, minor/patch, actions) e correções de segurança na hora. Sem auto-merge: o merge é um clique. A
  tag da imagem Docker do Playwright no `ci.yml` é atualizada à mão (o CI falha se ficar para trás). Alertas de
  segurança (Dependabot alerts) e CodeQL. Templates de issue/PR e labeler por pacote.
- **No lançamento (fim da Fase 3):** release-please — usa os Conventional Commits para manter um PR de release com
  CHANGELOG e versões por pacote; ao aprovar, cria tag, GitHub Release e publica no npm.

### Progresso

- **Fase 0 — concluída.**
- **Fase 1 — concluída.** Feito: testes automatizados (Vitest), CI com matriz de browsers + verificação dos
  relatórios + relatório mesclado, Cypress no WebKit, `composeOn` (vários listeners por evento no Cypress),
  metadados (severidade, responsável, descrição, links de issue/TMS), anexos customizados, console do browser no
  Playwright (fixture), categorias de falha ("Por que falhou"), filtros (tag, severidade, browser, motivo),
  gráficos (motivos, mais lentos, por tag, duração por spec), mescla de várias pastas/frameworks, quality gates
  (ESLint, Prettier, markdownlint, TypeScript em testes e demos, Husky, lint-staged, Conventional Commits) e demos
  misturando JavaScript e TypeScript.
  CI verde no GitHub, parâmetros de testes data-driven, épico › funcionalidade › história (como o "Behaviors" do
  Allure) com resultados e filtro por funcionalidade, passos customizados no Cypress (`cy.lumynStep`, também
  agrupados no Command Log), informações de ambiente customizadas, detecção de 8 provedores de CI e guia de uso
  por provedor (incluindo a restrição de CSP do Jenkins).
- **Fase 2 — concluída.** Adaptadores `jest-lumyn-reporter` (Jest 29+) e `vitest-lumyn-reporter` (Vitest 5+) com
  tentativas/retries e flaky, erros com trecho de código gerado a partir do arquivo-fonte, diff colorido, console
  (Vitest), API opcional `lumyn.meta / step / attach` comum aos dois, demos em JS e TS, testes e jobs no CI. O núcleo
  ganhou `codeFrameFromSource`, `createRuntimeApi` e a separação de specs de frameworks diferentes ao mesclar.
- **Fase 3 — em andamento.** Feito: histórico entre execuções com armazenamento local padrão (`.lumyn/history.json`,
  20 execuções), "desde a última execução" (falhas novas, corrigidos, continuam falhando, novos, removidos), tendência
  da taxa de sucesso, flaky score (retentativa ou resultado que vai e volta; uma correção ou regressão isolada não
  conta), testes que ficaram mais lentos, filtro por mudança, aviso no CI e documentação (incluindo cache no CI).
  Agrupamento de falhas com a mesma causa (tipo de falha + mensagem normalizada + linha do código), com seção no
  resumo e filtro. Falta: armazenamento `git` do histórico (e receitas de armazenamento próprio), replay, Visão
  Executiva, README com imagens e tabela comparativa.
- **Fora do roadmap (dez/2026): Lumyn Server.** O projeto fica sem infraestrutura própria: relatório estático +
  histórico em arquivo de formato aberto. Um painel de vários projetos pode ser construído no futuro sobre esses
  arquivos, se houver demanda real.

## Compatibilidade

- **Cypress:** somente a partir da **versão 16** (não há suporte a versões anteriores).
- **Browsers (matriz de testes no CI):** Chrome, Edge, Firefox e **WebKit** (motor do Safari, via
  `experimentalWebKitSupport` do Cypress + `playwright-webkit`). Electron (padrão do Cypress) também é coberto.
- **Frameworks:** Cypress 16+, Playwright 1.40+; Jest e Vitest na Fase 2.
- **JavaScript e TypeScript:** os adaptadores são publicados compilados (JS) com tipos (`.d.ts`). Quem transpila
  os testes `.ts` é o próprio framework, então o relatório é o mesmo nos dois casos.
- **Node:** 18+.

## Riscos

- Tamanho do relatório (replay/vídeo) → "grava sempre, guarda só nas falhas" + compressão
- Overhead da coleta < ~5% do tempo de execução — medir desde a Fase 0
- WebKit no Cypress ainda é experimental: tratar diferenças sem quebrar o relatório (confirmado: sem code frame e
  sem stack com source map nos erros; o resto do relatório funciona)
- Cypress aceita um só handler por evento em `setupNodeEvents` → documentar e oferecer composição
- Playwright: o reporter não vê o console do browser → fixture opcional para capturá-lo
