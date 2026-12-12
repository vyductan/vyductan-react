# Editor Architecture & Test Gotchas (`@acme/ui/src/components/editor`)

Pointers and non-obvious invariants for the Lexical rich-text & markdown editor (`<Editor format="markdown">`), also bundled from disk by `apps/vscode-md`.

## Key Modules

- **Slash menu & inline boundaries**:
  - [plugins/component-picker-plugin.tsx](../@acme/ui/src/components/editor/plugins/component-picker-plugin.tsx) — anchors the slash session to `{ blockKey, lineIndex }`, arms only in `registerMutationListener(TextNode)` (before `LexicalTypeaheadMenuPlugin` update listeners), disables `/` inside `TableCellNode` and inline code, and gates `"Filter..."` styling via `hasTextAfter`.
  - [utils/text-before-caret.ts](../@acme/ui/src/components/editor/utils/text-before-caret.ts) — single-pass `$caretLineContext()` and `$selectionStartLineContext()` across visual lines separated by soft `LineBreakNode`s.
  - [plugins/table-cell-enter-plugin.tsx](../@acme/ui/src/components/editor/plugins/table-cell-enter-plugin.tsx) & [plugins/inline-code-exit-plugin.tsx](../@acme/ui/src/components/editor/plugins/inline-code-exit-plugin.tsx) — cell Enter navigation and inline code edge caret boundaries.
- **Inbound paste & Notion fixups**:
  - [plugins/notion-table-paste-plugin.tsx](../@acme/ui/src/components/editor/plugins/notion-table-paste-plugin.tsx) orchestrates [utils/notion-plain-table.ts](../@acme/ui/src/components/editor/utils/notion-plain-table.ts) (split/truncated tables, shared `CELL_BULLET_CHARS`, `endsWithRowPipe`) and [utils/notion-paste-checklists.ts](../@acme/ui/src/components/editor/utils/notion-paste-checklists.ts) (Notion `[ ]` / `[x]` lists into `CheckBlockNode`).
  - [plugins/paste-cleanup-plugin.tsx](../@acme/ui/src/components/editor/plugins/paste-cleanup-plugin.tsx), [plugins/markdown-paste-plugin.tsx](../@acme/ui/src/components/editor/plugins/markdown-paste-plugin.tsx), [plugins/plain-text-linebreak-paste-plugin.ts](../@acme/ui/src/components/editor/plugins/plain-text-linebreak-paste-plugin.ts), [plugins/block-copy-paste-plugin.tsx](../@acme/ui/src/components/editor/plugins/block-copy-paste-plugin.tsx), [plugins/drag-drop-paste-plugin.tsx](../@acme/ui/src/components/editor/plugins/drag-drop-paste-plugin.tsx) — every `editor.update(...)` reachable from a `PASTE_COMMAND` handler must pass `{ tag: PASTE_TAG }` (or `{ tag: HISTORY_MERGE_TAG }` for async follow-ups), enforced by [plugins/paste-update-tag.structure.test.ts](../@acme/ui/src/components/editor/plugins/paste-update-tag.structure.test.ts).
- **Markdown transformers & cycle safety**:
  - [transformers/markdown-transformers.ts](../@acme/ui/src/components/editor/transformers/markdown-transformers.ts), [transformers/markdown-table-transformer.ts](../@acme/ui/src/components/editor/transformers/markdown-table-transformer.ts), [transformers/markdown-document-export.ts](../@acme/ui/src/components/editor/transformers/markdown-document-export.ts), and [transformers/markdown-transformer-cycle.test.ts](../@acme/ui/src/components/editor/transformers/markdown-transformer-cycle.test.ts).

## Browser Test Gotchas & Tools

- **Selecting a table cell**: `$createTableNodeWithDimensions` nests `TableRowNode -> TableCellNode -> ParagraphNode -> TextNode`, so `table.getFirstDescendant()` lands on a `TextNode` rather than `TableCellNode`. Select the first cell via `table.getFirstChildOrThrow<ElementNode>().getFirstChildOrThrow<ElementNode>().selectStart()`.
- **Typing inside inline code**: `codeText.select(0, 0)` leaves `selection.format = 0` (plain text outside code); copy `selection.setFormat(codeText.getFormat())` so typed characters inherit inline code ([inline-code-exit.browser.test.tsx](../@acme/ui/src/components/editor/plugins/inline-code-exit.browser.test.tsx)).
- **Notion clipboard capture & replay**: `pnpm -F @acme/ui clipboard:dump --out /tmp/notion.json` ([dump-clipboard.mjs](../@acme/ui/scripts/dump-clipboard.mjs)) and `NOTION_CLIPBOARD_FILE=/tmp/notion.json pnpm -F @acme/ui test:browser src/components/editor/plugins/notion-table-paste.browser.test.tsx` ([notion-table-paste.browser.test.tsx](../@acme/ui/src/components/editor/plugins/notion-table-paste.browser.test.tsx)).
- **Review rules**: [CODING_STANDARDS.md](../CODING_STANDARDS.md) (consulted during `/code-review`).
