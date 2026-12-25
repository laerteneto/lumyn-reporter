# Pitfalls: history and its storage

Read this before changing the history (`history.ts`, `history-git.ts`). Add new pitfalls of this area here.

- **History and partial runs**: each test is compared with the last run that included it, and a test is "removed"
  only when its spec file ran again without it (history runs store `specs` and, per test, the index `p`). Never go
  back to comparing only with the previous run: a run of one file would mark the rest of the suite as removed.
- **`git` history storage** (`history-git.ts`): plumbing only, in the project's own repository. A temporary
  `GIT_INDEX_FILE` builds the commit (`read-tree`, `hash-object`, `update-index`, `write-tree`, `commit-tree`), so the
  user's index and working tree are never touched. `fetch` uses `--refmap=` (only FETCH_HEAD) and `--depth=1` only
  when the clone is already shallow (it would turn a full clone shallow). A push still updates
  `refs/remotes/origin/lumyn-history`, like any push. Every git call sets `GIT_TERMINAL_PROMPT=0` so nothing waits
  for a password. Tests use a local bare repository as the remote (`history-git.test.ts`) and clear
  `GITHUB_BASE_REF`, which feeds the base branch.
