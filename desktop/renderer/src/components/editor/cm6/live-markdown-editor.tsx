import { useEffect, useRef } from "react";

import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { Annotation, Compartment, EditorState, Transaction } from "@codemirror/state";
import { EditorView, drawSelection, keymap, placeholder } from "@codemirror/view";
import { tags } from "@lezer/highlight";

import { resolveScreenshotSrc } from "@/lib/api/screenshots";

import { imageBlocks } from "./image-block";
import { livePreview } from "./live-preview";

import "katex/dist/katex.min.css";

interface LiveMarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
}

/**
 * One pane that is both the source and the page, the way Obsidian's live
 * preview works: markdown renders in place, and the line holding the caret
 * shows its raw syntax so it can be edited. The document is the same plain
 * markdown file the split editor writes.
 */

/** Marks a document swap that came from props, so it is not reported back as an edit. */
const external = Annotation.define<boolean>();

const highlight = HighlightStyle.define([
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.url, color: "var(--muted-foreground)" },
  { tag: tags.monospace, fontFamily: "var(--font-mono, ui-monospace, monospace)" },
  // Marks still visible on the line being edited read as syntax, not text.
  { tag: tags.processingInstruction, color: "var(--muted-foreground)" },
  { tag: tags.contentSeparator, color: "var(--muted-foreground)" },
  { tag: tags.comment, color: "var(--muted-foreground)" },
]);

const baseTheme = EditorView.theme({
  "&": {
    height: "100%",
    fontSize: "15px",
    color: "var(--foreground)",
    backgroundColor: "var(--background)",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    fontFamily: "var(--font-sans, Inter Variable, system-ui, sans-serif)",
    lineHeight: "1.65",
    overflow: "auto",
  },
  ".cm-content": {
    maxWidth: "760px",
    margin: "0 auto",
    padding: "20px 32px 40vh 32px",
    caretColor: "var(--foreground)",
  },
  ".cm-line": { padding: "0" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--foreground)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--accent)",
  },
  ".cm-placeholder": { color: "var(--muted-foreground)" },
});

export default function LiveMarkdownEditor({ value, onChange }: LiveMarkdownEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const historyRef = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const view = new EditorView({
      state: EditorState.create({
        doc: value,
        extensions: [
          historyRef.current.of(history()),
          drawSelection(),
          EditorView.lineWrapping,
          markdown({ base: markdownLanguage }),
          syntaxHighlighting(highlight),
          imageBlocks({ resolveSrc: resolveScreenshotSrc }),
          livePreview(),
          placeholder("Start writing…"),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          EditorView.updateListener.of((update) => {
            // Opening a note is not an edit: echoing it would autosave the
            // unchanged file and bump its modified time.
            if (!update.docChanged) return;
            if (update.transactions.some((tr) => tr.annotation(external))) return;
            onChangeRef.current(update.state.doc.toString());
          }),
          baseTheme,
        ],
      }),
      parent: host,
    });
    viewRef.current = view;

    return () => {
      viewRef.current = null;
      view.destroy();
    };
    // Mount once. External value changes are reconciled by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reconcile an externally driven value (note switch, AI append) without
  // echoing the editor's own edits back. Cycling the history compartment
  // drops undo entries recorded against the previous document.
  useEffect(() => {
    const view = viewRef.current;
    if (!view || view.state.doc.toString() === value) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
      annotations: [Transaction.addToHistory.of(false), external.of(true)],
      effects: historyRef.current.reconfigure([]),
    });
    view.dispatch({ effects: historyRef.current.reconfigure(history()) });
  }, [value]);

  return <div ref={hostRef} className="h-full min-h-0 overflow-hidden" data-testid="live-editor" />;
}
