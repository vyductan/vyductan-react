"use client";

import type { TableNode } from "@lexical/table";
import type { ElementNode, LexicalNode } from "lexical";
import { useEffect } from "react";
import { $isLinkNode } from "@lexical/link";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $createTableRowNode,
  $isTableCellNode,
  $isTableNode,
  $isTableRowNode,
} from "@lexical/table";
import { $dfs, mergeRegister } from "@lexical/utils";
import {
  $isElementNode,
  $isRangeSelection,
  $setSelection,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_HIGH,
  PASTE_COMMAND,
  SELECTION_INSERT_CLIPBOARD_NODES_COMMAND,
} from "lexical";

import type { PlainTableRow } from "../utils/notion-plain-table";
import { $createTableCell } from "../transformers/markdown-table-transformer";
import {
  buildNotionEmptyBlockPlan,
  isNotionClipboardHtml,
  NOTION_BLOCKS_MIME,
} from "../utils/notion-empty-blocks";
import { $convertNotionChecklists } from "../utils/notion-paste-checklists";
import { $restoreNotionEmptyBlocks } from "../utils/notion-paste-empty-blocks";
import {
  endsWithRowPipe,
  hasSplitRows,
  notionPlainTables,
} from "../utils/notion-plain-table";

/**
 * Mends what Notion's HTML copy breaks, from its plain-text and block-tree copies:
 *
 * - A cell of several lines came as a row for each line (or truncated
 *   mid-table into `<pre><code>` and `<p>` when nested bullets indented 4+
 *   spaces). The plain text keeps each cell whole, so the table's rows — and
 *   any spilled siblings whose non-empty lines complete the table — are remade
 *   from it.
 * - Notion puts to-dos on the HTML clipboard as `<ul><li>[ ]  ...</li></ul>`,
 *   which are converted to CheckBlockNodes.
 * - A file name (`MEMORY.md`) came linked to `http://MEMORY.md`: Notion took
 *   it for a site. Where the plain text has no such address, it is words.
 * - Empty text blocks between blocks are omitted or collapsed in Notion's
 *   HTML export, so blank paragraphs are restored from Notion's block tree
 *   (or plain text fallback).
 */
export function NotionTablePastePlugin(): null {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    // The Notion clipboard payload on its way in: its nodes reach
    // SELECTION_INSERT_CLIPBOARD_NODES_COMMAND in the same update.
    let pending: { plain: string; blocksJson: string } | undefined;

    return mergeRegister(
      editor.registerCommand(
        PASTE_COMMAND,
        (event) => {
          pending = undefined;
          if (!("clipboardData" in event) || !event.clipboardData) return false;
          const html = event.clipboardData.getData("text/html");
          const blocksJson = event.clipboardData.getData(NOTION_BLOCKS_MIME);
          if (!isNotionClipboardHtml(html) && !blocksJson) return false;
          pending = {
            plain: event.clipboardData.getData("text/plain"),
            blocksJson,
          };
          queueMicrotask(() => {
            pending = undefined;
          });
          return false;
        },
        COMMAND_PRIORITY_CRITICAL,
      ),
      editor.registerCommand(
        SELECTION_INSERT_CLIPBOARD_NODES_COMMAND,
        ({ nodes, selection }) => {
          const payload = pending;
          pending = undefined;
          if (payload === undefined) return false;
          const { plain, blocksJson } = payload;
          // A cell is read from markdown, which moves the caret into it — a
          // cell not in the document yet — and moves it on this very
          // selection, the one the paste then goes in at. Put it back.
          const at = $isRangeSelection(selection)
            ? {
                anchor: [
                  selection.anchor.key,
                  selection.anchor.offset,
                  selection.anchor.type,
                ] as const,
                focus: [
                  selection.focus.key,
                  selection.focus.offset,
                  selection.focus.type,
                ] as const,
              }
            : undefined;
          $mendTables(nodes, notionPlainTables(plain));
          if (at && $isRangeSelection(selection)) {
            selection.anchor.set(...at.anchor);
            selection.focus.set(...at.focus);
            $setSelection(selection);
          }
          $convertNotionChecklists(nodes);
          $unlinkFileNames(nodes, plain);
          $restoreNotionEmptyBlocks(
            nodes,
            buildNotionEmptyBlockPlan({ blocksJson, plain }),
          );
          // Only mended: the paste goes on as usual.
          return false;
        },
        COMMAND_PRIORITY_HIGH,
      ),
    );
  }, [editor]);

  return null;
}

