import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { LumynRunInfo, LumynSpecResult } from '@lumyn/core';
import lumyn, { type LumynOptions } from '../src/plugin';
import type { CollectorMessage, TestEndMessage } from '../src/shared/protocol';

type Handler = (...args: any[]) => any;

async function setup(options: LumynOptions = {}) {
  const projectRoot = mkdtempSync(join(tmpdir(), 'lumyn-cy-'));
  const handlers = new Map<string, Handler>();
  const on = (event: string, handler: Handler) => handlers.set(event, handler);
  const config = await lumyn(on as any, { projectRoot, version: '16.5.0', env: {} } as any, {
    generateReport: false,
    ...options,
  });
  const port = (config as any).expose.lumynPort as number;
  const token = (config as any).expose.lumynToken as string;
  /** What the support file does: a POST to the address that carries the token of the run. */
  const post = (body: string, path = `/event/${token}`) =>
    fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body });
  const send = async (message: CollectorMessage) => {
    const response = await post(JSON.stringify(message));
    expect(response.status).toBe(204);
  };
  return { projectRoot, handlers, send, post, port, token, config, resultsDir: join(projectRoot, 'lumyn-results') };
}

const base = (overrides: Partial<TestEndMessage>): TestEndMessage => ({
  type: 'test:end',
  spec: 'cypress/e2e/cart.cy.js',
  titlePath: ['Cart', 'adds'],
  title: 'adds',
  attempt: 0,
  state: 'passed',
  startedAt: 1_000,
  durationMs: 200,
  steps: [],
  console: [],
  ...overrides,
});

