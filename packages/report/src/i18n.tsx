import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

const en = {
  allPassed: 'All tests passed',
  someFailed: (n: number) => (n === 1 ? '1 test failed' : `${n} tests failed`),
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
  noResults: 'No tests match your filters',
  clearFilters: 'Clear filters',
  specs: 'Specs',
  tests: 'tests',
  attempt: 'Attempt',
  error: 'Error',
  steps: 'Steps',
  noSteps: 'No steps were recorded for this attempt.',
  screenshots: 'Screenshots',
  console: 'App console',
  noConsole: 'No errors or warnings were logged by the application.',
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
  healthScore: 'Health score',
  healthScoreExplain:
    'The pass rate where each severity counts twice as much as the one below it, and a flaky test counts half.',
  howCalculated: 'How is it calculated?',
  overviewEmpty: 'Nothing failed. Select a test on the left to see its steps.',
  specsTitle: 'Specs',
  selectHint: 'Tip: press / to search, j / k to move between tests.',
  flakyExplain: 'Failed at least once, then passed on a retry.',
  copy: 'Copy',
  copied: 'Copied!',
  copyLink: 'Copy link',
  copyForAi: 'Copy for AI',
  copyForAiHint:
    'Copies this failure (error, code, last steps, console and history) as text to paste into your AI assistant.',
  copyAllForAi: 'Copy all for AI',
  failuresFileHint:
    'Copies every failure of this run as text for your AI assistant. The same text is saved as failures.md next to this report, for assistants that read your project files.',
  specError: 'This spec failed to run',
  generatedAt: 'Generated',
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
  trendBuildHint: 'Click a run to open its CI build, where the report of that run is kept.',
};

type Dict = typeof en;

const pt: Dict = {
  allPassed: 'Todos os testes passaram',
  someFailed: (n) => (n === 1 ? '1 teste falhou' : `${n} testes falharam`),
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
  noResults: 'Nenhum teste corresponde aos filtros',
  clearFilters: 'Limpar filtros',
  specs: 'Specs',
  tests: 'testes',
  attempt: 'Tentativa',
  error: 'Erro',
  steps: 'Passos',
  noSteps: 'Nenhum passo foi registrado nesta tentativa.',
  screenshots: 'Screenshots',
  console: 'Console da aplicação',
  noConsole: 'A aplicação não registrou erros nem avisos.',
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
  healthScore: 'Índice de saúde',
  healthScoreExplain:
    'A taxa de sucesso em que cada severidade vale o dobro da anterior, e um teste flaky vale metade.',
  howCalculated: 'Como é calculado?',
  overviewEmpty: 'Nada falhou. Selecione um teste à esquerda para ver os passos.',
  specsTitle: 'Specs',
  selectHint: 'Dica: pressione / para buscar e j / k para navegar entre testes.',
  flakyExplain: 'Falhou pelo menos uma vez e passou numa nova tentativa.',
  copy: 'Copiar',
  copied: 'Copiado!',
  copyLink: 'Copiar link',
  copyForAi: 'Copiar para IA',
  copyForAiHint:
    'Copia esta falha (erro, código, últimos passos, console e histórico) como texto para colar no seu assistente de IA.',
  copyAllForAi: 'Copiar tudo para IA',
  failuresFileHint:
    'Copia todas as falhas desta execução como texto para o seu assistente de IA. O mesmo texto fica salvo em failures.md ao lado deste relatório, para assistentes que leem os arquivos do projeto.',
  specError: 'Esta spec não conseguiu executar',
  generatedAt: 'Gerado em',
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
  trend: 'Taxa de sucesso nas últimas execuções',
  mostFlaky: 'Testes mais instáveis',
  slowerTests: 'Ficaram mais lentos',
  usually: 'normalmente',
  history: 'Histórico',
  flakyScore: 'Flaky score',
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
  trendBuildHint: 'Clique numa execução para abrir o build da CI, onde fica o relatório daquela execução.',
};

export type Locale = 'en' | 'pt';
const dictionaries: Record<Locale, Dict> = { en, pt };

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
