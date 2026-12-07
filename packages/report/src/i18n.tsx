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
  overviewEmpty: 'Nothing failed. Select a test on the left to see its steps.',
  specsTitle: 'Specs',
  selectHint: 'Tip: press / to search, j / k to move between tests.',
  flakyExplain: 'Failed at least once, then passed on a retry.',
  copy: 'Copy',
  copied: 'Copied!',
  copyLink: 'Copy link',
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
  download: 'Download',
  traceHint: 'From the report folder, open it with',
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
  overviewEmpty: 'Nada falhou. Selecione um teste à esquerda para ver os passos.',
  specsTitle: 'Specs',
  selectHint: 'Dica: pressione / para buscar e j / k para navegar entre testes.',
  flakyExplain: 'Falhou pelo menos uma vez e passou numa nova tentativa.',
  copy: 'Copiar',
  copied: 'Copiado!',
  copyLink: 'Copiar link',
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
  download: 'Baixar',
  traceHint: 'Na pasta do relatório, abra com',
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
  return (
    <I18nContext.Provider value={{ t: dictionaries[locale], locale, setLocale }}>{children}</I18nContext.Provider>
  );
}

export const useI18n = () => useContext(I18nContext);
