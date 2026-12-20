// Fails when a type file of a published package imports something its users cannot install: a module that is
// neither a Node built-in, nor a file of the package, nor one of its dependencies or peer dependencies.
// That is how the types of @lumyn/core went out broken until 0.14.2: its index.d.ts imported the private
// @lumyn/schema, so every Lumyn type was `any` (or an error, with `skipLibCheck` off) in a user's project.
// Runs at the end of `pnpm build`.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join } from 'node:path';

const root = join(import.meta.dirname, '..');
const packages = ['lumyn', 'cypress', 'playwright', 'webdriverio', 'jest', 'vitest'];
const problems = [];
// shortcut: @lumyn/jest's reporter types import these two packages, which Jest installs but the adapter does not
// list. npm and Yarn hoist them, so they resolve; under pnpm they do not, and those types become `any`. Nobody
// imports the reporter class in their own code today. Upgrade (inline them or list them) if that changes.
const transitive = { '@lumyn/jest': ['@jest/test-result', '@jest/types'] };

/** The package a module specifier belongs to: `@scope/name/sub` is `@scope/name`, `name/sub` is `name`. */
function packageOf(specifier) {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

for (const folder of packages) {
  const dir = join(root, 'packages', folder);
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const installed = new Set([
    pkg.name,
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.peerDependencies ?? {}),
    ...(transitive[pkg.name] ?? []),
  ]);
  const files = readdirSync(join(dir, 'dist')).filter((file) => /\.d\.[cm]?ts$/.test(file));
  if (files.length === 0) problems.push(`${pkg.name}: no type file in dist`);

  for (const file of files) {
    const text = readFileSync(join(dir, 'dist', file), 'utf8');
    const specifiers = [...text.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);
    for (const specifier of new Set(specifiers)) {
      if (specifier.startsWith('node:') || builtinModules.includes(specifier)) continue;
      if (specifier.startsWith('.')) {
        const target = join(dirname(join(dir, 'dist', file)), specifier);
        const found = ['', '.d.ts', '.d.cts', '.d.mts', '.js', '.cjs'].some((ext) => existsSync(target + ext));
        if (!found) problems.push(`${pkg.name}: dist/${file} imports "${specifier}", which is not in dist`);
      } else if (!installed.has(packageOf(specifier))) {
        problems.push(`${pkg.name}: dist/${file} imports "${specifier}", which is not a dependency of the package`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error(`The published types are broken:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
  process.exit(1);
}
console.log(`Published types OK: ${packages.length} packages import only what their users can install.`);
