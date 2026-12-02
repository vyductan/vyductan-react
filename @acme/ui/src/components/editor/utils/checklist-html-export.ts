import type {
  DOMExportOutput,
  DOMExportOutputMap,
  LexicalEditor,
  LexicalNode,
} from "lexical";
import { $isListItemNode, $isListNode, ListItemNode } from "@lexical/list";
import { isHTMLElement } from "lexical";

import { $isNestedListHolder } from "./list-marker";

/**
 * A checklist item as HTML, with a checkbox input first in it — ticked as
 * the item is.
 *
 * Notion (and GitHub's task lists) take a list item for a to-do by that
 * input; Lexical writes only `role="checkbox"` and `aria-checked`, and a
 * checklist copied out pasted in Notion as bullets. The aria attributes
 * stay, so Lexical reads its own copy back as it was.
 */
function exportChecklistItem(
  editor: LexicalEditor,
  node: LexicalNode,
): DOMExportOutput {
  const output = node.exportDOM(editor);
  const list = node.getParent();
  if (
    !$isListItemNode(node) ||
    $isNestedListHolder(node) ||
    !$isListNode(list) ||
    list.getListType() !== "check" ||
    !isHTMLElement(output.element)
  ) {
    return output;
  }
  const box = document.createElement("input");
  box.type = "checkbox";
  if (node.getChecked()) box.setAttribute("checked", "");
  output.element.prepend(box);
  return output;
}

/** For the editor's `html.export`. */
export const checklistHtmlExportMap: DOMExportOutputMap = new Map([
  [ListItemNode, exportChecklistItem],
]);
