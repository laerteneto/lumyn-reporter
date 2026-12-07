import { describe, expect, it, vi } from 'vitest';
import { composeOn } from '../src/compose';

function fakeOn() {
  const registered = new Map<string, Array<(...args: any[]) => any>>();
  // Like Cypress' `on`: listeners are functions, except `task`, which takes an object of tasks.
  const on = (event: string, listener: any) => {
    registered.set(event, [...(registered.get(event) ?? []), listener]);
  };
  return { on, registered };
}

describe('composeOn', () => {
  it('runs every listener of the same event, in order', async () => {
    const { on, registered } = fakeOn();
    const composed = composeOn(on);
    const calls: string[] = [];
    composed('after:spec', () => void calls.push('first'));
    composed('after:spec', async () => {
      await Promise.resolve();
      calls.push('second');
    });
    expect(registered.get('after:spec')).toHaveLength(1);
    await registered.get('after:spec')![0]({ relative: 'a.cy.js' }, {});
    expect(calls).toEqual(['first', 'second']);
  });

  it('chains launch options through before:browser:launch', async () => {
    const { on, registered } = fakeOn();
    const composed = composeOn(on);
    composed('before:browser:launch', (_browser: unknown, options: { args: string[] }) => ({
      args: [...options.args, '--a'],
    }));
    composed('before:browser:launch', () => undefined);
    composed('before:browser:launch', (_browser: unknown, options: { args: string[] }) => ({
      args: [...options.args, '--b'],
    }));
    const result = await registered.get('before:browser:launch')![0]({ name: 'chrome' }, { args: [] });
    expect(result).toEqual({ args: ['--a', '--b'] });
  });

  it('merges after:screenshot changes', async () => {
    const { on, registered } = fakeOn();
    const composed = composeOn(on);
    const seen = vi.fn();
    composed('after:screenshot', () => ({ path: '/moved.png' }));
    composed('after:screenshot', (details: { path: string }) => {
      seen(details.path);
      return undefined;
    });
    const result = await registered.get('after:screenshot')![0]({ path: '/original.png', name: 'x' });
    expect(seen).toHaveBeenCalledWith('/moved.png');
    expect(result).toEqual({ path: '/moved.png' });
  });

  it('passes task maps straight to Cypress (which merges them)', () => {
    const { on, registered } = fakeOn();
    const composed = composeOn(on);
    composed('task', { a: () => 1 });
    composed('task', { b: () => 2 });
    expect(registered.get('task')).toHaveLength(2);
  });
});
