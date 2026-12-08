import type {
  DOMConversionMap,
  DOMConversionOutput,
  DOMExportOutput,
  EditorConfig,
  ElementDOMSlot,
  LexicalNode,
  NodeKey,
  RangeSelection,
  SerializedElementNode,
  Spread,
} from "lexical";
import { $applyNodeReplacement, ElementNode } from "lexical";

export type SerializedCheckBlockNode = Spread<
  {
    checked: boolean;
  },
  SerializedElementNode
>;

export class CheckBlockNode extends ElementNode {
  __checked: boolean;

  constructor(checked = false, key?: NodeKey) {
    super(key);
    this.__checked = checked;
  }

  static getType(): string {
    return "check-block";
  }

  static clone(node: CheckBlockNode): CheckBlockNode {
    return new CheckBlockNode(node.__checked, node.__key);
  }

  createDOM(config: EditorConfig): HTMLElement {
    const div = document.createElement("div");
    const theme = config.theme;
    const className = theme.checkBlock as string | undefined;
    if (className) {
      div.className = className;
    }

    // Real checkbox icon (non-editable) so it shifts with indent
    const icon = document.createElement("span");
    icon.setAttribute("contenteditable", "false");
    icon.setAttribute("aria-hidden", "true");
    icon.dataset.checkIcon = "true";
    const iconClass = theme.checkBlockIcon as string | undefined;
    if (iconClass) icon.className = iconClass;
    div.append(icon);

    // Children render into this wrapper (see getDOMSlot), not into the flex
    // row itself — otherwise every text run, inline code and link becomes its
    // own flex item and a mixed-format line splits into columns.
    const content = document.createElement("span");
    content.dataset.checkContent = "true";
    div.append(content);

    const checkBlockChecked = theme.checkBlockChecked as string | undefined;
    if (this.__checked && checkBlockChecked) {
      div.classList.add(...checkBlockChecked.split(" "));
      icon.dataset.checked = "true";
    }
    return div;
  }

  getDOMSlot(element: HTMLElement): ElementDOMSlot<HTMLElement> {
    const content = element.querySelector<HTMLElement>(
      ":scope > [data-check-content]",
    );
    const slot = super.getDOMSlot(element);
    return content ? slot.withElement(content) : slot;
  }

  updateDOM(
    previousNode: CheckBlockNode,
    dom: HTMLElement,
    config: EditorConfig,
  ): boolean {
    const theme = config.theme;
    const checkedClass = theme.checkBlockChecked as string | undefined;
    const icon = dom.querySelector<HTMLElement>("[data-check-icon]");

    if (previousNode.__checked !== this.__checked && checkedClass) {
      if (this.__checked) {
        dom.classList.add(...checkedClass.split(" "));
        dom.dataset.checked = "true";
        icon?.setAttribute("data-checked", "true");
      } else {
        dom.classList.remove(...checkedClass.split(" "));
        delete dom.dataset.checked;
        icon?.removeAttribute("data-checked");
      }
    }
    return false;
  }

  static importDOM(): DOMConversionMap | null {
    return {
      div: (node: HTMLElement) => {
        if (!node.classList.contains("check-block")) {
          return null;
        }
        return {
          conversion: convertCheckBlockElement,
          priority: 1,
        };
      },
      // A copied to-do goes out as a task list item (see
      // copy-html-cleanup-plugin), the form Notion reads as a to-do; the
      // class says it is one of these, not a list item.
      li: (node: HTMLElement) =>
        node.classList.contains("check-block")
          ? { conversion: convertCheckBlockElement, priority: 2 }
          : null,
      // Its list is only a wrapper: the to-dos go in where it stood.
      ul: (node: HTMLElement) =>
        node.children.length > 0 &&
        [...node.children].every((child) =>
          child.classList.contains("check-block"),
        )
          ? { conversion: () => ({ node: null }), priority: 2 }
          : null,
    };
  }

  static importJSON(serializedNode: SerializedCheckBlockNode): CheckBlockNode {
    const node = $createCheckBlockNode(serializedNode.checked);
    node.setFormat(serializedNode.format);
    node.setIndent(serializedNode.indent);
    node.setDirection(serializedNode.direction);
    return node;
  }

  exportJSON(): SerializedCheckBlockNode {
    return {
      ...super.exportJSON(),
      checked: this.__checked,
      type: "check-block",
      version: 1,
    };
  }

  exportDOM(): DOMExportOutput {
    const element = document.createElement("div");
    element.classList.add("check-block");
    if (this.__checked) {
      element.classList.add("check-block-checked");
      element.dataset.checked = "true";
    }
    return { element };
  }

  /**
   * Copied with its text, the to-do comes too, as a heading does: copied by
   * its line (Cmd+C, nothing selected), it pasted back as plain text, its
   * checkbox gone.
   */
  extractWithChild(): boolean {
    return true;
  }

  getChecked(): boolean {
    return this.__checked;
  }

  toggle(): void {
    const writable = this.getWritable();
    writable.__checked = !writable.__checked;
  }

  setChecked(checked: boolean): void {
    const writable = this.getWritable();
    writable.__checked = checked;
  }

  collapseAtStart(selection: RangeSelection): boolean {
    // If collapsing at start, maybe merge with previous?
    // Default element behavior implies merging.
    return super.collapseAtStart(selection);
  }
}

function convertCheckBlockElement(domNode: HTMLElement): DOMConversionOutput {
  const isChecked =
    domNode.classList.contains("check-block-checked") ||
    domNode.dataset.checked === "true";
  return {
    node: $createCheckBlockNode(isChecked),
  };
}

export function $createCheckBlockNode(checked = false): CheckBlockNode {
  return $applyNodeReplacement(new CheckBlockNode(checked));
}

export function $isCheckBlockNode(
  node: LexicalNode | null | undefined,
): node is CheckBlockNode {
  return node instanceof CheckBlockNode;
}
