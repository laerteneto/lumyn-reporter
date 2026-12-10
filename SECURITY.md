# Security policy

## Supported versions

Security fixes go into the latest release of the five packages (`@lumyn/core`, `@lumyn/cypress`,
`@lumyn/playwright`, `@lumyn/jest` and `@lumyn/vitest`), which always share the same version. Please update to it
before reporting a problem.

## Reporting a vulnerability

Please don't open a public issue for a security problem. Report it in private on GitHub:
[Report a vulnerability](https://github.com/laerteneto/lumyn-reporter/security/advisories/new).

It helps to say which package and version you use, what an attacker can do, and how to reproduce it (a small
project or a results folder is ideal). Once a fix is released, the advisory is published.

## What a report holds

A Lumyn report is a static folder: whoever can open it sees everything in it. Before publishing one (a CI artifact,
GitHub Pages), keep in mind that it holds:

- error messages, steps and console output, and with Cypress the source of each test;
- the address of every request the application made, query string included (never headers or bodies);
- screenshots, videos and the attachments your tests add;
- with replay on, what each page showed: its HTML, its text and what the test typed (password fields are masked).

With the `git` history storage, a short version of each error message is also kept in the history branch of your
repository.
