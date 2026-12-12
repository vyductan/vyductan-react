# Repository Overview (`vyductan-react`)

Work directly in the current workspace (avoid Git worktrees) and use `pnpm` / `pnpm dlx` for package management and scripts.

## Navigation

| Document | Purpose | When to read |
| :--- | :--- | :--- |
| [apps/AGENTS.md](./apps/AGENTS.md) | App entrypoints (`www`, `manager`, `tauri`, `vite-app`) | Working inside an application package |
| [@acme/AGENTS.md](./@acme/AGENTS.md) | Shared workspace packages | Adjusting shared tooling or UI packages |
| [@acme/ui/AGENTS.md](./@acme/ui/AGENTS.md) | `@acme/ui` component library & editor pointers | Editing UI components, Lexical plugins, or tests |
| [docs/editor-architecture.md](./docs/editor-architecture.md) | Lexical editor pipelines (slash/typeahead, paste, markdown) & browser-test gotchas | Editing `@acme/ui` editor plugins, transformers, or browser tests |
| [CODING_STANDARDS.md](./CODING_STANDARDS.md) | Review-stage judgement calls for `/code-review` | During code review (not needed upfront) |
| [GLOSSARY.md](./GLOSSARY.md) | Canonical domain vocabulary (`Field binding`, `Presenter`, `Size tier`) | Naming props, APIs, proposals, or tests |

## Operational

- Targeted UI unit tests (jsdom): `pnpm -F @acme/ui test:unit <path>`
- Targeted UI browser tests (Chromium): `pnpm -F @acme/ui test:browser <path>`
- Workspace checks (`package.json` owns all scripts): `pnpm lint`, `pnpm format`, `pnpm typecheck`
