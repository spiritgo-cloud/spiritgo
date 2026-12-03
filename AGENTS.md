## Agent skills

### Issue tracker

Local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default canonical labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at repo root). See `docs/agents/domain.md`.

### Standards & design

- Design tokens & layout rules: `DESIGN.md`.
- Judgement-call coding standards: `CODING_STANDARDS.md`.

## Windows worktrees & Vitest

When running Vitest inside a git worktree whose `node_modules` is a Windows NTFS junction to `WEBAPP/node_modules`, invoke `WEBAPP\node_modules\.bin\vitest.cmd run` (or run from a path matching the junction target's drive-letter casing) to avoid duplicate `@vitest/runner` ESM loading.
