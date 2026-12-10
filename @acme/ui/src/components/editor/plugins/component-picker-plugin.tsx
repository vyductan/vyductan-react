/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */
import type { EditorState, LexicalEditor, LexicalNode } from "lexical";
import type { JSX } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { $createCodeNode } from "@lexical/code";
import {
  INSERT_CHECK_LIST_COMMAND,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
} from "@lexical/list";
import { INSERT_EMBED_COMMAND } from "@lexical/react/LexicalAutoEmbedPlugin";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { INSERT_HORIZONTAL_RULE_COMMAND } from "@lexical/react/LexicalHorizontalRuleNode";
import {
  MenuOption,
  useBasicTypeaheadTriggerMatch,
} from "@lexical/react/LexicalTypeaheadMenuPlugin";
import { $createHeadingNode, $createQuoteNode } from "@lexical/rich-text";
import { $isTableCellNode, INSERT_TABLE_COMMAND } from "@lexical/table";
import { $findMatchingParent } from "@lexical/utils";
import {
  $createParagraphNode,
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  COLLABORATION_TAG,
  FORMAT_ELEMENT_COMMAND,
  HISTORIC_TAG,
  HISTORY_MERGE_TAG,
  PASTE_TAG,
  TextNode,
} from "lexical";
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  CodeIcon,
  Columns3Icon,
  DiffIcon,
  FrameIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  ImageIcon,
  LightbulbIcon,
  ListChecksIcon,
  ListCollapseIcon,
  ListIcon,
  ListOrderedIcon,
  ListTodoIcon,
  MinusIcon,
  PaperclipIcon,
  QuoteIcon,
  ScissorsIcon,
  TableIcon,
  TextIcon,
  VideoIcon,
} from "lucide-react";
import { createPortal } from "react-dom";

import {
  CommandGroup,
  CommandItem,
  CommandList,
  CommandRoot,
} from "@acme/ui/components/command";

import type { LineContext } from "../utils/text-before-caret";
import { useComponentPickerContext } from "../context/component-picker-context";
import { useEditorModal } from "../editor-hooks/use-modal";
import { $insertCallout } from "../nodes/callout-node";
import { INSERT_COLLAPSIBLE_COMMAND } from "../plugins/collapsible-plugin";
import { EmbedConfigs } from "../plugins/embeds/auto-embed-plugin";
import { InsertEquationDialog } from "../plugins/equations-plugin";
import { INSERT_EXCALIDRAW_COMMAND } from "../plugins/excalidraw-plugin";
import { InsertFileAttachmentDialog } from "../plugins/file-attachment-plugin";
import { InsertImageDialog } from "../plugins/images-plugin";
import { InsertLayoutDialog } from "../plugins/layout-plugin";
import { INSERT_PAGE_BREAK } from "../plugins/page-break-plugin";
import { InsertPollDialog } from "../plugins/poll-plugin";
import { insertDefaultTable } from "../plugins/table-plugin";
import { INSERT_TOC_COMMAND } from "../plugins/toc-plugin";
import { InsertVideoDialog } from "../plugins/video-plugin";
import { $setBlocksTypeLiftingChildren } from "../utils/set-blocks-type-lifting-children";
import {
  $caretLineContext,
  $selectionStartLineContext,
} from "../utils/text-before-caret";
import { LexicalTypeaheadMenuPlugin } from "./default/lexical-typeahead-menu-plugin";

// const LexicalTypeaheadMenuPlugin = dynamic(
//   () => import("./default/lexical-typeahead-menu-plugin"),
//   { ssr: false },
// );

class ComponentPickerOption extends MenuOption {
  // What shows up in the editor
  title: string;
  // Icon for display
  icon?: JSX.Element;
  // For extra searching.
  keywords: Array<string>;
  // TBD
  keyboardShortcut?: string;
  // What happens when you select this option?
  onSelect: (queryString: string) => void;

