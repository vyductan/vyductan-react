# Coding Standards (`vyductan-react`)

Review-stage judgement calls checked during `/code-review`. Read on review, not during implementation. Formatting, ESLint rules, and TypeScript strictness are enforced by tooling and omitted here.

1. **Lexical `$` prefix:** Prefix every helper that reads or writes Lexical node or editor state (`$is*`, `$get*`, `$create*`, `node.getChildren()`, etc.) with `$` so Lexical-context calls stand apart from pure DOM/string helpers.
2. **Markdown & paste round-trip verification:** Tests for editor paste handlers or markdown transformers must assert node structure and full round-trip invariance (`$convertToMarkdownDocument()` → `markdownToLexicalContent()` → `lexicalContentToMarkdown()`), not only substring `.toContain(...)` checks.
3. **Acyclic leaf utilities for shared markdown/paste tokens:** Keep tokens and predicates shared between paste plugins and markdown transformers (e.g., `CELL_BULLET_CHARS`, `endsWithRowPipe`) in zero-import leaf modules under `@acme/ui/src/components/editor/utils/`. Never import across `editor/transformers/` modules (`markdown-transformer-cycle.test.ts`).
4. **Cohesive paste fixups:** Separate distinct clipboard fixups (e.g., table mending vs. checklist conversion) into dedicated helpers under `@acme/ui/src/components/editor/utils/` so paste plugins stay thin orchestrators.
5. **Preserve vendor shadcn boundary:** Keep `@acme/ui/src/shadcn/` unmodified vendor primitives; implement behavior fixes in wrapper components outside `shadcn/`.
