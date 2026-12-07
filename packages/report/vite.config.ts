import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The report is shipped as ONE self-contained HTML file (opens with a double click, no server).
// In dev, sample data is served from ./dev/sample-report.json.
export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss(), viteSingleFile()],
  publicDir: command === 'serve' ? 'dev' : false,
  build: { assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 5_000 },
}));
