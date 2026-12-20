# Changelog

## [0.14.5](https://github.com/laerteneto/lumyn-reporter/compare/v0.14.4...v0.14.5) (2026-12-20)


### Bug Fixes

* **webdriverio:** keep what a harder suite showed the report was losing ([#54](https://github.com/laerteneto/lumyn-reporter/issues/54)) ([9aac547](https://github.com/laerteneto/lumyn-reporter/commit/9aac547aea05d690e28169522d0f48e7da71359f))

## [0.14.4](https://github.com/laerteneto/lumyn-reporter/compare/v0.14.3...v0.14.4) (2026-12-20)


### Miscellaneous Chores

* **release:** publish the adapter READMEs with their own images ([#51](https://github.com/laerteneto/lumyn-reporter/issues/51)) ([442ea2d](https://github.com/laerteneto/lumyn-reporter/commit/442ea2d7814640b98b30650a607ebdf40366551a))

## [0.14.3](https://github.com/laerteneto/lumyn-reporter/compare/v0.14.2...v0.14.3) (2026-12-20)


### Bug Fixes

* ship the schema types in @lumyn/core and show Playwright parameters once ([#47](https://github.com/laerteneto/lumyn-reporter/issues/47)) ([7d98e30](https://github.com/laerteneto/lumyn-reporter/commit/7d98e30e693f7d97540fbe5bdad5bb77fc90ef68))

## [0.14.2](https://github.com/laerteneto/lumyn-reporter/compare/v0.14.1...v0.14.2) (2026-12-20)


### Miscellaneous Chores

* **release:** publish the corrected README of the WebdriverIO adapter ([#45](https://github.com/laerteneto/lumyn-reporter/issues/45)) ([0352ec6](https://github.com/laerteneto/lumyn-reporter/commit/0352ec6687d2d1887398391c939bfa6c5186450e))

## [0.14.1](https://github.com/laerteneto/lumyn-reporter/compare/v0.14.0...v0.14.1) (2026-12-20)


### Bug Fixes

* **release:** publish @lumyn/webdriverio with the other packages ([#42](https://github.com/laerteneto/lumyn-reporter/issues/42)) ([4576958](https://github.com/laerteneto/lumyn-reporter/commit/4576958bf7c0d93284ed89defb9abac90f90dfd4))

## [0.14.0](https://github.com/laerteneto/lumyn-reporter/compare/v0.13.0...v0.14.0) (2026-12-20)


### Features

* **webdriverio:** add the WebdriverIO adapter ([#34](https://github.com/laerteneto/lumyn-reporter/issues/34)) ([30fb38c](https://github.com/laerteneto/lumyn-reporter/commit/30fb38c4597519f364f19af3eb211437aa193403))

## [0.13.0](https://github.com/laerteneto/lumyn-reporter/compare/v0.12.1...v0.13.0) (2026-12-18)


### Features

* **report:** export the run as PDF and CSV ([#31](https://github.com/laerteneto/lumyn-reporter/issues/31)) ([e59b885](https://github.com/laerteneto/lumyn-reporter/commit/e59b88521bfa21f9d7afc4bd34752ef2bf159f2a))

## [0.12.1](https://github.com/laerteneto/lumyn-reporter/compare/v0.12.0...v0.12.1) (2026-12-18)


### Bug Fixes

* **report:** tell screen readers what the report shows ([#29](https://github.com/laerteneto/lumyn-reporter/issues/29)) ([0412f59](https://github.com/laerteneto/lumyn-reporter/commit/0412f5938f257a296e1fc4806588ff4f86e2e111))

## [0.12.0](https://github.com/laerteneto/lumyn-reporter/compare/v0.11.3...v0.12.0) (2026-12-18)


### Features

* **report:** refine the report interface ([#26](https://github.com/laerteneto/lumyn-reporter/issues/26)) ([ffdaab2](https://github.com/laerteneto/lumyn-reporter/commit/ffdaab2e28167f4d292f4a5929e1d73e338abbce))

## [0.11.3](https://github.com/laerteneto/lumyn-reporter/compare/v0.11.2...v0.11.3) (2026-12-10)


### Bug Fixes

* **report:** register the keyboard shortcuts with the first render ([#20](https://github.com/laerteneto/lumyn-reporter/issues/20)) ([35b7e6a](https://github.com/laerteneto/lumyn-reporter/commit/35b7e6a59b0bc70bcfafe3fa744b3818914df3a3))

## [0.11.2](https://github.com/laerteneto/lumyn-reporter/compare/v0.11.1...v0.11.2) (2026-12-10)


### Bug Fixes

* harden the Cypress collector, report links and error parsing ([#17](https://github.com/laerteneto/lumyn-reporter/issues/17)) ([6f5b451](https://github.com/laerteneto/lumyn-reporter/commit/6f5b451cc04ae82c8ddc0eb900b53d0557ac6ed1))

## [0.11.1](https://github.com/laerteneto/lumyn-reporter/compare/v0.11.0...v0.11.1) (2026-12-10)


### Bug Fixes

* **report:** close only the enlarged screenshot on Escape, plus UI tests and README fixes ([#14](https://github.com/laerteneto/lumyn-reporter/issues/14)) ([d53a405](https://github.com/laerteneto/lumyn-reporter/commit/d53a4054cc2a0ffe79bdeccdbd31fa9947473ffc))

## [0.11.0](https://github.com/laerteneto/lumyn-reporter/compare/v0.10.0...v0.11.0) (2026-12-10)


### Features

* **report:** overview tabs, error first, and README images with a comparison table ([#12](https://github.com/laerteneto/lumyn-reporter/issues/12)) ([3005311](https://github.com/laerteneto/lumyn-reporter/commit/30053118c31bc60c5efc5e2f74ad6cd2de5017f5))

## [0.10.0](https://github.com/laerteneto/lumyn-reporter/compare/v0.9.0...v0.10.0) (2026-12-10)


### Features

* **lumyn:** quarantine for known failures ([2e732d4](https://github.com/laerteneto/lumyn-reporter/commit/2e732d49d57a592f2d6f5873ad1a6400a7443758))

## [0.9.0](https://github.com/laerteneto/lumyn-reporter/compare/v0.8.0...v0.9.0) (2026-12-10)


### ⚠ BREAKING CHANGES

* **lumyn:** on CI providers other than GitHub Actions the report no longer shows the branch, the commit or a link to the build. The `git` history storage only saves runs by default when the `CI` variable is set (set `CI=true` or pass `push: true` where it is not).

### Features

* **lumyn:** comment the run summary on GitHub pull requests ([3c906a7](https://github.com/laerteneto/lumyn-reporter/commit/3c906a71aefd62c59c672949b9336a10e4e5a9d4))


### Code Refactoring

* **lumyn:** support GitHub Actions only ([bb87aca](https://github.com/laerteneto/lumyn-reporter/commit/bb87aca4f97102702e72ad479974f91c2af08cfa))

## [0.8.0](https://github.com/laerteneto/lumyn-reporter/compare/v0.7.0...v0.8.0) (2026-12-09)


### Features

* **playwright:** replay failed tests inside the report ([5a69c61](https://github.com/laerteneto/lumyn-reporter/commit/5a69c6138b54ccf3a1e42ad1f47f1f6030aff505))


### Bug Fixes

* **cypress:** keep replay times right when a test replaces the clock ([d154635](https://github.com/laerteneto/lumyn-reporter/commit/d15463501b9834dda71bdf5bb8e707eb81a150fc))

## [0.7.0](https://github.com/laerteneto/lumyn-reporter/compare/v0.6.0...v0.7.0) (2026-12-09)


### Features

* **cypress:** replay failed tests inside the report ([507941d](https://github.com/laerteneto/lumyn-reporter/commit/507941da21c929654810785dc70c9469cab66d94))

## [0.6.0](https://github.com/laerteneto/lumyn-reporter/compare/v0.5.0...v0.6.0) (2026-12-09)


### Features

* show the requests of the application in the timeline of a test ([9d3136f](https://github.com/laerteneto/lumyn-reporter/commit/9d3136fd12d05c04595c50225a1e58b87f28ed71))


### Bug Fixes

* **cypress:** complete a request whose answer is reported after the test ([fbdc29f](https://github.com/laerteneto/lumyn-reporter/commit/fbdc29fa9f62c07fc667f39b7f15989cfb4c0cb5))

## [0.5.0](https://github.com/laerteneto/lumyn-reporter/compare/v0.4.0...v0.5.0) (2026-12-09)


### Features

* **report:** show steps, console and screenshots of a test in one timeline ([3fb9708](https://github.com/laerteneto/lumyn-reporter/commit/3fb97087206d9836b7ab16cbdfcbc3f736a85723))

## [0.4.0](https://github.com/laerteneto/lumyn-reporter/compare/v0.3.0...v0.4.0) (2026-12-08)


### Features

* **lumyn:** point out test practices that make tests slow or flaky ([0adefac](https://github.com/laerteneto/lumyn-reporter/commit/0adefac43255027cd355e896e2b5a4097c979478))

## [0.3.0](https://github.com/laerteneto/lumyn-reporter/compare/v0.2.0...v0.3.0) (2026-12-08)


### Features

* **lumyn:** suggest a likely cause and fix for each failure, by rules ([cec1e32](https://github.com/laerteneto/lumyn-reporter/commit/cec1e32221355118d993ade6068c2aa6f765be80))

## [0.2.0](https://github.com/laerteneto/lumyn-reporter/compare/v0.1.0...v0.2.0) (2026-12-08)


### Features

* **lumyn:** hand failures to the user's AI with failures.md and Copy for AI ([2f39978](https://github.com/laerteneto/lumyn-reporter/commit/2f3997895580db415287042c38cc52d722a7998e))

## 0.1.0 (2026-12-08)


### Features

* add Jest and Vitest adapters (phase 2) ([75151a1](https://github.com/laerteneto/lumyn-reporter/commit/75151a1770a3346a3e10f682296f3f9535cfab3b))
* add run history and failure groups (phase 3) ([abd4724](https://github.com/laerteneto/lumyn-reporter/commit/abd4724c9bcb55754eda09a2f914cd1ff85960ce))
* complete phase 1 with custom steps, behaviors and environment ([86bd9fb](https://github.com/laerteneto/lumyn-reporter/commit/86bd9fb2ff84e765d37814138cf1aba17a3869e7))
* **lumyn:** add the health score, the quality gates and lumyn gate ([f37a910](https://github.com/laerteneto/lumyn-reporter/commit/f37a910c8124712cf7b7db550cba25479295549a))
* **lumyn:** keep the history in a branch of the project's repository ([87fcff0](https://github.com/laerteneto/lumyn-reporter/commit/87fcff08eb6ead0038243d1191be37d53ed5ec07))
* **report:** compare each test with its last runs inside the report ([5d0b9ce](https://github.com/laerteneto/lumyn-reporter/commit/5d0b9ce74a8e05d442d81fdef7ec1ba336944196))
* **report:** pick the past run to compare with ([a897db8](https://github.com/laerteneto/lumyn-reporter/commit/a897db89424f6f02df3d25a3fed20c7717f6b5c4))


### Bug Fixes

* address CodeQL findings ([f257cc0](https://github.com/laerteneto/lumyn-reporter/commit/f257cc0ca8003c1fa92915718df4f2917572652f))
* **deps:** override vulnerable transitive dev dependencies ([04d7c84](https://github.com/laerteneto/lumyn-reporter/commit/04d7c84bd6ead8cb89ebca9736b4d7563da72b0c))
* **lumyn:** keep browsers apart on merge and handle partial runs in history ([7e598b7](https://github.com/laerteneto/lumyn-reporter/commit/7e598b7ee6391bf07b4e9d2f6c05e0cd6e490f6c))
