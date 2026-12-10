# CLAUDE.md (`vyductan-react`)

Monorepo managed with TurboRepo and PNPM workspaces. Always use `pnpm` and `pnpm dlx`.

## Navigation

- [AGENTS.md](./AGENTS.md) — package navigation and fast targeted test commands
- [CODING_STANDARDS.md](./CODING_STANDARDS.md) — review-stage coding standards (consult during `/code-review`)
- [GLOSSARY.md](./GLOSSARY.md) — canonical domain vocabulary
- [package.json](./package.json) — authoritative root Turbo scripts (`dev`, `build`, `lint`, `typecheck`, `format`, `test`)

## Non-obvious environment rules

- `pnpm install` runs `pnpm lint:ws` (`sherif`) in `postinstall` to enforce workspace dependency alignment.
- `@acme/ui` splits Vitest into separate projects (`vitest.config.ts`): `test:unit` (jsdom, ~2s targeted), `test:browser` (Chromium Playwright), `test:touch`, and `test:storybook`.
- `apps/www` loads root `../../.env` via `pnpm with-env ...` and serves dev on port `4000`.
- Root `lint` and `typecheck` run through Turbo and depend on upstream `^build` outputs (`turbo.json`).
