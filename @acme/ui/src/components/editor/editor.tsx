import type { InitialConfigType } from "@lexical/react/LexicalComposer";
import type { EditorState } from "lexical";
import type { ReactNode } from "react";
import { lazy, Suspense, useContext } from "react";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";

import type { SizeType } from "../config-provider/size-context";
import type { ImageDownloadFn as ImageDownloadFunction } from "./context/image-download-context";
import type { ImageResolverFn as ImageResolverFunction } from "./context/image-resolver-context";
import type { MentionData, SearchPageLinks } from "./plugins/mentions-plugin";
import type { ResolvePageLinkPreview } from "./plugins/page-link-hover-card-plugin";
import type { ResolvePasteLink } from "./plugins/paste-as-plugin";
import type { ReadClipboardText } from "./plugins/paste-cleanup-plugin";
import type { EditorContentIcon } from "./plugins/toolbar/content-icon-toolbar-plugin";
import type { EditorColorPalette } from "./plugins/toolbar/editor-color-palette";
import { ConfigContext } from "../config-provider/context";
import { EditorColorPaletteContext } from "./context/color-palette-context";
import { EditorProviders } from "./editor-providers";
import { nodes } from "./nodes/nodes";
import { Plugins } from "./plugins/plugins";
import { WordCountPlugin } from "./plugins/word-count-plugin";
import { editorTheme } from "./themes/editor-theme";
import { toEditorState } from "./to-editor-state";
import { ariaHeadingHtmlImportMap } from "./utils/aria-heading-import";
import { checklistHtmlExportMap } from "./utils/checklist-html-export";
import { inlineStyleHtmlImportMap } from "./utils/html-inline-style-import";
import { lineBreakHtmlExportMap } from "./utils/line-break-html-export";

const editorConfig: InitialConfigType = {
  namespace: "Editor",
  theme: editorTheme,
  nodes,
  // Without this, opening saved HTML drops every inline color it contained.
  html: {
    import: { ...inlineStyleHtmlImportMap, ...ariaHeadingHtmlImportMap },
    // Copied out, a checklist pastes in Notion as to-dos, not bullets, and
    // a line break inside a block stays one.
    export: new Map([...checklistHtmlExportMap, ...lineBreakHtmlExportMap]),
  },
  onError: (error: Error) => {
    console.error(error);
  },
};

const MarkdownPlugins = lazy(() => import("./plugins/markdown-plugins"));

const HtmlPlugins = lazy(() => import("./plugins/html-plugins"));

// Discriminated Union for better type safety
type EditorPropertiesBase = {
  placeholder?: string;
  defaultValue?: string;
  editable?: boolean;
  resolveImage?: ImageResolverFunction;
  onImageUpload?: (file: File) => Promise<string>;
  /** Saves an image for the image toolbar's Download; the page's own download otherwise. */
  onImageDownload?: ImageDownloadFunction;
  onStatsChange?: (stats: {
    wordCount: number;
    characterCount: number;
    readingTimeMinutes: number;
  }) => void;
  variant?: "default" | "simple" | "minimal";
  /**
   * The bold/italic/link bar that floats over a text selection. On by default;
   * a chat box turns it off — markdown shortcuts and Cmd+B still work, and in
   * a one-line box the bar opened inside the editor's own scroll container,
   * which clipped it.
   */
  formatToolbar?: boolean;
  mentionsData?: MentionData[];
  /**
   * A named icon set offered as a toolbar picker, inserted as images at a fixed
   * height. Supplying it is what makes the button appear — the editor has no
   * set of its own, because which icons exist is the host's vocabulary.
   *
   * Only the `simple` variant renders a fixed toolbar to put it in.
   */
  contentIcons?: EditorContentIcon[];
  /**
   * Find pages for the "@" menu's "Link to page" section. Picking one inserts
   * the same pill "Paste as → Mention" does. Leaving it out keeps "@" to
   * people only; like `resolvePasteLink`, knowing the host's pages is the
   * consumer's job.
   */
  searchPageLinks?: SearchPageLinks;
  /** Offer "create" for an unknown @name, labelled by this. See MentionsPlugin. */
  createMentionLabel?: (name: string) => string;
  /**
   * Describe the page behind a page-link pill, for the card shown while the
   * pointer rests on it. Returning null shows nothing; leaving it out turns
   * the card off.
   */
  resolvePageLinkPreview?: ResolvePageLinkPreview;
  /**
   * Identify a pasted URL, so the editor can offer to insert it as a readable
   * mention instead of a bare URL. Returning null declines the offer, and
   * leaving the prop out turns the whole feature off — the editor has no
   * network access and no knowledge of any host's URL space, so recognising a
   * link is the consumer's job.
   */
  resolvePasteLink?: ResolvePasteLink;
  /**
   * Read the clipboard's plain text, for Cmd+Shift+V (paste without
   * formatting). The browser's clipboard by default; a host whose page
   * cannot read it — VS Code's webview — reads it itself.
   */
  readClipboardText?: ReadClipboardText;
  /**
   * The colors the toolbars offer: any ("free") or Notion's ("notion"). Left
   * out, the ConfigProvider's `editor.colorPalette`, else "free".
   */
  colorPalette?: EditorColorPalette;
  /** The scroll container that wraps the whole editor. */
  className?: string;
  /**
   * Per-part classes, the same shape the rest of the library uses. `content`
   * lands on the editable area and `placeholder` on the text shown while it is
   * empty — and because the placeholder inherits the content's padding, tuning
   * `content` alone usually keeps the two aligned.
   */
  classNames?: {
    content?: string;
    placeholder?: string;
  };
  /**
   * Take the caret on mount. Opt-in, like the DOM attribute of the same name:
   * an editor placed in a form is one field among several, and focusing itself
   * is a decision only the surrounding screen can make.
   *
   * It is not merely "the first field wins" — Lexical's AutoFocusPlugin calls
   * `editor.focus()` from an effect, which runs after a dialog has focused its
   * own first field and therefore takes the caret off it.
   */
  autoFocus?: boolean;
  size?: SizeType;
  /**
   * Extra Lexical plugins, rendered inside the composer so they can reach the
   * editor through useLexicalComposerContext. The seam exists so behaviour that
   * belongs to one consumer — chat's submit-on-Enter, for instance — stays out of
   * the shared editor.
   */
  children?: ReactNode;
  /**
   * Every change, without serializing the document.
   *
   * `onChange` has to build the whole string on each keystroke, which is O(the
   * document) — on a long note that alone blocked typing for ~200ms per key.
   * Most callers only want the string later (a debounced save), and an
   * EditorState is an immutable snapshot, so it can be held and serialized then
   * instead. Reach for this when you do not need the string on every key.
   */
  onChangeEditorState?: (editorState: EditorState) => void;
};

