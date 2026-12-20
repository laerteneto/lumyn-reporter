import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { formatWait, hintText, practiceText, type LumynFailureHint, type LumynPractice } from '@lumyn/schema';
import { setDurationLocale } from './utils';

type HintText = (hint: LumynFailureHint) => { cause: string; fix: string };
type PracticeText = (practice: LumynPractice) => { issue: string; fix: string };

const ptList = (items: string[] = []) =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
const ptSeen = (evidence?: string) => (evidence ? ` (${evidence})` : '');

/** The pre-analysis texts in Portuguese. The English ones are `hintText` in `@lumyn/schema`, shared with failures.md. */
const ptHint: HintText = (hint) => {
  const { evidence, count = 0 } = hint;
  switch (hint.rule) {
    case 'app-exception':
      return {
        cause: `A aplicação lançou um erro não tratado${ptSeen(evidence)}. A página quebrou e o teste falhou por causa disso.`,
        fix: 'Corrija esse erro no código da aplicação (o stack trace está logo abaixo da mensagem de erro). Se o erro é esperado, trate-o na aplicação.',
      };
    case 'server-error':
      return {
        cause: `O servidor respondeu com erro antes de o teste falhar${ptSeen(evidence)}. O problema provavelmente está no backend ou nos dados dele.`,
        fix: 'Veja os logs do servidor no horário da execução. Se o teste precisa de algum dado, confira se ele existe nesse ambiente.',
      };
    case 'unauthorized':
      return {
        cause: `Uma requisição foi recusada por falta de permissão${ptSeen(evidence)}.`,
        fix: 'Confira se o teste faz login antes deste passo, se a sessão ou o token não expirou e se o usuário de teste tem a permissão necessária.',
      };
    case 'request-failed':
      return {
        cause: `Uma requisição não conseguiu ser concluída${ptSeen(evidence)}.`,
        fix: 'Confira se a aplicação e a API estão no ar e acessíveis de onde os testes rodam (URL, porta, proxy, CORS). Se o teste monta a URL, confira-a também.',
      };
    case 'element-covered':
      return {
        cause:
          'O elemento estava lá, mas outro elemento estava por cima dele: um modal, um aviso de cookies, uma camada de carregamento ou um cabeçalho fixo.',
        fix: 'Feche o elemento que está por cima, ou espere ele sumir, antes da ação. Evite forçar o clique: isso esconde um problema que um usuário real teria.',
      };
    case 'element-multiple':
      return {
        cause: `O seletor encontrou mais de um elemento${ptSeen(evidence)}, então o teste não soube qual usar.`,
        fix: 'Deixe o seletor único: um atributo próprio como data-testid, um papel (role) com o nome, ou uma busca dentro de um elemento pai.',
      };
    case 'element-detached':
      return {
        cause:
          'O elemento foi substituído enquanto o teste o usava: a página o desenhou de novo entre encontrá-lo e agir sobre ele.',
        fix: 'Busque o elemento de novo logo antes da ação e, antes disso, espere terminar o que atualiza a página (uma requisição, um carregamento).',
      };
    case 'element-disabled':
      return {
        cause: 'O elemento foi encontrado, mas estava desabilitado quando o teste tentou usá-lo.',
        fix: 'Espere até ele ficar habilitado, ou veja o que o habilita: um campo obrigatório, um valor que carrega depois, um passo anterior que não fez o que o teste esperava.',
      };
    case 'element-hidden':
      return {
        cause:
          'O elemento existe na página, mas não estava visível quando o teste precisou dele (oculto, recolhido, fora da tela ou sem tamanho).',
        fix: 'Mostre-o antes (abra o menu, a aba ou a seção onde ele fica) ou espere a animação ou o carregamento que o deixa visível.',
      };
    case 'console-error':
      return {
        cause: `Um erro foi registrado no console antes de o teste falhar${ptSeen(evidence)}. A falha provavelmente vem dele.`,
        fix: 'Comece por esse erro: ele costuma apontar o problema real, como uma requisição que falhou ou um código quebrado.',
      };
    case 'element-after-navigation':
      return {
        cause: `O elemento não foi encontrado logo depois de a página mudar${ptSeen(evidence)}. O teste pode ter procurado por ele antes de a nova página terminar de carregar.`,
        fix: 'Antes de procurar o elemento, espere algo que mostre que a nova página está pronta (um título, uma requisição, a URL) em vez de um tempo fixo. Se o screenshot mostra que o elemento nunca aparece, confira o seletor.',
      };
    case 'element-missing':
      return {
        cause: `O elemento não foi encontrado${ptSeen(evidence)}. Ou o seletor mudou, ou a página não estava no estado que o teste esperava.`,
        fix: 'Olhe o screenshot da falha. Se o elemento está lá, atualize o seletor (data-testid e roles mudam menos). Se não está, encontre o passo anterior que deixou a página em outro estado.',
      };
    case 'navigation-timeout':
      return {
        cause: 'A página demorou demais para carregar.',
        fix: 'Confira se a aplicação está no ar e responde rápido nesse ambiente. Um servidor lento, um bundle grande ou uma requisição que nunca termina podem segurar o carregamento.',
      };
    case 'test-timeout':
      return {
        cause: 'O teste inteiro estourou o tempo: algo que ele esperava nunca terminou.',
        fix: 'Olhe o último passo que começou: um await esquecido, um callback que nunca é chamado ou uma promise que nunca termina. Se o teste só é lento, aumente o timeout dele.',
      };
    case 'empty-value':
      return {
        cause:
          'O teste esperava um valor, mas o encontrou vazio: o conteúdo ainda não tinha aparecido, ou a ação que o preenche não funcionou.',
        fix: 'Confira o passo que deveria produzir o valor (um clique, uma requisição) e se ele rodou sem erros. Se o valor chega depois, use uma verificação que espera por ele.',
      };
    case 'wrong-value':
      return {
        cause: `O resultado foi diferente do que o teste esperava${ptSeen(evidence)}. Ou a aplicação tem um bug, ou o valor esperado no teste está desatualizado.`,
        fix: 'Veja se o comportamento mudou de propósito (uma mudança recente, um requisito novo). Se mudou, atualize o teste. Se não, é um bug na aplicação.',
      };
    case 'runtime-error':
      return {
        cause: `O código lançou um erro durante o teste${ptSeen(evidence)}: o código testado ou a preparação do teste usou um valor ausente ou de tipo errado.`,
        fix: 'Abra a primeira linha do stack trace que está no seu código. Ler uma propriedade de undefined costuma indicar dado de teste faltando, um mock que não retorna nada ou um objeto que mudou de formato.',
      };
    case 'timeout':
      return {
        cause: 'Uma ação ou verificação demorou mais que o timeout dela.',
        fix: 'Veja o que o passo estava esperando. Se a aplicação só é lenta ali, espere um sinal claro ou aumente esse timeout. Se nunca acontece, o passo anterior provavelmente não fez o que o teste esperava.',
      };
    case 'same-error':
      return {
        cause: `O mesmo erro aconteceu em ${count} testes desta execução, então eles provavelmente têm uma causa só: uma mudança na aplicação, um helper compartilhado, dados de teste ou o ambiente.`,
        fix: 'Corrija uma vez, começando pelo teste mais simples do grupo, e rode os outros de novo.',
      };
    case 'browser-only':
      return {
        cause: `Falha só em ${ptList(hint.failedIn)}: passou em ${ptList(hint.passedIn)} nesta mesma execução.`,
        fix: 'Procure o que é diferente ali: o motor do browser, o tamanho da tela, uma API do browser, o tempo de resposta. Rode o teste ali na sua máquina para ver acontecer.',
      };
    case 'failing-since': {
      const commit = hint.commit ? `, commit ${hint.commit.slice(0, 7)}` : '';
      const since = hint.since ? new Date(hint.since).toLocaleDateString('pt-BR') : 'uma execução recente';
      return {
        cause:
          count <= 1
            ? `Começou a falhar nesta execução${commit}: passou da última vez que rodou.`
            : `Falhou nas últimas ${count} execuções, desde ${since}${commit}. Antes disso passava.`,
        fix: 'Veja o que mudou na aplicação, no teste ou no ambiente entre a última execução que passou e a primeira que falhou.',
      };
    }
    case 'never-passed':
      return {
        cause: `Falhou em todas as ${count} execuções do histórico.`,
        fix:
          hint.keep === 'quarantine'
            ? 'Está em quarentena, então não conta para a liberação. Acompanhe a issue ou o motivo da entrada de quarentena e tire o teste da quarentena quando for corrigido.'
            : hint.keep === 'app'
              ? 'A aplicação falhou aqui em todas essas execuções, então o teste está fazendo o trabalho dele. Trate como bug do produto: abra uma issue ou coloque o teste em quarentena com o tipo "product" até a correção, para que ele pare de esconder falhas novas.'
              : hint.keep === 'severity'
                ? 'É um teste bloqueante ou crítico, então removê-lo não é a resposta. Corrija o teste ou a aplicação; se for um bug conhecido do produto, abra uma issue ou coloque o teste em quarentena com o tipo "product" até a correção.'
                : 'Pode estar quebrado há muito tempo, ou testa algo que não existe mais. Corrija ou remova, para que ele pare de esconder falhas novas.',
      };
    case 'unstable': {
      const retried = hint.retried ? 'Falhou e depois passou numa nova tentativa, então a falha vai e volta.' : '';
      const score = count > 0 ? `Foi instável em ${count}% das execuções recentes.` : '';
      return {
        cause: [retried, score].filter(Boolean).join(' '),
        fix: 'Isso aponta para tempo de resposta ou estado compartilhado, não para um bug que sempre acontece: espere por condições em vez de tempos fixos e dê a cada teste os seus próprios dados.',
      };
    }
  }
};

