import type { Page } from '@playwright/test';
// The built package, as published: the report must work with the code and the template people install.
import { stableId, type LumynAttempt, type LumynTest } from '../dist/index.js';

// A 1×1 PNG: enough to check that attachments load from the folder next to the report.
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

export const attempt = (overrides: Partial<LumynAttempt> = {}): LumynAttempt => ({
  index: 0,
  status: 'passed',
  startedAt: 1_800_000_000_000,
  durationMs: 1_200,
  steps: [],
  screenshots: [],
  ...overrides,
});

export function makeTest(spec: string, title: string, overrides: Partial<LumynTest> = {}): LumynTest {
  const titlePath = ['Shop', title];
  return {
    id: stableId(spec, ...titlePath),
    title,
    titlePath,
    fullTitle: titlePath.join(' › '),
    status: 'passed',
    flaky: false,
    durationMs: 1_200,
    tags: [],
    attempts: [attempt()],
    ...overrides,
  };
}

/** Fails the test on any script error or console error: a report that opens with errors is a broken report. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

/**
 * Visible text below WCAG 2.2 AA contrast (4.5:1, or 3:1 for large text) on the page as it is now. The background is
 * worked out by stacking the backgrounds of the ancestors, so translucent tints count. Text hidden from everyone,
 * screen-reader-only text, disabled controls, code blocks (always dark) and frames (the recorded page) are skipped.
 * Colours change with a short transition, so it waits for the running ones to end: a fixed wait is too short on a
 * slow machine.
 */
export function lowContrastText(page: Page): Promise<Array<{ text: string; ratio: number }>> {
  return page.evaluate(async () => {
    // One transition can start another (a colour inherited from the parent), so look again until none is left.
    const transitions = () => document.getAnimations().filter((animation) => animation instanceof CSSTransition);
    for (let running = transitions(); running.length > 0; running = transitions()) {
      await Promise.allSettled(running.map((animation) => animation.finished));
    }
    const canvas = document.createElement('canvas').getContext('2d')!;
    const rgba = (color: string): number[] => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (top: number[], below: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + below[i] * (1 - top[3]));
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const backgroundOf = (element: Element) => {
      const layers: number[][] = [];
      for (let e: Element | null = element; e; e = e.parentElement) {
        const color = rgba(getComputedStyle(e).backgroundColor);
        if (color[3] > 0) layers.push(color);
        if (color[3] >= 0.99) break;
      }
      let base = rgba(getComputedStyle(document.body).backgroundColor);
      for (const layer of layers.reverse()) base = over(layer, base);
      return base;
    };
    const failures: Array<{ text: string; ratio: number }> = [];
    const seen = new Set<Element>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const element = node.parentElement;
      if (!node.textContent?.trim() || !element || seen.has(element)) continue;
      seen.add(element);
      if (element.closest('.sr-only, [aria-hidden="true"], pre, iframe, :disabled')) continue;
      const box = element.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const style = getComputedStyle(element);
      const background = backgroundOf(element);
      const color = rgba(style.color);
      const text = over([color[0], color[1], color[2], color[3] * Number(style.opacity)], background);
      const [a, b] = [luminance(text), luminance(background)];
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (Number(style.fontWeight) >= 700 && size >= 18.66);
      if (ratio < (large ? 3 : 4.5)) failures.push({ text: node.textContent.trim().slice(0, 40), ratio });
    }
    return failures;
  });
}
