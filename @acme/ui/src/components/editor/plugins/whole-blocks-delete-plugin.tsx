"use client";

import type { LexicalNode } from "lexical";
import { useEffect } from "react";
import {
  $getClipboardDataFromSelection,
  setLexicalClipboardDataTransfer,
} from "@lexical/clipboard";
import { $isListItemNode, $isListNode } from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { mergeRegister } from "@lexical/utils";
import {
  $createParagraphNode,
  $createRangeSelection,
  $getRoot,
  $isElementNode,
  $isRootOrShadowRoot,
  COMMAND_PRIORITY_LOW,
  COMMAND_PRIORITY_NORMAL,
  COPY_COMMAND,
  CUT_COMMAND,
  KEY_BACKSPACE_COMMAND,
  KEY_DELETE_COMMAND,
} from "lexical";

import { $lines, $wholeSelectedLines } from "../utils/block-selection";

/** Put the caret at the start of `line`, or the end of it with `atEnd`. */
function $caretTo(line: LexicalNode, atEnd: boolean) {
  if ($isElementNode(line)) {
    if (atEnd) line.selectEnd();
    else line.selectStart();
  } else if (atEnd) {
    line.selectNext(0, 0);
  } else {
    line.selectPrevious();
  }
}

/**
 * Remove `node`, then any list or holder item it leaves empty.
 *
 * Its ancestors are taken first: removing the last item of a list, Lexical
 * removes the list too, and walking up from there found no parent — the
 * holder above stayed, a bare bullet.
 */
function $removeLine(node: LexicalNode) {
  const ancestors: LexicalNode[] = [];
  for (
    let parent = node.getParent();
    parent && !$isRootOrShadowRoot(parent);
    parent = parent.getParent()
  ) {
    ancestors.push(parent);
  }
  node.remove();
  for (const ancestor of ancestors) {
    if (!$isListNode(ancestor) && !$isListItemNode(ancestor)) break;
    if (!ancestor.isAttached()) continue;
    if (ancestor.getChildrenSize() > 0) break;
    ancestor.remove();
  }
}

/** A selection over the whole of the lines from `first` to `last`. */
function $wholeLines(first: LexicalNode, last: LexicalNode) {
  const selection = $createRangeSelection();
  selection.anchor.set(first.getKey(), 0, "element");
  selection.focus.set(
    last.getKey(),
    $isElementNode(last) ? last.getChildrenSize() : 0,
    "element",
  );
  return selection;
}

/**
 * Backspace or Delete on lines selected whole — from the first one's start
 * to the last one's end — takes them away as lines. The browser's delete
 * took the text between the ends and joined what was left of the last
 * block into the first: a heading after a quote came out a line of the
 * quote. Lines selected only in part are left to it, as in Notion: the
 * words selected go, the rest stay.
 *
 * The caret goes to the start of the line after them, or the end of the one
 * before when they were the last; a page left empty gets an empty line.
 */
export function WholeBlocksDeletePlugin(): null {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    const onDelete = (event: KeyboardEvent | null) => {
      const selected = $wholeSelectedLines();
      if (selected.length === 0) return false;
      event?.preventDefault();

      const lines = $lines();
      const gone = new Set(selected.map((line) => line.getKey()));
      const lastIndex = lines.findIndex((line) => line.is(selected.at(-1)!));
      const firstIndex = lines.findIndex((line) => line.is(selected[0]!));
      // Lines nested in a selected one go with it; the next line left is
      // the first that is not inside the selection.
      const after = lines
        .slice(lastIndex + 1)
        .find((line) => !selected.some((s) => s.isParentOf(line)));
      const before = lines
        .slice(0, firstIndex)
        .reverse()
        .find((line) => !gone.has(line.getKey()));

      if (after) $caretTo(after, false);
      else if (before) $caretTo(before, true);
      for (const line of selected) {
        if (line.isAttached()) $removeLine(line);
      }
      if ($getRoot().getChildrenSize() === 0) {
        const paragraph = $createParagraphNode();
        $getRoot().append(paragraph);
        paragraph.select();
      } else if (!after && !before) {
        $getRoot().selectStart();
      }
      return true;
    };
    // Copy and Cut take lines selected whole as lines too: their copy keeps
    // each line's kind (a to-do, a heading), and the cut takes them as
    // Delete does.
    const onClipboard = (
      event: ClipboardEvent | KeyboardEvent | null,
      cut: boolean,
    ) => {
      if (!(event instanceof ClipboardEvent) || !event.clipboardData) {
        return false;
      }
      const selected = $wholeSelectedLines();
      if (selected.length === 0) return false;
      event.preventDefault();
      setLexicalClipboardDataTransfer(
        event.clipboardData,
        $getClipboardDataFromSelection(
          $wholeLines(selected[0]!, selected.at(-1)!),
        ),
      );
      return cut ? onDelete(null) : true;
    };
    return mergeRegister(
      // Ahead of the copy and cut of words (BlockCopyPastePlugin).
      editor.registerCommand(
        COPY_COMMAND,
        (event) => onClipboard(event, false),
        COMMAND_PRIORITY_NORMAL,
      ),
      editor.registerCommand(
        CUT_COMMAND,
        (event) => onClipboard(event, true),
        COMMAND_PRIORITY_NORMAL,
      ),
      editor.registerCommand(
        KEY_BACKSPACE_COMMAND,
        onDelete,
        COMMAND_PRIORITY_LOW,
      ),
      editor.registerCommand(
        KEY_DELETE_COMMAND,
        onDelete,
        COMMAND_PRIORITY_LOW,
      ),
    );
  }, [editor]);

  return null;
}