  constructor(
    title: string,
    options: {
      icon?: JSX.Element;
      keywords?: Array<string>;
      keyboardShortcut?: string;
      onSelect: (queryString: string) => void;
    },
  ) {
    super(title);
    this.title = title;
    this.keywords = options.keywords ?? [];
    this.icon = options.icon;
    this.keyboardShortcut = options.keyboardShortcut;
    this.onSelect = options.onSelect.bind(this);
  }
}

function getDynamicOptions(editor: LexicalEditor, queryString: string) {
  const options: Array<ComponentPickerOption> = [];

  if (queryString == undefined) {
    return options;
  }

  const tableMatch = /^([1-9]\d?)(?:x([1-9]\d?)?)?$/.exec(queryString);

  if (tableMatch !== null) {
    const rows = tableMatch[1];
    const colOptions = tableMatch[2]
      ? [tableMatch[2]]
      : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(String);

    options.push(
      ...colOptions.map(
        (columns) =>
          new ComponentPickerOption(`${rows}x${columns} Table`, {
            icon: <i className="icon table" />,
            keywords: ["table"],
            onSelect: () =>
              editor.dispatchCommand(INSERT_TABLE_COMMAND, {
                columns,
                rows: rows!,
              }),
          }),
      ),
    );
  }

  return options;
}

type ShowModal = ReturnType<typeof useEditorModal>[1];

type OptionCategory = "basic" | "media" | "embeds" | "advanced";

interface CategorizedOption {
  option: ComponentPickerOption;
  category: OptionCategory;
}