describe('@lumyn/cypress plugin (Node side)', () => {
  it('turns browser messages, screenshots and Cypress results into Lumyn files', async () => {
    const { projectRoot, handlers, send, resultsDir } = await setup();
    handlers.get('before:run')!();
    handlers.get('before:spec')!({ relative: 'cypress/e2e/cart.cy.js' });

    // Flaky test: fails, screenshot, then passes on retry, with metadata and a custom attachment.
    const shot = join(projectRoot, 'Cart -- total (failed).png');
    writeFileSync(shot, 'png');
    handlers.get('after:screenshot')!({
      path: shot,
      name: 'Cart -- total (failed)',
      takenAt: new Date().toISOString(),
    });
    await send(
      base({
        titlePath: ['Cart @checkout', 'total'],
        title: 'total',
        state: 'failed',
        error: { name: 'AssertionError', message: 'expected 1 to equal 2' },
      }),
    );
    await send(
      base({
        titlePath: ['Cart @checkout', 'total'],
        title: 'total',
        attempt: 1,
        startedAt: 2_000,
        meta: {
          severity: 'critical',
          owner: 'Ana',
          links: [{ type: 'issue', url: 'https://jira/SHOP-1' }],
          parameters: [{ name: 'items', value: '2' }],
          feature: 'Cart',
        },
        attachments: [{ name: 'cart', contentType: 'application/json', content: '{"items":2}' }],
        requests: [{ method: 'GET', url: 'https://api.shop.test/cart', type: 'fetch', status: 200, startedAt: 2_010 }],
      }),
    );

    handlers.get('after:spec')!(
      { relative: 'cypress/e2e/cart.cy.js', name: 'cart.cy.js' },
      {
        stats: { startedAt: new Date(1_000).toISOString(), duration: 3_000 },
        tests: [
          { title: ['Cart @checkout', 'total'], state: 'passed', attempts: [{ state: 'failed' }, { state: 'passed' }] },
          // Never reached the browser: skipped after a hook failure.
          { title: ['Cart @checkout', 'pays'], state: 'skipped', attempts: [] },
        ],
      },
    );
    handlers.get('after:run')!({ cypressVersion: '16.5.0', browserName: 'chrome', browserVersion: '150' });

    const files = readdirSync(resultsDir);
    const spec = JSON.parse(
      readFileSync(
        join(
          resultsDir,
          files.find((f) => f.startsWith('spec-'))!,
        ),
        'utf8',
      ),
    ) as LumynSpecResult;
    const run = JSON.parse(
      readFileSync(
        join(
          resultsDir,
          files.find((f) => f.startsWith('run-'))!,
        ),
        'utf8',
      ),
    ) as LumynRunInfo;

    expect(spec.relativePath).toBe('cypress/e2e/cart.cy.js');
    const [total, pays] = spec.tests;
    expect(total).toMatchObject({
      status: 'passed',
      flaky: true,
      tags: ['checkout'],
      severity: 'critical',
      owner: 'Ana',
    });
    expect(total.links).toEqual([{ type: 'issue', url: 'https://jira/SHOP-1' }]);
    expect(total).toMatchObject({ feature: 'Cart', parameters: [{ name: 'items', value: '2' }] });
    expect(total.attempts).toHaveLength(2);
    expect(total.attempts[0].screenshots).toHaveLength(1);
    expect(total.attempts[1].screenshots).toHaveLength(0);
    expect(total.attempts[1].requests).toEqual([
      { method: 'GET', url: 'https://api.shop.test/cart', type: 'fetch', status: 200, startedAt: 2_010 },
    ]);
    expect(total.attempts[0].requests).toBeUndefined(); // older support files send none
    const custom = total.attempts[1].attachments![0];
    expect(custom).toMatchObject({ name: 'cart', contentType: 'application/json' });
    expect(readFileSync(join(resultsDir, custom.path), 'utf8')).toBe('{"items":2}');
    expect(pays).toMatchObject({ status: 'skipped', attempts: [] });
    expect(run.environment).toMatchObject({
      framework: { name: 'cypress', version: '16.5.0' },
      browser: { name: 'chrome' },
    });
  });

  it('completes a request whose answer Cypress reported after the attempt was sent', async () => {
    const { projectRoot, handlers, send, resultsDir } = await setup();
    handlers.get('before:run')!();
    handlers.get('before:spec')!({ relative: 'cypress/e2e/cart.cy.js' });

    const open = { method: 'GET', url: 'https://api.shop.test/cart', type: 'fetch', startedAt: 1_010 };
    await send(base({ requests: [{ ...open, url: 'https://api.shop.test/user', status: 200 }, open] }));
    // The next test fails and its screenshot is taken; then the late answer of the first test arrives.
    const shot = join(projectRoot, 'Cart -- pays (failed).png');
    writeFileSync(shot, 'png');
    handlers.get('after:screenshot')!({ path: shot, name: 'Cart -- pays (failed)', takenAt: new Date().toISOString() });
    await send({
      type: 'request:update',
      spec: 'cypress/e2e/cart.cy.js',
      titlePath: ['Cart', 'adds'],
      attempt: 0,
      index: 1,
      request: { ...open, status: 503 },
    });
    await send(base({ titlePath: ['Cart', 'pays'], title: 'pays', state: 'failed', startedAt: 2_000 }));

    handlers.get('after:spec')!(
      { relative: 'cypress/e2e/cart.cy.js', name: 'cart.cy.js' },
      { stats: { startedAt: new Date(1_000).toISOString(), duration: 3_000 }, tests: [] },
    );
    const file = readdirSync(resultsDir).find((name) => name.startsWith('spec-'))!;
    const spec = JSON.parse(readFileSync(join(resultsDir, file), 'utf8')) as LumynSpecResult;
    const [adds, pays] = ['adds', 'pays'].map((title) => spec.tests.find((t) => t.title === title)!);
    expect(adds.attempts[0].requests!.map((r) => r.status)).toEqual([200, 503]);
    // The update did not take the screenshot that belongs to the failing test.
    expect(adds.attempts[0].screenshots).toHaveLength(0);
    expect(pays.attempts[0].screenshots).toHaveLength(1);
  });

  it('stores the recording of an attempt as a replay file and tells the browser when to keep one', async () => {
    const { handlers, send, resultsDir, config } = await setup();
    // The default: record every test, keep the failures.
    expect((config as any).expose.lumynReplay).toBe('on-failure');
    handlers.get('before:run')!();
    handlers.get('before:spec')!({ relative: 'cypress/e2e/cart.cy.js' });

    const events = [
      { type: 4, timestamp: 1_000, data: { href: 'http://localhost/', width: 1000, height: 660 } },
      { type: 2, timestamp: 1_010, data: { node: { type: 0, childNodes: [], id: 1 } } },
      { type: 3, timestamp: 1_800, data: { source: 0 } },
    ];
    await send(base({ state: 'failed', replay: { events } }));
    // No snapshot of the page: nothing a player could show.
    await send(base({ attempt: 1, replay: { events: [events[2]] } }));

    handlers.get('after:spec')!(
      { relative: 'cypress/e2e/cart.cy.js', name: 'cart.cy.js' },
      { stats: { startedAt: new Date(1_000).toISOString(), duration: 3_000 }, tests: [] },
    );
    const file = readdirSync(resultsDir).find((name) => name.startsWith('spec-'))!;
    const spec = JSON.parse(readFileSync(join(resultsDir, file), 'utf8')) as LumynSpecResult;
    const [failed, retry] = spec.tests[0].attempts;
    expect(failed.replay).toMatchObject({ startedAt: 1_000, durationMs: 800, events: 3 });
    expect(readFileSync(join(resultsDir, failed.replay!.path), 'utf8')).toContain('window.__lumynReplay');
    expect(retry.replay).toBeUndefined();
    // The events themselves never go into the results file.
    expect(readFileSync(join(resultsDir, file), 'utf8')).not.toContain('"events":[');
  });

  it('exposes the replay option to the browser', async () => {
    const off = await setup({ replay: false });
    expect((off.config as any).expose.lumynReplay).toBe('off');
    const always = await setup({ replay: 'always' });
    expect((always.config as any).expose.lumynReplay).toBe('always');
  });

  it('answers 400 to invalid messages and 404 to unknown routes, and keeps working', async () => {
    const { handlers, send, post, port } = await setup();
    handlers.get('before:run')!();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const garbage = await post('::error::not json');
    expect(garbage.status).toBe(400);
    // Valid JSON that is not a message of the protocol.
    for (const body of ['[]', '{"type":"test:end"}', JSON.stringify({ ...base({}), type: '::error::other\n' })]) {
      expect((await post(body)).status).toBe(400);
    }
    // The log says what was wrong in words of its own: text of the sender could pass for a line of the CI log.
    const logged = warn.mock.calls.map((call) => call.join(' '));
    warn.mockRestore();
    expect(logged).toEqual([
      '[lumyn] Invalid message from browser: it is not valid JSON.',
      '[lumyn] Invalid message from browser: it is not an object.',
      '[lumyn] Invalid message from browser: it has no spec or no test title.',
      '[lumyn] Invalid message from browser: its type is unknown.',
    ]);
    const unknown = await fetch(`http://127.0.0.1:${port}/other`);
    expect(unknown.status).toBe(404);
    await send(base({}));
  });

  it('only takes messages sent with the token of the run', async () => {
    const { handlers, post, token, resultsDir } = await setup();
    expect(token).toMatch(/^[0-9a-f]{48}$/);
    // Every run gets its own.
    expect((await setup()).token).not.toBe(token);
    handlers.get('before:run')!();
    handlers.get('before:spec')!({ relative: 'cypress/e2e/cart.cy.js' });

    // Any page open in a browser of the machine can reach the port, but not guess the token.
    const forged = JSON.stringify(base({ titlePath: ['Cart', 'forged'], title: 'forged' }));
    for (const path of ['/event', '/event/', `/event/${'0'.repeat(48)}`, `/event/${token}x`, `/event/${token}?a=1`]) {
      expect((await post(forged, path)).status).toBe(404);
    }

    handlers.get('after:spec')!(
      { relative: 'cypress/e2e/cart.cy.js', name: 'cart.cy.js' },
      { stats: { startedAt: new Date(1_000).toISOString(), duration: 3_000 }, tests: [] },
    );
    const file = readdirSync(resultsDir).find((name) => name.startsWith('spec-'))!;
    expect((JSON.parse(readFileSync(join(resultsDir, file), 'utf8')) as LumynSpecResult).tests).toEqual([]);
  });

  it('keeps only the fields of the protocol, so a message cannot set what the plugin works out', async () => {
    const { handlers, send, resultsDir } = await setup();
    handlers.get('before:run')!();
    handlers.get('before:spec')!({ relative: 'cypress/e2e/cart.cy.js' });

    await send({
      ...base({ state: 'failed', error: { name: 'AssertionError', message: 'expected 1 to equal 2' } }),
      // Not part of the protocol: the path of a replay file and fields of the test itself.
      recording: { id: 'x', path: '//attacker.example/x.js', startedAt: 0, durationMs: 1, events: 1 },
      meta: {
        owner: 'Ana',
        status: 'passed',
        flaky: false,
        attempts: [],
        id: 'forged',
        links: [{ type: 'issue', url: 'https://jira/SHOP-1' }, { type: 'issue' }, 'not a link'],
      },
    } as unknown as CollectorMessage);
    // A position that is not a whole number is refused instead of being used as a key of the list.
    const update = { type: 'request:update', spec: 'cypress/e2e/cart.cy.js', titlePath: ['Cart', 'adds'], attempt: 0 };
    const { post } = await setup();
    for (const index of ['__proto__', -1, 1.5]) {
      expect((await post(JSON.stringify({ ...update, index, request: { method: 'GET' } }))).status).toBe(400);
    }

    handlers.get('after:spec')!(
      { relative: 'cypress/e2e/cart.cy.js', name: 'cart.cy.js' },
      {
        stats: { startedAt: new Date(1_000).toISOString(), duration: 3_000 },
        tests: [{ title: ['Cart', 'adds'], state: 'failed', attempts: [{ state: 'failed' }] }],
      },
    );
    const file = readdirSync(resultsDir).find((name) => name.startsWith('spec-'))!;
    const [test] = (JSON.parse(readFileSync(join(resultsDir, file), 'utf8')) as LumynSpecResult).tests;
    expect(test).toMatchObject({ status: 'failed', flaky: false, owner: 'Ana' });
    expect(test.id).not.toBe('forged');
    expect(test.links).toEqual([{ type: 'issue', url: 'https://jira/SHOP-1' }]);
    expect(test.attempts).toHaveLength(1);
    expect(test.attempts[0].replay).toBeUndefined();
  });
});