function $descendants(nodes: LexicalNode[]): LexicalNode[] {
  return nodes.flatMap((node) => $dfs(node).map(({ node: inner }) => inner));
}

function $mendTableNode(
  table: TableNode,
  rows: PlainTableRow[] | undefined,
  siblingsAfter: LexicalNode[],
  removeSpilled: (spilled: LexicalNode[]) => void,
): boolean {
  if (!rows || !hasSplitRows(rows)) return false;
  const spilled = $findSpilledSiblings(table, siblingsAfter, rows);
  if (!spilled) return false;
  $remakeRows(table, rows);
  if (spilled.length > 0) removeSpilled(spilled);
  return true;
}

function $mendTablesInElement(
  parent: ElementNode,
  nextTableRows: () => PlainTableRow[] | undefined,
) {
  let child = parent.getFirstChild();
  while (child) {
    if ($isTableNode(child)) {
      let next = child.getNextSibling();
      $mendTableNode(
        child,
        nextTableRows(),
        child.getNextSiblings(),
        (spilled) => {
          next = spilled.at(-1)!.getNextSibling();
          for (const node of spilled) node.remove();
        },
      );
      child = next;
      continue;
    }
    if ($isElementNode(child)) {
      $mendTablesInElement(child, nextTableRows);
    }
    child = child.getNextSibling();
  }
}

function $mendTables(nodes: LexicalNode[], tables: PlainTableRow[][]) {
  if (tables.length === 0) return;
  let tableIndex = 0;
  const nextTableRows = () => tables[tableIndex++];

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    if ($isTableNode(node)) {
      $mendTableNode(node, nextTableRows(), nodes.slice(i + 1), (spilled) => {
        nodes.splice(i + 1, spilled.length);
      });
    } else if ($isElementNode(node)) {
      $mendTablesInElement(node, nextTableRows);
    }
  }
}

const $nonEmptyLineCount = (node: LexicalNode): number =>
  $isTableNode(node)
    ? node.getChildrenSize()
    : node
        .getTextContent()
        .split("\n")
        .filter((line) => line.trim() !== "").length;

function $findSpilledSiblings(
  table: TableNode,
  siblingsAfter: LexicalNode[],
  rows: PlainTableRow[],
): LexicalNode[] | null {
  const expectedLines = rows.reduce((sum, row) => sum + row.lines, 0);
  const tableRows = table.getChildrenSize();
  if (tableRows === expectedLines) return [];
  if (tableRows > expectedLines) return null;

  let lines = tableRows;
  const spilled: LexicalNode[] = [];
  let lastNonEmpty: LexicalNode | undefined;
  for (const sibling of siblingsAfter) {
    const count = $nonEmptyLineCount(sibling);
    spilled.push(sibling);
    if (count > 0) {
      lastNonEmpty = sibling;
      lines += count;
    }
    if (lines >= expectedLines) break;
  }
  if (lines !== expectedLines) return null;
  if (!lastNonEmpty || !endsWithRowPipe(lastNonEmpty.getTextContent())) {
    return null;
  }
  return spilled;
}

function $remakeRows(table: TableNode, rows: PlainTableRow[]) {
  const columns = Math.max(...rows.map((row) => row.cells.length));
  // The header row keeps its header cells.
  const firstRow = table.getFirstChild();
  const headerStates = $isTableRowNode(firstRow)
    ? firstRow
        .getChildren()
        .map((cell) => ($isTableCellNode(cell) ? cell.getHeaderStyles() : 0))
    : [];
  const remade = rows.map((row, rowIndex) => {
    const tableRow = $createTableRowNode();
    for (let column = 0; column < columns; column++) {
      const cell = $createTableCell(row.cells[column] ?? "");
      if (rowIndex === 0) cell.setHeaderStyles(headerStates[column] ?? 0);
      tableRow.append(cell);
    }
    return tableRow;
  });
  for (const child of table.getChildren()) child.remove();
  table.append(...remade);
}

function $unlinkFileNames(nodes: LexicalNode[], plain: string) {
  for (const link of $descendants(nodes).filter($isLinkNode)) {
    const url = link.getURL();
    const words = link.getTextContent();
    if (url !== `http://${words}` || plain.includes(url)) continue;
    for (const child of link.getChildren()) link.insertBefore(child);
    link.remove();
  }
}