function getBaseOptions(
  editor: LexicalEditor,
  showModal: ShowModal,
): CategorizedOption[] {
  const options: CategorizedOption[] = [
    // Basic Blocks
    {
      category: "basic",
      option: new ComponentPickerOption("Text", {
        icon: <TextIcon className="size-4" />,
        keywords: ["normal", "paragraph", "p", "text"],
        onSelect: () =>
          editor.update(() => {
            const selection = $getSelection();
            if ($isRangeSelection(selection)) {
              $setBlocksTypeLiftingChildren(selection, () =>
                $createParagraphNode(),
              );
            }
          }),
      }),
    },
    ...([1, 2, 3] as const).map((n) => ({
      category: "basic" as OptionCategory,
      option: new ComponentPickerOption(`Heading ${n}`, {
        icon: <HeadingIcons n={n} />,
        keywords: ["heading", "header", `h${n}`],
        keyboardShortcut: "#".repeat(n),
        onSelect: () =>
          editor.update(() => {
            const selection = $getSelection();
            if ($isRangeSelection(selection)) {
              $setBlocksTypeLiftingChildren(selection, () =>
                $createHeadingNode(`h${n}`),
              );
            }
          }),
      }),
    })),
    {
      category: "basic",
      option: new ComponentPickerOption("Numbered list", {
        icon: <ListOrderedIcon className="size-4" />,
        keywords: ["numbered list", "ordered list", "ol"],
        keyboardShortcut: "1.",
        onSelect: () =>
          editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, void 0),
      }),
    },
    {
      category: "basic",
      option: new ComponentPickerOption("Bulleted list", {
        icon: <ListIcon className="size-4" />,
        keywords: ["bulleted list", "unordered list", "ul"],
        keyboardShortcut: "-",
        onSelect: () =>
          editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, void 0),
      }),
    },
    {
      category: "basic",
      option: new ComponentPickerOption("To-do list", {
        icon: <ListTodoIcon className="size-4" />,
        keywords: ["check list", "todo list", "checkbox"],
        keyboardShortcut: "[]",
        onSelect: () =>
          editor.dispatchCommand(INSERT_CHECK_LIST_COMMAND, void 0),
      }),
    },
    {
      category: "basic",
      option: new ComponentPickerOption("Quote", {
        icon: <QuoteIcon className="size-4" />,
        keywords: ["block quote"],
        onSelect: () =>
          editor.update(() => {
            const selection = $getSelection();
            if ($isRangeSelection(selection)) {
              $setBlocksTypeLiftingChildren(selection, () =>
                $createQuoteNode(),
              );
            }
          }),
      }),
    },
    {
      category: "basic",
      option: new ComponentPickerOption("Code", {
        icon: <CodeIcon className="size-4" />,
        keywords: ["javascript", "python", "js", "codeblock"],
        onSelect: () =>
          editor.update(() => {
            const selection = $getSelection();

            if ($isRangeSelection(selection)) {
              if (selection.isCollapsed()) {
                $setBlocksTypeLiftingChildren(selection, () =>
                  $createCodeNode(),
                );
              } else {
                const textContent = selection.getTextContent();
                const codeNode = $createCodeNode();
                selection.insertNodes([codeNode]);
                selection.insertRawText(textContent);
              }
            }
          }),
      }),
    },
    {
      category: "basic",
      option: new ComponentPickerOption("Divider", {
        icon: <MinusIcon className="size-4" />,
        keywords: ["horizontal rule", "divider", "hr"],
        onSelect: () =>
          editor.dispatchCommand(INSERT_HORIZONTAL_RULE_COMMAND, void 0),
      }),
    },
    {
      category: "basic",
      option: new ComponentPickerOption("Table", {
        icon: <TableIcon className="size-4" />,
        keywords: ["table", "grid", "spreadsheet", "rows", "columns"],
        // Another size is typed after the slash: "/2x5".
        keyboardShortcut: "3x3",
        onSelect: () => insertDefaultTable(editor),
      }),
    },
    {
      category: "basic",
      option: new ComponentPickerOption("Collapsible", {
        icon: <ListCollapseIcon className="size-4" />,
        keywords: ["collapse", "collapsible", "toggle"],
        onSelect: () =>
          editor.dispatchCommand(INSERT_COLLAPSIBLE_COMMAND, void 0),
      }),
    },
    {
      category: "basic",
      option: new ComponentPickerOption("Callout", {
        icon: <LightbulbIcon className="size-4" />,
        keywords: ["callout", "note", "tip", "info", "warning", "aside"],
        onSelect: () => editor.update(() => $insertCallout()),
      }),
    },
    {
      category: "basic",
      option: new ComponentPickerOption("Columns Layout", {
        icon: <Columns3Icon className="size-4" />,
        keywords: ["columns", "layout", "grid"],
        onSelect: () =>
          showModal("Insert Columns Layout", (onClose) => (
            <InsertLayoutDialog activeEditor={editor} onClose={onClose} />
          )),
      }),
    },
    ...(["left", "center", "right", "justify"] as const).map((alignment) => ({
      category: "basic" as OptionCategory,
      option: new ComponentPickerOption(`Align ${alignment}`, {
        icon: <AlignIcons alignment={alignment} />,
        keywords: ["align", "justify", alignment],
        onSelect: () =>
          editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, alignment),
      }),
    })),

    // Media
    {
      category: "media",
      option: new ComponentPickerOption("Image", {
        icon: <ImageIcon className="size-4" />,
        keywords: ["image", "photo", "picture", "file"],
        onSelect: () =>
          showModal("Insert Image", (onClose) => (
            <InsertImageDialog activeEditor={editor} onClose={onClose} />
          )),
      }),
    },
    {
      category: "media",
      option: new ComponentPickerOption("Video", {
        icon: <VideoIcon className="size-4" />,
        keywords: ["video", "movie", "mp4", "webm"],
        onSelect: () =>
          showModal("Insert Video", (onClose) => (
            <InsertVideoDialog activeEditor={editor} onClose={onClose} />
          )),
      }),
    },
    {
      category: "media",
      option: new ComponentPickerOption("File Attachment", {
        icon: <PaperclipIcon className="size-4" />,
        keywords: ["file", "attachment", "pdf", "docx", "xlsx", "pptx", "zip"],
        onSelect: () =>
          showModal("Insert File Attachment", (onClose) => (
            <InsertFileAttachmentDialog
              activeEditor={editor}
              onClose={onClose}
            />
          )),
      }),
    },

    // Embeds
    ...EmbedConfigs.map((embedConfig) => ({
      category: "embeds" as OptionCategory,
      option: new ComponentPickerOption(`Embed ${embedConfig.contentName}`, {
        icon: embedConfig.icon,
        keywords: [...embedConfig.keywords, "embed"],
        onSelect: () =>
          editor.dispatchCommand(INSERT_EMBED_COMMAND, embedConfig.type),
      }),
    })),

    // Advanced
    {
      category: "advanced",
      option: new ComponentPickerOption("Table of Contents", {
        icon: <ListIcon className="size-4" />,
        keywords: ["toc", "table of contents", "contents", "index"],
        onSelect: () => editor.dispatchCommand(INSERT_TOC_COMMAND, void 0),
      }),
    },
    {
      category: "advanced",
      option: new ComponentPickerOption("Page Break", {
        icon: <ScissorsIcon className="size-4" />,
        keywords: ["page break", "divider"],
        onSelect: () => editor.dispatchCommand(INSERT_PAGE_BREAK, void 0),
      }),
    },
    {
      category: "advanced",
      option: new ComponentPickerOption("Excalidraw", {
        icon: <FrameIcon className="size-4" />,
        keywords: ["excalidraw", "diagram", "drawing"],
        onSelect: () =>
          editor.dispatchCommand(INSERT_EXCALIDRAW_COMMAND, void 0),
      }),
    },
    {
      category: "advanced",
      option: new ComponentPickerOption("Poll", {
        icon: <ListChecksIcon className="size-4" />,
        keywords: ["poll", "vote"],
        onSelect: () =>
          showModal("Insert Poll", (onClose) => (
            <InsertPollDialog activeEditor={editor} onClose={onClose} />
          )),
      }),
    },
    {
      category: "advanced",
      option: new ComponentPickerOption("Equation", {
        icon: <DiffIcon className="size-4" />,
        keywords: ["equation", "latex", "math"],
        onSelect: () =>
          showModal("Insert Equation", (onClose) => (
            <InsertEquationDialog activeEditor={editor} onClose={onClose} />
          )),
      }),
    },
  ];

  return options;
}