const ptWait = (ms?: number) => formatWait(ms).replace('.', ',');
const ptTimes = (count: number) => (count > 1 ? ` (${count} vezes)` : '');

/** The bad practice texts in Portuguese. The English ones are `practiceText` in `@lumyn/schema`. */
const ptPractice: PracticeText = (practice) => {
  const { evidence = '', count } = practice;
  switch (practice.rule) {
    case 'fixed-wait':
      return {
        issue: `O teste espera um tempo fixo de ${ptWait(practice.durationMs)}${ptTimes(count)}. Numa máquina rápida o tempo é desperdiçado; numa lenta pode não bastar, e o teste fica instável.`,
        fix: "Espere pelo que o teste precisa: um elemento, um texto ou uma requisição (cy.wait('@alias'), uma verificação com .should(), expect(locator).toBeVisible(), page.waitForResponse(), $(seletor).waitForDisplayed()).",
      };
    case 'brittle-selector': {
      const why = {
        position: 'escolhe um elemento pela posição na página, então incluir ou mover um elemento o quebra',
        xpath: 'é um XPath preso à estrutura da página, então uma mudança no layout o quebra',
        generated:
          'usa um nome de classe gerado pelo build (CSS modules, styled-components, Emotion), que muda de um build para outro',
        structure: 'segue um caminho longo pela estrutura da página, então uma mudança no layout o quebra',
      }[practice.issue ?? 'structure'];
      return {
        issue: `O seletor ${evidence} ${why}${ptTimes(count)}.`,
        fix: 'Selecione pelo que o usuário vê ou por um atributo reservado para testes: papel e nome (getByRole), rótulo, texto, ou um atributo data-testid ou data-cy.',
      };
    }
    case 'near-timeout':
      return {
        issue: `O passo ${evidence} só passou depois de ${ptWait(practice.durationMs)}, perto do timeout padrão de ${ptWait(practice.timeoutMs)}${ptTimes(count)}. Numa máquina mais lenta ou no CI ele pode falhar.`,
        fix: 'Descubra o que deixa este passo lento (uma requisição lenta, uma animação, uma página pesada). Se a espera é esperada, dê a este passo um timeout próprio maior em vez de depender do padrão.',
      };
  }
};

