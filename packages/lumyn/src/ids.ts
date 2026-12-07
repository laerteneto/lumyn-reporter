import { createHash } from 'node:crypto';

/** Short, stable hash: the same input always yields the same id (used to track tests across runs). */
export function stableId(...parts: string[]): string {
  return createHash('sha1').update(parts.join('\u0000')).digest('hex').slice(0, 12);
}

export function toPosix(p: string): string {
  return p.split('\\').join('/');
}

/** Extracts `@tags` from a title: "logs in @smoke @auth" → ["smoke", "auth"]. */
export function extractTags(...titles: string[]): string[] {
  const tags = new Set<string>();
  for (const title of titles) {
    for (const match of title.matchAll(/(?:^|\s)@([\w-]+)/g)) tags.add(match[1]);
  }
  return [...tags];
}
