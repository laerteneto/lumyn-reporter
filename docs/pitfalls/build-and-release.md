# Pitfalls: build and release

Read this before changing the build, the published types, a release, a new package or a merge. Add new pitfalls of this area here.

- **Published types** (`scripts/check-published-types.mjs`, run at the end of `pnpm build`). `@lumyn/schema` is
  private, so its types have to be inlined into `@lumyn/core`'s `index.d.ts`. tsup only finds a package named in
  `dts.resolve` through the `types` entry of its `package.json` (it ignores `exports`), and only follows the
  relative imports that `dts.resolve` matches too. Until 0.14.2 neither was in place, the type file imported
  `@lumyn/schema` and every Lumyn type was `any` in a user's project (an error with `skipLibCheck` off). The
  `types` entry is `packages/schema/types.ts`, a file that only re-exports `src/index.ts`: tsup reaches the entry
  through the `node_modules` link and the other files by their real path, so with `src/index.ts` as the entry
  each type was declared twice. The check fails the build when a type file of a published package imports
  something that is not a Node built-in, a file of the package or one of its dependencies. The demos never see
  this, since they run from the source.
- **Releasing a new package (learned with `@lumyn/webdriverio`, Dec 2026).** The order that works: merge the
  package; let the release that carries it go out for the packages already in `release.yml` (the new one may
  depend on a core that is only in that release); publish the first version of the new package by hand, from
  `main` at the release commit (`pnpm --dir packages/<name> pack`, then `npm publish <tarball> --access public`);
  add its trusted publisher on npmjs.com (repository `laerteneto/lumyn-reporter`, workflow `release.yml`, "Allow
  npm publish" ticked, since the workflow runs `npm publish`); add the package to the pack loop of `release.yml`;
  and release once more. npm keeps a new trusted publisher as "Pending validation" and wants one publish through
  it within two days, so that last release cannot wait for a real fix: the pull request that adds the package to
  the loop has to be a `fix:`. Between the release and the publish by hand the released README names a package
  that is not on npm yet, so do the two one after the other.
- **Squash merges and the commit title.** For a pull request with a single commit GitHub writes the squash commit
  from that commit's message, not from the title of the pull request: renaming the pull request changes nothing.
  Pass the title when merging (`gh pr merge <n> --squash --subject "<title>" --body ""`). A `fix:` pull request
  whose commit said `ci:` landed as `ci:` this way, and release-please opened no release.
- **A README on npm only changes with a new version.** npm shows the README packed inside each published
  version, and release-please makes no release out of `docs:` commits. To publish a README fix without waiting
  for a `fix:` or `feat:`, land a commit whose body has the footer `Release-As: <version>`: release-please then
  opens that release. With a squash merge, the footer has to be in the body given to the merge
  (`gh pr merge <n> --squash --subject "<title>" --body "Release-As: <version>"`). Done for 0.14.2, after the
  note "not published yet" went out in the README of `@lumyn/webdriverio` 0.14.0 and 0.14.1, and for 0.14.4, so
  that each adapter README on npm shows the image of its own framework.
- **Do not override `domutils` to version 4 while `cheerio` is at 1.2.0 (Jan 2027).** `cheerio` comes with
  `webdriverio`, only in the demos and as the peer dependency of `@lumyn/webdriverio`. The security alerts of
  `domutils` ask for 4.1.0, and with it `pnpm audit` is clean but every selector of `cheerio` throws
  `adapter.isTag is not a function`: `css-select` 5 expects functions that `domutils` 4 no longer exports, and
  `css-select` 7 no longer exports what `cheerio-select` 2.1.0 imports. `parse5` 8 and `css-what` 8 work and are
  overridden in `pnpm-workspace.yaml`. Add `domutils` there only once `cheerio` accepts it.