const en = {
  allPassed: 'All tests passed',
  someFailed: (n: number) => (n === 1 ? '1 test failed' : `${n} tests failed`),
  inQuarantineCount: (n: number) => `${n} in quarantine`,
  countedFailures: (n: number) =>
    n === 1 ? '1 failure that counts for the release' : `${n} failures that count for the release`,
  noTests: 'No tests were executed',
  flakyNotice: (n: number) => (n === 1 ? '1 test is flaky' : `${n} tests are flaky`),
  passRate: 'Pass rate',
  total: 'Total',
  passed: 'Passed',
  failed: 'Failed',
  flaky: 'Flaky',
  skipped: 'Skipped',
  pending: 'Pending',
  duration: 'Duration',
  all: 'All',
  search: 'Search tests, specs, tags, errors…',
  clearSearch: 'Clear search',
  resultsColumn: 'Results',
  noResults: 'No tests match your filters',
  clearFilters: 'Clear filters',
  specs: 'Specs',
  tests: 'tests',
  testList: 'Tests',
  skipToDetails: 'Skip to the details',
  attempt: 'Attempt',
  error: 'Error',
  steps: 'Steps',
  noSteps: 'No steps were recorded for this attempt.',
  screenshots: 'Screenshots',
  noConsole: 'No errors or warnings were logged by the application.',
  timelineTitle: 'Timeline',
  timelineConsole: 'Console',
  timelineRequests: 'Requests',
  requestFailed: 'failed',
  requestNoAnswer: 'no answer',
  requestNoAnswerHint: 'The test ended before this request got an answer.',
  requestStubbed: 'answered by the test',
  requestStubbedHint: 'The test answered this request itself (a stub or mock). It did not reach a server.',
  timelineScreenshot: 'Screenshot',
  timelineFilterHint: 'Show or hide this kind of event in the timeline',
  timelineEmpty: 'Nothing to show with these filters.',
  timelineSeek: 'Show this moment in the replay',
  timelineCopyStep: 'Copy a link to this step',
  timelineSeekStep: (n: number) => `Show step ${n} in the replay`,
  timelineCopyStepN: (n: number) => `Copy a link to step ${n}`,
  specCounts: (failed: number, total: number) => (failed > 0 ? `${failed} failed of ${total} tests` : `${total} tests`),
  outOf100: 'out of 100',
  notRun: 'not run',
  historyStrip: (summary: string, n: number) => `${summary}, in the last ${n} runs`,
  replayTitle: 'Replay',
  replayLoad: 'Play the replay',
  replayHint:
    'A recording of the page during this attempt. It plays here, inside the report, and you can move through it step by step.',
  replayLoading: 'Loading the replay…',
  replayError:
    'The replay could not be loaded. Check that the report folder is complete: the attachments folder and replay-player.js sit next to index.html.',
  replayPlay: 'Play',
  replayPause: 'Pause',
  replayPrevious: 'Previous step',
  replayNext: 'Next step',
  replayPosition: 'Position in the replay',
  replaySpeed: 'Speed',
  replayCopyMoment: 'Copy a link to this moment of the replay',
  replayTruncated: 'The recording reached its size limit, so it stops before the end of the attempt.',
  video: 'Spec video',
  code: 'Test code',
  location: 'Location',
  tags: 'Tags',
  testBody: 'Test body',
  hook: 'hook',
  overviewTitle: 'Failures at a glance',
  gateStatus: { green: 'Ready for release', yellow: 'Release with care', red: 'Not ready for release' } as Record<
    string,
    string
  >,
  gateReasons: {
    blocking: (n: number, severities: string[]) =>
      `${n === 1 ? '1 test' : `${n} tests`} with a blocking severity (${severities.join(', ')}) failed`,
    specErrors: (n: number) => (n === 1 ? '1 spec file could not run' : `${n} spec files could not run`),
    score: (score: number, min: number) => `Health score ${score} is below ${min}`,
    failures: (n: number) => (n === 1 ? '1 other test failed' : `${n} other tests failed`),
    noTests: 'No test ran',
  },
  featuresWithFailures: 'Features with failures',
  releaseChecks: 'Release checks',
  aboutTest: 'About this test',
  /** Around the hook name: "Not run: the `before each` hook of its suite failed in <test>". */
  skippedByHook: ['Not run: the', 'hook of its suite failed in'] as [string, string],
  healthScore: 'Health score',
  healthScoreExplain:
    'The pass rate where each severity counts twice as much as the one below it, and a flaky test counts half.',
  howCalculated: 'How is it calculated?',
  allRules: 'All the rules',
  overviewEmpty: 'Nothing failed. Select a test on the left to see its steps.',
  specsTitle: 'Specs',
  selectHint: 'Keys: / search · j / k next and previous test · f only failures · Esc close the test',
  flakyExplain: 'Failed at least once, then passed on a retry.',
  copy: 'Copy',
  copied: 'Copied!',
  copyLink: 'Copy link',
  copyForAi: 'Copy for AI',
  copyForAiHint:
    'Copies this failure (error, code, last steps, console and history) as text to paste into your AI assistant.',
  quarantineBadge: 'quarantine',
  quarantineFilter: 'Quarantine',
  quarantineTitle: 'In quarantine',
  quarantineExplain:
    'This test still runs, but its result does not count in the health score or the traffic light for now.',
  quarantinePassed: 'It passed in this run. If it is fixed, remove it from lumyn.quarantine.json.',
  quarantineExpiredTitle: 'Quarantine expired',
  quarantineExpiredExplain: (day: string) =>
    `The quarantine ended on ${day}, so this test counts again. Fix it, or change the date in lumyn.quarantine.json.`,
  quarantineReason: 'Reason',
  quarantineKind: 'Kind of problem',
  quarantineIssue: 'Issue',
  quarantineUntil: 'Until',
  quarantineKinds: { product: 'Bug in the product', test: 'Problem in the test', environment: 'Environment' } as Record<
    string,
    string
  >,
  copyQuarantine: 'Copy quarantine entry',
  copyQuarantineHint:
    'Copies an entry for this test to paste under "tests" in lumyn.quarantine.json. While it is there, the test still runs, but it does not count in the health score or the traffic light.',
  quarantinedFailures: (n: number) =>
    n === 1 ? '1 failure in quarantine does not count' : `${n} failures in quarantine do not count`,
  quarantineExpiredCount: (n: number) =>
    n === 1
      ? '1 quarantine has expired, so its test counts again'
      : `${n} quarantines have expired, so their tests count again`,
  quarantineUnmatched: (n: number) =>
    n === 1
      ? '1 entry of lumyn.quarantine.json matches no test (renamed or removed?)'
      : `${n} entries of lumyn.quarantine.json match no test (renamed or removed?)`,
  copyAllForAi: 'Copy all for AI',
  failuresFileHint:
    'Copies every failure of this run as text for your AI assistant. The same text is saved as failures.md next to this report, for assistants that read your project files.',
  specError: 'This spec failed to run',
  generatedAt: 'Generated',
  ranAt: 'Ran',
  close: 'Close',
  exception: 'Uncaught exception',
  shortcuts: 'Shortcuts',
  theme: 'Toggle theme',
  language: 'Language',
  back: 'Back to overview',
  attachments: 'Attachments',
  videos: 'Video',
  open: 'Open',
  whyFailed: 'Why it failed',
  fullMessage: 'Full message',
  stackTrace: 'Stack trace',
  likelyCause: 'Likely cause',
  suggestedFix: 'Suggested fix',
  analysisNotice: 'Suggested by automatic rules, no AI',
  analysisNoticeHint:
    'Fixed rules over the error, steps, console, requests and history of this test. A likely cause, not a diagnosis.',
  hint: hintText as HintText,
  practicesTitle: 'Test practices to review',
  practicesHint: 'Tests whose steps show habits that make them slow or flaky. They may pass today.',
  practicesNotice: 'Found by automatic rules over the steps, no AI',
  practicesNoticeHint:
    'Fixed rules over the steps of this test: fixed waits, brittle selectors and steps that passed close to the timeout. Habits to review, not errors.',
  practiceRules: {
    'fixed-wait': 'Fixed wait',
    'brittle-selector': 'Brittle selector',
    'near-timeout': 'Close to the timeout',
  } as Record<LumynPractice['rule'], string>,
  practice: practiceText as PracticeText,
  categories: {
    assertion: ['Assertion failed', 'A value differs from what the test expected.'],
    element: ['Element not found', 'An element was missing, hidden or could not be clicked.'],
    timeout: ['Timeout', 'The test or one of its actions took too long.'],
    'app-error': ['Application error', 'The application threw an unexpected error.'],
    network: ['Network error', 'A request failed or the server answered with an error.'],
    other: ['Other', 'An error that does not fit the other categories.'],
  } as Record<string, [string, string]>,
  severities: {
    blocker: 'Blocker',
    critical: 'Critical',
    normal: 'Normal',
    minor: 'Minor',
    trivial: 'Trivial',
  } as Record<string, string>,
  /** Status of a single test (badges). The counters above use the plural labels. */
  status: { passed: 'Passed', failed: 'Failed', flaky: 'Flaky', skipped: 'Skipped', pending: 'Pending' } as Record<
    string,
    string
  >,
  severity: 'Severity',
  owner: 'Owner',
  links: 'Links',
  description: 'Description',
  allTags: 'All tags',
  allSeverities: 'All severities',
  allProjects: 'All projects',
  allCategories: 'All failure reasons',
  clearAll: 'Clear',
  slowest: 'Slowest tests',
  byTag: 'Results by tag',
  noTags: 'No tags in this run. Add @tags to test titles to group results.',
  failureReasons: 'Failure reasons',
  byFeature: 'Results by feature',
  allFeatures: 'All features',
  parameters: 'Parameters',
  environment: 'Environment',
  envLabels: {
    framework: 'Framework',
    browser: 'Browser',
    os: 'Operating system',
    node: 'Node.js',
    baseUrl: 'Base URL',
    ci: 'CI',
    branch: 'Branch',
    commit: 'Commit',
    build: 'Build',
  } as Record<string, string>,
  openBuild: 'Open build',
  sinceLastRun: 'Since the last run',
  compareWith: 'Compared with',
  lastRun: 'Last run',
  comparedRun: 'run compared with',
  sameCause: 'Failures with the same cause',
  sameCauseCount: (n: number) => `${n} tests failed with this error`,
  sameCauseHint: 'Fixing one probably fixes them all.',
  allGroups: 'All causes',
  changes: {
    'new-failure': 'New failures',
    fixed: 'Fixed',
    'still-failing': 'Still failing',
    'new-test': 'New tests',
  } as Record<string, string>,
  changeBadge: { 'new-failure': 'new failure', fixed: 'fixed' } as Record<string, string>,
  removedTests: 'Removed tests',
  noNewFailures: 'No new failures',
  showSpecTests: 'Show the tests of this file in the list',
  trend: 'Pass rate over the last runs',
  mostFlaky: 'Most unstable tests',
  slowerTests: 'Became slower',
  usually: 'usually',
  history: 'History',
  flakyScore: 'Flaky score',
  flakyScoreExplain:
    'Share of recent runs in which this test was unstable: it passed only after a retry, or it went back and forth between passing and failing.',
  lastRuns: (n: number) => `last ${n} runs`,
  noPreviousRun: 'History starts now: the next run will be compared with this one.',
  allChanges: 'All changes',
  run: 'Run',
  download: 'Download',
  traceHint: 'From the report folder, open it with',
  timeline: 'Last runs of this test',
  thisRun: 'this run',
  errorTrend: {
    new: 'new error',
    same: 'same error as the run before',
    different: 'different error from the run before',
  } as Record<string, string>,
  showAllRuns: (n: number) => `Show all ${n} runs`,
  showFewerRuns: 'Show fewer',
  openRunBuild: 'Open the CI build of this run',
  trendHint: 'Click a past run to compare this one with it: the overview shows what changed.',
  trendCaption: 'One bar per run, as tall as its number of tests.',
  tabs: { overview: 'Overview', insights: 'Insights', run: 'Run' },
  compareWithRun: 'Compare with this run',
  filters: 'Filters',
  export: 'Export',
  exportPdf: 'Summary in PDF',
  exportPdfHint:
    'One or two pages: the verdict, what changed and the main failures. Choose "Save as PDF" in the next window.',
  exportCsv: 'All tests in CSV',
  exportCsvHint: 'One row per test, to open in Excel or Google Sheets.',
  printMore: (n: number) => `And ${n} more, in the full report.`,
  printFooter: (version: string) =>
    `Summary of a Lumyn ${version} report. The steps, screenshots and replays are in the full report.`,
  csvColumns: {
    result: 'Result',
    test: 'Test',
    suite: 'Suite',
    file: 'File',
    project: 'Browser or project',
    severity: 'Severity',
    owner: 'Owner',
    feature: 'Feature',
    duration: 'Duration (ms)',
    attempts: 'Attempts',
    change: 'Since the last run',
    category: 'Failure reason',
    error: 'Error',
    cause: 'Likely cause',
    quarantine: 'Quarantine',
    issue: 'Issue',
  },
  csvChanges: {
    'new-failure': 'New failure',
    fixed: 'Fixed',
    'still-failing': 'Still failing',
    'new-test': 'New test',
  } as Record<string, string>,
};

