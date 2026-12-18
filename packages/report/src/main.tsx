import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { PrintSummary } from './components/PrintSummary';
import { loadReport } from './data';
import { I18nProvider } from './i18n';
import './styles.css';

const root = createRoot(document.getElementById('root')!);

loadReport()
  .then((report) =>
    root.render(
      <StrictMode>
        <I18nProvider>
          <App report={report} />
          <PrintSummary report={report} />
        </I18nProvider>
      </StrictMode>,
    ),
  )
  .catch((error: unknown) => {
    root.render(
      <div style={{ padding: 32, fontFamily: 'system-ui' }}>
        <h1>Lumyn</h1>
        <p>Could not load the report data: {String(error)}</p>
      </div>,
    );
  });