type JsonEditorProperties = EditorPropertiesBase & {
  format?: "json";
  value?: string;
  onChange?: (jsonString: string, editorState: EditorState) => void;
};

type MarkdownEditorProperties = EditorPropertiesBase & {
  format: "markdown";
  value?: string;
  onChange?: (markdownString: string, editorState: EditorState) => void;
};

type HtmlEditorProperties = EditorPropertiesBase & {
  format: "html";
  value?: string;
  onChange?: (htmlString: string, editorState: EditorState) => void;
};

export type EditorProps =
  JsonEditorProperties | MarkdownEditorProperties | HtmlEditorProperties;

export function Editor({
  value,
  defaultValue,
  onChange,
  placeholder,
  editable = true,
  resolveImage,
  onImageUpload,
  onImageDownload,
  onStatsChange,
  format = "json",
  variant = "default",
  formatToolbar = true,
  mentionsData,
  contentIcons,
  searchPageLinks,
  createMentionLabel,
  resolvePageLinkPreview,
  resolvePasteLink,
  readClipboardText,
  colorPalette,
  className,
  classNames,
  autoFocus = false,
  size = "middle",
  children,
  onChangeEditorState,
}: EditorProps) {
  const configuredPalette = useContext(ConfigContext).editor?.colorPalette;
  const isMarkdownMode = format === "markdown";
  const isHtmlMode = format === "html";

  const rawEditorState =
    isMarkdownMode || isHtmlMode ? undefined : (value ?? defaultValue);
  let initialEditorState: string | undefined;
  if (typeof rawEditorState === "string") {
    if (rawEditorState.trim()) {
      initialEditorState = toEditorState(rawEditorState);
    } else {
      initialEditorState = undefined;
    }
  } else {
    initialEditorState = rawEditorState;
  }

  return (
    <LexicalComposer
      initialConfig={{
        ...editorConfig,
        editorState: initialEditorState,
        editable,
      }}
    >
      <EditorProviders
        resolveImage={resolveImage}
        downloadImage={onImageDownload}
      >
        <EditorColorPaletteContext.Provider
          value={colorPalette ?? configuredPalette ?? "free"}
        >
          <div className="relative">
            <Plugins
              placeholder={placeholder}
              editable={editable}
              onImageUpload={onImageUpload}
              variant={variant}
              formatToolbar={formatToolbar}
              mentionsData={mentionsData}
              contentIcons={contentIcons}
              searchPageLinks={searchPageLinks}
              createMentionLabel={createMentionLabel}
              resolvePageLinkPreview={resolvePageLinkPreview}
              resolvePasteLink={resolvePasteLink}
              readClipboardText={readClipboardText}
              className={className}
              classNames={classNames}
              autoFocus={autoFocus}
              size={size}
            />

            {/*
            Gated on `onChange`: serializing walks the entire document, so it
            only happens when a caller actually asked for the string.
          */}
            {!isMarkdownMode && !isHtmlMode && onChange && (
              <OnChangePlugin
                ignoreSelectionChange={true}
                onChange={(editorState) => {
                  const jsonString = JSON.stringify(editorState.toJSON());
                  onChange(jsonString, editorState);
                }}
              />
            )}

            {/*
            Its own listener rather than a branch inside the one above, so it
            reports in every format and never becomes an inert prop in markdown
            or html mode.
          */}
            {onChangeEditorState && (
              <OnChangePlugin
                ignoreSelectionChange={true}
                onChange={onChangeEditorState}
              />
            )}

            {isMarkdownMode && (
              <Suspense fallback={null}>
                <MarkdownPlugins
                  value={value}
                  defaultValue={defaultValue}
                  onChange={onChange}
                />
              </Suspense>
            )}

            {isHtmlMode && (
              <Suspense fallback={null}>
                <HtmlPlugins
                  value={value}
                  defaultValue={defaultValue}
                  onChange={onChange}
                />
              </Suspense>
            )}

            {onStatsChange && <WordCountPlugin onStatsChange={onStatsChange} />}

            {children}
          </div>
        </EditorColorPaletteContext.Provider>
      </EditorProviders>
    </LexicalComposer>
  );
}
