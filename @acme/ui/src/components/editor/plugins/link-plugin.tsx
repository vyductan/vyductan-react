/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */
import type { JSX } from "react";
import { useEffect } from "react";
import { AutoLinkNode, LinkNode } from "@lexical/link";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { LinkPlugin as LexicalLinkPlugin } from "@lexical/react/LexicalLinkPlugin";
import { mergeRegister } from "@lexical/utils";
import { $isTextNode } from "lexical";

import { validateUrl } from "../utils/url";

/**
 * A link with no words in it goes: nothing a reader can see or follow, but
 * kept and written out with the page (`[](url)` in markdown). A journal's
 * to-do held one, saved, beside the URL's own link. A link holding only an
 * image or other inline block has no text either, and stays.
 */
function $removeIfEmpty(link: LinkNode) {
  const empty = link
    .getChildren()
    .every((child) => $isTextNode(child) && child.getTextContentSize() === 0);
  if (empty) link.remove();
}

export function LinkPlugin(): JSX.Element {
  const [editor] = useLexicalComposerContext();

  // A transform: in the update that left the link empty, or — for links
  // already there — the first update after it is registered, the page's
  // load. Not a write of its own after the load, which a VS Code page
  // would take for an edit.
  // Each kind only where the editor has it: an image's caption editor has
  // links but no autolinks.
  useEffect(
    () =>
      mergeRegister(
        ...[LinkNode, AutoLinkNode]
          .filter((klass) => editor.hasNodes([klass]))
          .map((klass) => editor.registerNodeTransform(klass, $removeIfEmpty)),
      ),
    [editor],
  );

  return <LexicalLinkPlugin validateUrl={validateUrl} />;
}
