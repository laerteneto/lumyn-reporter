import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import type { LumynGateOptions, LumynReport, LumynSeverity } from '@lumyn/schema';
import { describeQuality, failsGate } from './quality.js';
import { lumynVersion, templatePath, writeReport, type WriteReportOptions } from './report.js';

const HELP = `
  ✦ lumyn: test report for Cypress, Playwright, Jest and Vitest

  Usage
    lumyn generate [options]   Build the HTML report from one or more results directories
    lumyn open [reportDir]     Open a generated report in the browser
    lumyn gate [reportDir]     Check the traffic light of a generated report: exits with 1 when it is red

  Options
    -r, --results <dir>   Results directory, repeatable to merge machines (default: lumyn-results)
    -o, --output <dir>    Report directory    (default: lumyn-report)
    -t, --title <text>    Report title
        --history <file>  Compare with previous runs and update this history file (e.g. .lumyn/history.json)
        --history-storage git
                          Keep the history in a branch of this repository instead (saved in CI only)
        --history-branch <name>
                          Branch for --history-storage git (default: lumyn-history)
        --open            Open the report after generating it
        --green-score <n> Lowest health score for green (default: 95)
        --yellow-score <n>
                          Lowest health score for yellow, below it is red (default: 80)
        --blocking-severities <list>
                          Severities whose failure makes the run red (default: blocker,critical)
        --no-gates        Leave the traffic light out of the report
        --fail-on yellow  With gate: also fail when the traffic light is yellow
    -h, --help            Show this help
    -v, --version         Show the version
`;

function parseArgs(argv: string[]) {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  const results: string[] = [];
  const aliases: Record<string, string> = { r: 'results', o: 'output', t: 'title', h: 'help', v: 'version' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('-')) {
      const raw = arg.replace(/^-+/, '');
      const [name, inline] = raw.split('=', 2);
      const key = aliases[name] ?? name;
      if (key === 'results') results.push(inline ?? argv[++i] ?? '');
      else if (inline !== undefined) flags[key] = inline;
      else if (['open', 'help', 'version', 'no-gates'].includes(key)) flags[key] = true;
      else flags[key] = argv[++i] ?? '';
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags, results };
}

function historyOption(flags: Record<string, string | boolean>): WriteReportOptions['history'] {
  const storage = flags['history-storage'];
  if (storage === 'git') {
    const branch = typeof flags['history-branch'] === 'string' ? flags['history-branch'] : undefined;
    return { storage: 'git', root: process.cwd(), ...(branch ? { branch } : {}) };
  }
  if (storage !== undefined && storage !== 'local') throw new Error(`Unknown history storage: ${String(storage)}`);
  return typeof flags.history === 'string' && flags.history
    ? { storage: 'local', path: resolve(flags.history) }
    : false;
}

function openInBrowser(file: string): void {
  // No shell involved: the path is passed as a single argument, so special characters in it cannot run commands.
  const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open';
  spawn(command, [file], { stdio: 'ignore', detached: true }).unref();
}

const SEVERITIES: LumynSeverity[] = ['blocker', 'critical', 'normal', 'minor', 'trivial'];

function gatesOption(flags: Record<string, string | boolean>): LumynGateOptions | false {
  if (flags['no-gates']) return false;
  const gates: LumynGateOptions = {};
  for (const [flag, key] of [
    ['green-score', 'greenScore'],
    ['yellow-score', 'yellowScore'],
  ] as const) {
    if (flags[flag] === undefined) continue;
    const value = Number(flags[flag]);
    if (!Number.isFinite(value) || value < 0 || value > 100)
      throw new Error(`--${flag} must be a number from 0 to 100`);
    gates[key] = value;
  }
  if (typeof flags['blocking-severities'] === 'string') {
    const list = flags['blocking-severities']
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const unknown = list.filter((s) => !SEVERITIES.includes(s as LumynSeverity));
    if (unknown.length > 0) throw new Error(`Unknown severity: ${unknown.join(', ')} (use ${SEVERITIES.join(', ')})`);
    gates.blockingSeverities = list as LumynSeverity[];
  }
  return gates;
}

function main(): number {
  const { positional, flags, results } = parseArgs(process.argv.slice(2));
  const command = positional[0];

  if (flags.version) {
    console.log(lumynVersion());
    return 0;
  }
  if (flags.help || !command) {
    console.log(HELP);
    return command || flags.help ? 0 : 1;
  }

  if (command === 'generate') {
    const resultsDir = (results.length > 0 ? results : ['lumyn-results']).map((dir) => resolve(dir));
    const outDir = resolve(String(flags.output ?? 'lumyn-report'));
    if (!existsSync(templatePath())) {
      console.error(`Report template not found: ${templatePath()}`);
      return 1;
    }
    const { report, indexFile } = writeReport({
      resultsDir,
      outDir,
      title: typeof flags.title === 'string' ? flags.title : undefined,
      history: historyOption(flags),
      gates: gatesOption(flags),
    });
    const s = report.stats;
    console.log(
      `\n  ✦ Lumyn report: ${relative(process.cwd(), indexFile)}\n` +
        `    ${s.total} tests · ${s.passed} passed · ${s.failed} failed · ${s.flaky} flaky · ${s.skipped + s.pending} skipped\n` +
        (report.quality ? `    ${describeQuality(report.quality).join('\n    ')}\n` : ''),
    );
    if (flags.open) openInBrowser(indexFile);
    return 0;
  }

  if (command === 'gate') {
    const file = resolve(positional[1] ?? 'lumyn-report', 'report.json');
    if (!existsSync(file)) {
      console.error(`Report not found: ${file}. Generate the report first.`);
      return 1;
    }
    const failOn = flags['fail-on'] ?? 'red';
    if (failOn !== 'red' && failOn !== 'yellow') throw new Error('--fail-on must be red or yellow');
    const { quality } = JSON.parse(readFileSync(file, 'utf8')) as LumynReport;
    if (!quality?.status) {
      console.log('The traffic light is turned off in this report (gates: false): nothing to check.');
      return 0;
    }
    console.log(describeQuality(quality).join('\n'));
    return failsGate(quality, failOn) ? 1 : 0;
  }

  if (command === 'open') {
    const indexFile = resolve(positional[1] ?? 'lumyn-report', 'index.html');
    if (!existsSync(indexFile)) {
      console.error(`Report not found: ${indexFile}. Run \`lumyn generate\` first.`);
      return 1;
    }
    openInBrowser(indexFile);
    return 0;
  }

  console.error(`Unknown command: ${command}\n${HELP}`);
  return 1;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
