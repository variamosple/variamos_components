# Contributing to @variamosple/variamos-components

Thank you for contributing to the shared React component library for VariaMos front ends.

## Prerequisites

- **Node.js 26** (pinned in `.nvmrc` and `.mise.toml`)

Install dependencies strictly from the lockfile:

```bash
npm ci
```

## Compatibility rules

This package is published publicly on npm and consumed by both React 18 (CRA 5) and React 19 (Vite) applications:

- Keep `react` and `react-dom` compatibility across versions 18 and 19 (CI tests both).
- Export all public components, hooks, types, and constants from the package root (`lib/main.ts`).
- Keep `README.md` accurate: a unit test verifies that every export-like symbol mentioned in `README.md` is actually exported by the package.
- Document any consumer action or behavioral change in `MIGRATION.md`.
- Never silence a linter or type rule with inline comments (`scripts/check-suppressions.mjs` blocks them).

## Verification before opening a PR

Run the same checks enforced in CI:

```bash
npm run typecheck
npm run lint
npm run spell
npm run find-deadcode
npm test
npm run build
npm run check-package
```

## Commits & Pull Requests

- Use **Conventional Commits** in English (`type(scope): imperative summary`, max 72 characters, enforced by `commitlint`).
- Keep PRs focused on one coherent change and fill out the Dual-Audience PR template completely.
- Never include private tracking IDs or internal-only references in `README.md`, `MIGRATION.md`, commits, or PR descriptions.