const CATEGORY_LABELS: Record<OptionCategory, string> = {
  basic: "Basic blocks",
  media: "Media",
  embeds: "Embeds",
  advanced: "Advanced",
};

const NON_TYPING_UPDATE_TAGS = [
  COLLABORATION_TAG,
  HISTORIC_TAG,
  HISTORY_MERGE_TAG,
  PASTE_TAG,
] as const;

function $isDisallowedSlashContext(anchorNode: LexicalNode): boolean {
  return (
    ($isTextNode(anchorNode) && anchorNode.hasFormat("code")) ||
    $findMatchingParent(anchorNode, $isTableCellNode) !== null
  );
}

interface SlashSessionAnchor {
  blockKey: string;
  lineIndex: number;
}

export function ComponentPickerMenuPlugin(): JSX.Element {
  const [editor] = useLexicalComposerContext();
  const [modal, showModal] = useEditorModal();
  const [queryString, setQueryString] = useState<string | null>(null);
  const [, setIsComponentPickerOpen] = useComponentPickerContext();
  const slashSessionReference = useRef<SlashSessionAnchor | null>(null);

  const checkForSlashMatch = useBasicTypeaheadTriggerMatch("/", {
    minLength: 0,
  });

  /*
   * Arm the slash session only when an edit inserts "/" at the start of a
   * line in an allowed context. Using a mutation listener ensures this runs
   * before LexicalTypeaheadMenuPlugin's update listener regardless of React
   * effect mount order, and never runs on selection-only updates (clicks,
   * arrow movement, or focus changes).
   */
  useEffect(() => {
    const unregister = editor.registerMutationListener(
      TextNode,
      (mutations, { prevEditorState, updateTags }) => {
        if (slashSessionReference.current !== null) return;
        if (NON_TYPING_UPDATE_TAGS.some((tag) => updateTags.has(tag))) return;

        let currentContext: LineContext | null = null;
        let isFreshSingleSlashTextNode = false;

        editor.getEditorState().read(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
            return;
          }
          const anchorNode = selection.anchor.getNode();
          if (!$isTextNode(anchorNode) || !anchorNode.isSimpleText()) {
            return;
          }
          if ($isDisallowedSlashContext(anchorNode)) {
            return;
          }
          const mutation = mutations.get(anchorNode.getKey());
          if (mutation !== "created" && mutation !== "updated") {
            return;
          }
          const context = $caretLineContext();
          if (context?.textBefore.trimStart() !== "/") {
            return;
          }
          currentContext = context;
          isFreshSingleSlashTextNode =
            mutation === "created" &&
            anchorNode.getTextContent().trimStart() === "/";
        });

        if (!currentContext) return;
        const nextContext: LineContext = currentContext;

        let shouldArm = false;
        prevEditorState.read(() => {
          const previousBlock = $getNodeByKey(nextContext.blockKey);
          if (previousBlock === null) {
            shouldArm = isFreshSingleSlashTextNode;
            return;
          }
          const previousContext = $selectionStartLineContext();
          shouldArm =
            previousContext !== null &&
            previousContext.blockKey === nextContext.blockKey &&
            previousContext.lineIndex === nextContext.lineIndex &&
            previousContext.textBefore.trimStart() === "";
        });

        if (shouldArm) {
          slashSessionReference.current = {
            blockKey: nextContext.blockKey,
            lineIndex: nextContext.lineIndex,
          };
        }
      },
      { skipInitialization: true },
    );

    return () => {
      unregister();
      slashSessionReference.current = null;
    };
  }, [editor]);

  /*
   * Only a "/" that starts its line opens the menu. The basic matcher accepts
   * one after any whitespace, so "abc 123 /" opened it mid-sentence, where a
   * slash is just a slash. Leading spaces before the "/" are allowed.
   */
  const checkForTriggerMatch = useCallback(
    (text: string, editor: LexicalEditor) => {
      const session = slashSessionReference.current;
      if (session === null) return null;
      const selection = $getSelection();
      if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
        return null;
      }
      if ($isDisallowedSlashContext(selection.anchor.getNode())) {
        return null;
      }
      const match = checkForSlashMatch(text, editor);
      if (match === null) return null;
      const context = $caretLineContext();
      return context !== null &&
        context.blockKey === session.blockKey &&
        context.lineIndex === session.lineIndex &&
        context.textBefore.trimStart() === match.replaceableString
        ? match
        : null;
    },
    [checkForSlashMatch],
  );

  const options = useMemo(() => {
    const categorizedOptions = getBaseOptions(editor, showModal);

    if (!queryString) {
      return categorizedOptions;
    }

    const regex = new RegExp(queryString, "i");

    const filteredOptions = categorizedOptions.filter(
      (item) =>
        regex.test(item.option.title) ||
        item.option.keywords.some((keyword) => regex.test(keyword)),
    );

    const dynamicOptions = getDynamicOptions(editor, queryString).map(
      (option) => ({ category: "basic" as OptionCategory, option }),
    );

    return [...dynamicOptions, ...filteredOptions];
  }, [editor, queryString, showModal]);

  const onSelectOption = useCallback(
    (
      selectedOption: ComponentPickerOption,
      nodeToRemove: TextNode | null,
      closeMenu: () => void,
      matchingString: string,
    ) => {
      editor.update(() => {
        nodeToRemove?.remove();
        selectedOption.onSelect(matchingString);
        closeMenu();
      });
    },
    [editor],
  );

  // Group options by category
  const groupedOptions = useMemo(() => {
    const groups: Record<OptionCategory, CategorizedOption[]> = {
      basic: [],
      media: [],
      embeds: [],
      advanced: [],
    };

    for (const item of options) {
      groups[item.category].push(item);
    }

    return groups;
  }, [options]);

  // Calculate selected index across all options
  const flatOptions = useMemo(() => {
    return options.map((item) => item.option);
  }, [options]);

  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // Refs to access latest state in Lexical update listener (registered once)
  const isMenuOpenReference = useRef(isMenuOpen);
  const queryStringReference = useRef(queryString);

  // Track when menu opens/closes
  const handleQueryChange = useCallback(
    (query: string | null) => {
      const isOpen = query !== null;
      if (!isOpen) {
        slashSessionReference.current = null;
      }
      setQueryString(query);
      setIsMenuOpen(isOpen);

      // Keep refs in sync immediately so Lexical listeners don't lag behind React.
      queryStringReference.current = query;
      isMenuOpenReference.current = isOpen;

      // Publish menu state to context
      setIsComponentPickerOpen(isOpen);
    },
    [setIsComponentPickerOpen],
  );

  const handleMenuClose = useCallback(() => {
    handleQueryChange(null);
  }, [handleQueryChange]);

  const styledElementReference = useRef<HTMLElement | null>(null);
  const styledKeyReference = useRef<string | null>(null);
  const rafIdReference = useRef<number | null>(null);

  const CLASS_NAME = "lexical-slash-trigger";
  const VAR_CONTENT = "--pseudoAfter--content";
  const VAR_COLOR = "--pseudoAfter--color";
  const FILTER_COLOR = "rgb(156, 163, 175)";

  const clearStyled = useCallback(() => {
    if (rafIdReference.current != undefined) {
      cancelAnimationFrame(rafIdReference.current);
      rafIdReference.current = null;
    }

    const element = styledElementReference.current;
    if (element) {
      element.classList.remove(CLASS_NAME);
      element.style.removeProperty(VAR_CONTENT);
      element.style.removeProperty(VAR_COLOR);
    }
    styledElementReference.current = null;
    styledKeyReference.current = null;
  }, []);

  const scheduleApplyStyled = useCallback(
    (nextKey: string, shouldShowFilter: boolean) => {
      // Style after Lexical commits the DOM for the current update.
      if (rafIdReference.current != undefined) {
        cancelAnimationFrame(rafIdReference.current);
      }

      rafIdReference.current = requestAnimationFrame(() => {
        rafIdReference.current = null;

        if (!isMenuOpenReference.current) {
          clearStyled();
          return;
        }

        const nextElement = editor.getElementByKey(nextKey);
        if (!nextElement) {
          // DOM might not be ready yet for this key; next update / state change will retry.
          return;
        }

        if (styledKeyReference.current !== nextKey) {
          clearStyled();
        }

        nextElement.classList.add(CLASS_NAME);
        if (shouldShowFilter) {
          nextElement.style.setProperty(VAR_CONTENT, '"Filter..."');
          nextElement.style.setProperty(VAR_COLOR, FILTER_COLOR);
        } else {
          nextElement.style.removeProperty(VAR_CONTENT);
          nextElement.style.removeProperty(VAR_COLOR);
        }

        styledElementReference.current = nextElement;
        styledKeyReference.current = nextKey;
      });
    },
    [clearStyled, editor],
  );

  const refreshSlashStyling = useCallback(
    (editorState: EditorState) => {
      if (!isMenuOpenReference.current) {
        clearStyled();
        return;
      }

      const currentQuery = queryStringReference.current;
      const shouldShowFilter =
        currentQuery == undefined ||
        currentQuery === "" ||
        currentQuery === "/";

      let nextKey: string | null = null;

      editorState.read(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
          return;
        }
        const context = $caretLineContext();
        if (context === null || context.hasTextAfter) {
          return;
        }

        const query = currentQuery ?? "";
        const anchorNode = selection.anchor.getNode();

        // Prefer styling the text node that contains the "/" trigger relative to caret.
        if ($isTextNode(anchorNode)) {
          const text = anchorNode.getTextContent();
          const anchorOffset = selection.anchor.offset;
          const slashIndex = anchorOffset - query.length - 1;

          if (
            anchorOffset === text.length &&
            slashIndex >= 0 &&
            text.charAt(slashIndex) === "/"
          ) {
            nextKey = anchorNode.getKey();
            return;
          }

          // If caret is at the beginning of this text node, the "/" might be in a previous text sibling.
          if (anchorOffset === 0 && text.length === 0 && query.length === 0) {
            const previous = anchorNode.getPreviousSibling();
            if (previous != undefined && $isTextNode(previous)) {
              const previousText = previous.getTextContent();
              if (previousText.endsWith("/")) {
                nextKey = previous.getKey();
              }
            }
          }
        }
      });

      if (nextKey == undefined) {
        clearStyled();
        return;
      }

      scheduleApplyStyled(nextKey, shouldShowFilter);
    },
    [clearStyled, scheduleApplyStyled],
  );

  useEffect(() => {
    const unregister = editor.registerUpdateListener(({ editorState }) => {
      refreshSlashStyling(editorState);
    });

    return () => {
      unregister();
      clearStyled();
    };
  }, [clearStyled, editor, refreshSlashStyling]);

  // React state can flip without a new Lexical update (notably the first "/"),
  // so also re-evaluate when menu/query changes.
  useEffect(() => {
    // Update refs inline before using them in the callback
    queryStringReference.current = queryString;
    isMenuOpenReference.current = isMenuOpen;
    refreshSlashStyling(editor.getEditorState());
  }, [editor, isMenuOpen, queryString, refreshSlashStyling]);

  return (
    <>
      {modal}
      {/* Add styling for "/Filter..." when menu is active */}
      <style>
        {`
          /* Style the "/" character with background */
          .lexical-slash-trigger {
            background-color: rgba(0, 0, 0, 0.04);
            border-radius: 3px;
            padding: 2px 4px;
          }
          
          /* Use CSS custom properties for ::after content (like Notion) */
          .lexical-slash-trigger::after {
            content: var(--pseudoAfter--content, "");
            color: var(--pseudoAfter--color, transparent);
            font-weight: 400;
          }
        `}
      </style>
      <LexicalTypeaheadMenuPlugin<ComponentPickerOption>
        onQueryChange={handleQueryChange}
        onClose={handleMenuClose}
        onSelectOption={onSelectOption}
        triggerFn={checkForTriggerMatch}
        options={flatOptions}
        menuRenderFn={(
          anchorElementReference,
          { selectedIndex, selectOptionAndCleanUp, setHighlightedIndex },
        ) => {
          return anchorElementReference.current && flatOptions.length > 0
            ? createPortal(
                <div className="absolute z-50 mt-1 -ml-2 w-[min(calc(100vw-2rem),680px)]">
                  {/* Menu */}
                  <div className="overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-lg">
                    <CommandRoot
                      onKeyDown={(e) => {
                        if (e.key === "ArrowUp") {
                          e.preventDefault();
                          setHighlightedIndex(
                            selectedIndex === null
                              ? flatOptions.length - 1
                              : (selectedIndex - 1 + flatOptions.length) %
                                  flatOptions.length,
                          );
                        } else if (e.key === "ArrowDown") {
                          e.preventDefault();
                          setHighlightedIndex(
                            selectedIndex === null
                              ? 0
                              : (selectedIndex + 1) % flatOptions.length,
                          );
                        }
                      }}
                    >
                      <CommandList className="max-h-[60vh] overflow-y-auto p-1 sm:max-h-[400px]">
                        {queryString ? (
                          // When searching, show all results without categories
                          <CommandGroup>
                            {flatOptions.map((option, index) => (
                              <CommandItem
                                key={option.key}
                                value={option.title}
                                onSelect={() => {
                                  selectOptionAndCleanUp(option);
                                }}
                                className={`flex touch-manipulation items-center justify-between gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                                  selectedIndex === index
                                    ? "bg-accent text-accent-foreground"
                                    : "text-foreground hover:bg-accent/50 active:bg-accent"
                                }`}
                              >
                                <div className="flex items-center gap-3">
                                  <span className="shrink-0 text-muted-foreground">
                                    {option.icon}
                                  </span>
                                  <span className="flex-1">{option.title}</span>
                                </div>
                                {option.keyboardShortcut && (
                                  <span className="text-xs text-muted-foreground">
                                    {option.keyboardShortcut}
                                  </span>
                                )}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        ) : (
                          // When not searching, show grouped by category
                          <>
                            {(
                              Object.keys(groupedOptions) as OptionCategory[]
                            ).map((category) => {
                              const categoryOptions = groupedOptions[category];
                              if (categoryOptions.length === 0) return null;

                              let categoryStartIndex = 0;
                              for (const cat of Object.keys(
                                groupedOptions,
                              ) as OptionCategory[]) {
                                if (cat === category) break;
                                categoryStartIndex +=
                                  groupedOptions[cat].length;
                              }

                              return (
                                <CommandGroup key={category}>
                                  <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground">
                                    {CATEGORY_LABELS[category]}
                                  </div>
                                  {categoryOptions.map((item, itemIndex) => {
                                    const globalIndex =
                                      categoryStartIndex + itemIndex;
                                    return (
                                      <CommandItem
                                        key={item.option.key}
                                        value={item.option.title}
                                        onSelect={() => {
                                          selectOptionAndCleanUp(item.option);
                                        }}
                                        className={`flex touch-manipulation items-center justify-between gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                                          selectedIndex === globalIndex
                                            ? "bg-accent text-accent-foreground"
                                            : "text-foreground hover:bg-accent/50 active:bg-accent"
                                        }`}
                                      >
                                        <div className="flex items-center gap-3">
                                          <span className="shrink-0 text-muted-foreground">
                                            {item.option.icon}
                                          </span>
                                          <span className="flex-1">
                                            {item.option.title}
                                          </span>
                                        </div>
                                        {item.option.keyboardShortcut && (
                                          <span className="text-xs text-muted-foreground">
                                            {item.option.keyboardShortcut}
                                          </span>
                                        )}
                                      </CommandItem>
                                    );
                                  })}
                                </CommandGroup>
                              );
                            })}
                          </>
                        )}
                      </CommandList>

                      {/* Footer */}
                      <div className="flex items-center justify-between border-t border-border px-3 py-2 text-xs text-muted-foreground">
                        <span>Type '' on the page</span>
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-muted-foreground">
                          esc
                        </span>
                      </div>
                    </CommandRoot>
                  </div>
                </div>,
                anchorElementReference.current,
              )
            : null;
        }}
      />
    </>
  );
}

function HeadingIcons({ n }: { n: number }) {
  switch (n) {
    case 1: {
      return <Heading1Icon className="size-4" />;
    }
    case 2: {
      return <Heading2Icon className="size-4" />;
    }
    case 3: {
      return <Heading3Icon className="size-4" />;
    }
  }
}

function AlignIcons({
  alignment,
}: {
  alignment: "left" | "center" | "right" | "justify";
}) {
  switch (alignment) {
    case "left": {
      return <AlignLeftIcon className="size-4" />;
    }
    case "center": {
      return <AlignCenterIcon className="size-4" />;
    }
    case "right": {
      return <AlignRightIcon className="size-4" />;
    }
    case "justify": {
      return <AlignJustifyIcon className="size-4" />;
    }
  }
}