export type Dict = typeof en;

const pt: Dict = {
  allPassed: 'Todos os testes passaram',
  someFailed: (n) => (n === 1 ? '1 teste falhou' : `${n} testes falharam`),
  inQuarantineCount: (n) => `${n} em quarentena`,
  countedFailures: (n) => (n === 1 ? '1 falha que conta para a liberação' : `${n} falhas que contam para a liberação`),
  noTests: 'Nenhum teste foi executado',
  flakyNotice: (n) => (n === 1 ? '1 teste instável (flaky)' : `${n} testes instáveis (flaky)`),
  passRate: 'Taxa de sucesso',
  total: 'Total',
  passed: 'Passaram',
  failed: 'Falharam',
  flaky: 'Instáveis',
  skipped: 'Ignorados',
  pending: 'Pendentes',
  duration: 'Duração',
  all: 'Todos',
  search: 'Buscar testes, specs, tags, erros…',
  clearSearch: 'Limpar busca',
  resultsColumn: 'Resultados',
  noResults: 'Nenhum teste corresponde aos filtros',
  clearFilters: 'Limpar filtros',
  specs: 'Specs',
  tests: 'testes',
  testList: 'Testes',
  skipToDetails: 'Pular para os detalhes',
  attempt: 'Tentativa',
  error: 'Erro',
  steps: 'Passos',
  noSteps: 'Nenhum passo foi registrado nesta tentativa.',
  screenshots: 'Screenshots',
  noConsole: 'A aplicação não registrou erros nem avisos.',
  timelineTitle: 'Linha do tempo',
  timelineConsole: 'Console',
  timelineRequests: 'Requisições',
  requestFailed: 'falhou',
  requestNoAnswer: 'sem resposta',
  requestNoAnswerHint: 'O teste terminou antes de esta requisição receber uma resposta.',
  requestStubbed: 'respondida pelo teste',
  requestStubbedHint: 'O próprio teste respondeu a esta requisição (um stub ou mock). Ela não chegou a um servidor.',
  timelineScreenshot: 'Screenshot',
  timelineFilterHint: 'Mostrar ou esconder este tipo de evento na linha do tempo',
  timelineEmpty: 'Nada para mostrar com estes filtros.',
  timelineSeek: 'Mostrar este momento no replay',
  timelineCopyStep: 'Copiar um link para este passo',
  timelineSeekStep: (n) => `Mostrar o passo ${n} no replay`,
  timelineCopyStepN: (n) => `Copiar o link do passo ${n}`,
  specCounts: (failed, total) => (failed > 0 ? `${failed} com falha de ${total} testes` : `${total} testes`),
  outOf100: 'de 100',
  notRun: 'não rodaram',
  historyStrip: (summary, n) => `${summary}, nas últimas ${n} execuções`,
  replayTitle: 'Replay',
  replayLoad: 'Reproduzir o replay',
  replayHint:
    'Uma gravação da página durante esta tentativa. Ela toca aqui, dentro do relatório, e você pode avançar passo a passo.',
  replayLoading: 'Carregando o replay…',
  replayError:
    'Não foi possível carregar o replay. Confira se a pasta do relatório está completa: a pasta attachments e o arquivo replay-player.js ficam ao lado do index.html.',
  replayPlay: 'Reproduzir',
  replayPause: 'Pausar',
  replayPrevious: 'Passo anterior',
  replayNext: 'Próximo passo',
  replayPosition: 'Posição no replay',
  replaySpeed: 'Velocidade',
  replayCopyMoment: 'Copiar um link para este momento do replay',
  replayTruncated: 'A gravação chegou ao limite de tamanho, então ela termina antes do fim da tentativa.',
  video: 'Vídeo da spec',
  code: 'Código do teste',
  location: 'Local',
  tags: 'Tags',
  testBody: 'Corpo do teste',
  hook: 'hook',
  overviewTitle: 'Falhas em resumo',
  gateStatus: { green: 'Pronto para liberar', yellow: 'Liberar com cuidado', red: 'Não está pronto para liberar' },
  gateReasons: {
    blocking: (n: number, severities: string[]) =>
      `${n === 1 ? '1 teste' : `${n} testes`} com severidade que bloqueia (${severities.join(', ')}) ${n === 1 ? 'falhou' : 'falharam'}`,
    specErrors: (n: number) =>
      n === 1 ? '1 arquivo de spec não conseguiu executar' : `${n} arquivos de spec não conseguiram executar`,
    score: (score: number, min: number) => `Índice de saúde ${score} está abaixo de ${min}`,
    failures: (n: number) => (n === 1 ? '1 outro teste falhou' : `${n} outros testes falharam`),
    noTests: 'Nenhum teste executou',
  },
  featuresWithFailures: 'Funcionalidades com falhas',
  releaseChecks: 'Critérios de liberação',
  aboutTest: 'Sobre este teste',
  skippedByHook: ['Não rodou: o hook', 'da suíte falhou em'],
  healthScore: 'Índice de saúde',
  healthScoreExplain:
    'A taxa de sucesso em que cada severidade vale o dobro da anterior, e um teste flaky vale metade.',
  howCalculated: 'Como é calculado?',
  allRules: 'Todas as regras',
  overviewEmpty: 'Nada falhou. Selecione um teste à esquerda para ver os passos.',
  specsTitle: 'Specs',
  selectHint: 'Teclas: / buscar · j / k próximo e anterior · f só as falhas · Esc fechar o teste',
  flakyExplain: 'Falhou pelo menos uma vez e passou numa nova tentativa.',
  copy: 'Copiar',
  copied: 'Copiado!',
  copyLink: 'Copiar link',
  copyForAi: 'Copiar para IA',
  copyForAiHint:
    'Copia esta falha (erro, código, últimos passos, console e histórico) como texto para colar no seu assistente de IA.',
  quarantineBadge: 'quarentena',
  quarantineFilter: 'Quarentena',
  quarantineTitle: 'Em quarentena',
  quarantineExplain:
    'Este teste continua rodando, mas por enquanto o resultado dele não conta no índice de saúde nem no semáforo.',
  quarantinePassed: 'Ele passou nesta execução. Se já foi corrigido, remova do lumyn.quarantine.json.',
  quarantineExpiredTitle: 'Quarentena vencida',
  quarantineExpiredExplain: (day: string) =>
    `A quarentena terminou em ${day}, então este teste voltou a contar. Corrija o teste ou mude a data no lumyn.quarantine.json.`,
  quarantineReason: 'Motivo',
  quarantineKind: 'Tipo de problema',
  quarantineIssue: 'Issue',
  quarantineUntil: 'Até',
  quarantineKinds: { product: 'Bug no produto', test: 'Problema no teste', environment: 'Ambiente' },
  copyQuarantine: 'Copiar entrada de quarentena',
  copyQuarantineHint:
    'Copia uma entrada deste teste para colar em "tests" no lumyn.quarantine.json. Enquanto ela estiver lá, o teste continua rodando, mas não conta no índice de saúde nem no semáforo.',
  quarantinedFailures: (n: number) =>
    n === 1 ? '1 falha em quarentena não conta' : `${n} falhas em quarentena não contam`,
  quarantineExpiredCount: (n: number) =>
    n === 1
      ? '1 quarentena venceu, e o teste voltou a contar'
      : `${n} quarentenas venceram, e os testes voltaram a contar`,
  quarantineUnmatched: (n: number) =>
    n === 1
      ? '1 entrada do lumyn.quarantine.json não corresponde a nenhum teste (renomeado ou removido?)'
      : `${n} entradas do lumyn.quarantine.json não correspondem a nenhum teste (renomeados ou removidos?)`,
  copyAllForAi: 'Copiar tudo para IA',
  failuresFileHint:
    'Copia todas as falhas desta execução como texto para o seu assistente de IA. O mesmo texto fica salvo em failures.md ao lado deste relatório, para assistentes que leem os arquivos do projeto.',
  specError: 'Esta spec não conseguiu executar',
  generatedAt: 'Gerado em',
  ranAt: 'Executado em',
  close: 'Fechar',
  exception: 'Exceção não tratada',
  shortcuts: 'Atalhos',
  theme: 'Alternar tema',
  language: 'Idioma',
  back: 'Voltar ao resumo',
  attachments: 'Anexos',
  videos: 'Vídeo',
  open: 'Abrir',
  whyFailed: 'Por que falhou',
  fullMessage: 'Mensagem completa',
  stackTrace: 'Pilha de chamadas (stack trace)',
  likelyCause: 'Causa provável',
  suggestedFix: 'Correção sugerida',
  analysisNotice: 'Sugerido por regras automáticas, sem IA',
  analysisNoticeHint:
    'Regras fixas sobre o erro, os passos, o console, as requisições e o histórico deste teste. Uma causa provável, não um diagnóstico.',
  hint: ptHint,
  practicesTitle: 'Práticas de teste para revisar',
  practicesHint:
    'Testes cujos passos mostram hábitos que deixam o teste lento ou instável. Eles podem estar passando hoje.',
  practicesNotice: 'Encontrado por regras automáticas nos passos, sem IA',
  practicesNoticeHint:
    'Regras fixas sobre os passos deste teste: esperas fixas, seletores frágeis e passos que passaram perto do timeout. Hábitos para revisar, não erros.',
  practiceRules: {
    'fixed-wait': 'Espera fixa',
    'brittle-selector': 'Seletor frágil',
    'near-timeout': 'Perto do timeout',
  },
  practice: ptPractice,
  categories: {
    assertion: ['Verificação falhou', 'Um valor é diferente do que o teste esperava.'],
    element: ['Elemento não encontrado', 'Um elemento não apareceu, estava oculto ou não pôde ser clicado.'],
    timeout: ['Tempo esgotado', 'O teste ou uma das ações demorou demais.'],
    'app-error': ['Erro na aplicação', 'A aplicação lançou um erro inesperado.'],
    network: ['Erro de rede', 'Uma requisição falhou ou o servidor respondeu com erro.'],
    other: ['Outros', 'Um erro que não se encaixa nas outras categorias.'],
  },
  severities: { blocker: 'Bloqueante', critical: 'Crítica', normal: 'Normal', minor: 'Menor', trivial: 'Trivial' },
  status: { passed: 'Passou', failed: 'Falhou', flaky: 'Instável', skipped: 'Ignorado', pending: 'Pendente' },
  severity: 'Severidade',
  owner: 'Responsável',
  links: 'Links',
  description: 'Descrição',
  allTags: 'Todas as tags',
  allSeverities: 'Todas as severidades',
  allProjects: 'Todos os projetos',
  allCategories: 'Todos os motivos de falha',
  clearAll: 'Limpar',
  slowest: 'Testes mais lentos',
  byTag: 'Resultados por tag',
  noTags: 'Nenhuma tag nesta execução. Adicione @tags aos títulos dos testes para agrupar resultados.',
  failureReasons: 'Motivos das falhas',
  byFeature: 'Resultados por funcionalidade',
  allFeatures: 'Todas as funcionalidades',
  parameters: 'Parâmetros',
  environment: 'Ambiente',
  envLabels: {
    framework: 'Framework',
    browser: 'Browser',
    os: 'Sistema operacional',
    node: 'Node.js',
    baseUrl: 'URL base',
    ci: 'CI',
    branch: 'Branch',
    commit: 'Commit',
    build: 'Build',
  },
  openBuild: 'Abrir build',
  sinceLastRun: 'Desde a última execução',
  compareWith: 'Comparado com',
  lastRun: 'Última execução',
  comparedRun: 'execução de comparação',
  sameCause: 'Falhas com a mesma causa',
  sameCauseCount: (n: number) => `${n} testes falharam com este erro`,
  sameCauseHint: 'Corrigir um provavelmente corrige todos.',
  allGroups: 'Todas as causas',
  changes: {
    'new-failure': 'Falhas novas',
    fixed: 'Corrigidos',
    'still-failing': 'Continuam falhando',
    'new-test': 'Testes novos',
  },
  changeBadge: { 'new-failure': 'nova falha', fixed: 'corrigido' },
  removedTests: 'Testes removidos',
  noNewFailures: 'Nenhuma falha nova',
  showSpecTests: 'Mostrar os testes deste arquivo na lista',
  trend: 'Taxa de sucesso nas últimas execuções',
  mostFlaky: 'Testes mais instáveis',
  slowerTests: 'Ficaram mais lentos',
  usually: 'normalmente',
  history: 'Histórico',
  flakyScore: 'Índice de instabilidade',
  flakyScoreExplain:
    'Porcentagem das execuções recentes em que este teste foi instável: passou só na retentativa ou ficou alternando entre passar e falhar.',
  lastRuns: (n: number) => `últimas ${n} execuções`,
  noPreviousRun: 'O histórico começa agora: a próxima execução será comparada com esta.',
  allChanges: 'Todas as mudanças',
  run: 'Execução',
  download: 'Baixar',
  traceHint: 'Na pasta do relatório, abra com',
  timeline: 'Últimas execuções deste teste',
  thisRun: 'esta execução',
  errorTrend: {
    new: 'erro novo',
    same: 'mesmo erro da execução anterior',
    different: 'erro diferente da execução anterior',
  },
  showAllRuns: (n) => `Mostrar as ${n} execuções`,
  showFewerRuns: 'Mostrar menos',
  openRunBuild: 'Abrir o build de CI desta execução',
  trendHint: 'Clique numa execução anterior para comparar esta com ela: a visão geral mostra o que mudou.',
  trendCaption: 'Uma barra por execução, da altura do número de testes.',
  tabs: { overview: 'Visão geral', insights: 'Análises', run: 'Execução' },
  compareWithRun: 'Comparar com esta execução',
  filters: 'Filtros',
  export: 'Exportar',
  exportPdf: 'Resumo em PDF',
  exportPdfHint:
    'Uma ou duas páginas: o veredito, o que mudou e as principais falhas. Escolha "Salvar como PDF" na próxima janela.',
  exportCsv: 'Todos os testes em CSV',
  exportCsvHint: 'Uma linha por teste, para abrir no Excel ou no Google Planilhas.',
  printMore: (n) => `E mais ${n}, no relatório completo.`,
  printFooter: (version) =>
    `Resumo de um relatório Lumyn ${version}. Os passos, screenshots e replays estão no relatório completo.`,
  csvColumns: {
    result: 'Resultado',
    test: 'Teste',
    suite: 'Suíte',
    file: 'Arquivo',
    project: 'Browser ou projeto',
    severity: 'Severidade',
    owner: 'Responsável',
    feature: 'Funcionalidade',
    duration: 'Duração (ms)',
    attempts: 'Tentativas',
    change: 'Desde a última execução',
    category: 'Motivo da falha',
    error: 'Erro',
    cause: 'Causa provável',
    quarantine: 'Quarentena',
    issue: 'Issue',
  },
  csvChanges: {
    'new-failure': 'Nova falha',
    fixed: 'Corrigido',
    'still-failing': 'Continua falhando',
    'new-test': 'Teste novo',
  },
};

export type Locale = 'en' | 'pt';
export const dictionaries: Record<Locale, Dict> = { en, pt };

function detectLocale(): Locale {
  try {
    const saved = localStorage.getItem('lumyn:locale');
    if (saved === 'en' || saved === 'pt') return saved;
  } catch {
    /* ignore */
  }
  return navigator.language?.toLowerCase().startsWith('pt') ? 'pt' : 'en';
}

interface I18nValue {
  t: Dict;
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

const I18nContext = createContext<I18nValue>({ t: en, locale: 'en', setLocale: () => {} });

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(detectLocale);
  setDurationLocale(locale);
  useEffect(() => {
    document.documentElement.lang = locale === 'pt' ? 'pt-BR' : 'en';
    try {
      localStorage.setItem('lumyn:locale', locale);
    } catch {
      /* ignore */
    }
  }, [locale]);
  return <I18nContext.Provider value={{ t: dictionaries[locale], locale, setLocale }}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
