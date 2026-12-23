import { syntaxTree } from "@codemirror/language";
import { RangeSetBuilder, StateField, type EditorState, type Extension, type Range } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import type { SyntaxNode, SyntaxNodeRef } from "@lezer/common";
import katex from "katex";

/**
 * Obsidian-style live preview for a CodeMirror 6 markdown document.
 *
 * The document stays plain markdown; nothing here writes to it except the
 * task checkbox, which flips `[ ]` and `[x]` the way typing would. Syntax is
 * hidden and rendered everywhere except where the selection is, so the line
 * being edited shows its raw source and every other line reads as the page.
 *
 *   inline (ViewPlugin, visible ranges only)
 *     heading marks, emphasis and strike marks, inline code, links,
 *     quote marks, list bullets, task boxes, rules, fences, inline math
 *   block (StateField, because CM6 refuses block decorations from plugins)
 *     HTML comments on their own lines, display math
 *
 * Inline syntax is revealed per line. Blocks are revealed when the
 * selection touches any line of the block.
 */

// -- Widgets ---------------------------------------------------------------

class BulletWidget extends WidgetType {
  eq(): boolean {
    return true;
  }

  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-lp-bullet";
    span.textContent = "•";
    return span;
  }
}

class CheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }

  eq(other: CheckboxWidget): boolean {
    return other.checked === this.checked;
  }

  toDOM(): HTMLElement {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = this.checked;
    box.className = "cm-lp-task";
    box.setAttribute("aria-label", this.checked ? "Mark as not done" : "Mark as done");
    return box;
  }

  ignoreEvent(event: Event): boolean {
    return event.type !== "mousedown";
  }
}

class RuleWidget extends WidgetType {
  eq(): boolean {
    return true;
  }

  toDOM(): HTMLElement {
    const rule = document.createElement("span");
    rule.className = "cm-lp-rule";
    return rule;
  }
}

class MathWidget extends WidgetType {
  constructor(
    readonly tex: string,
    readonly display: boolean,
  ) {
    super();
  }

  eq(other: MathWidget): boolean {
    return other.tex === this.tex && other.display === this.display;
  }

  toDOM(): HTMLElement {
    const el = document.createElement(this.display ? "div" : "span");
    el.className = this.display ? "cm-lp-math-block" : "cm-lp-math";
    el.innerHTML = katex.renderToString(this.tex, { displayMode: this.display, throwOnError: false });
    return el;
  }

  ignoreEvent(event: Event): boolean {
    return event.type !== "mousedown";
  }
}

const hidden = Decoration.replace({});
const bullet = Decoration.replace({ widget: new BulletWidget() });
const rule = Decoration.replace({ widget: new RuleWidget() });

function lineClass(name: string): Decoration {
  return Decoration.line({ class: name });
}

const HEADING_LINES = [1, 2, 3, 4, 5, 6].map((level) => lineClass(`cm-lp-h cm-lp-h${level}`));
const QUOTE_LINE = lineClass("cm-lp-quote");
const CODE_LINE = lineClass("cm-lp-codeblock");
const CODE_FIRST = lineClass("cm-lp-codeblock cm-lp-codeblock-first");
const CODE_LAST = lineClass("cm-lp-codeblock cm-lp-codeblock-last");
const INLINE_CODE = Decoration.mark({ class: "cm-lp-inline-code" });
const LINK_TEXT = Decoration.mark({ class: "cm-lp-link" });

// -- Selection helpers -----------------------------------------------------

/** Line numbers the selection touches; inline syntax on these lines is shown raw. */
function activeLines(state: EditorState): Set<number> {
  const lines = new Set<number>();
  for (const range of state.selection.ranges) {
    const first = state.doc.lineAt(range.from).number;
    const last = state.doc.lineAt(range.to).number;
    for (let n = first; n <= last; n += 1) lines.add(n);
  }
  return lines;
}

/** Whether the selection touches [from, to], boundaries included. */
function touches(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some((range) => range.from <= to && range.to >= from);
}

/** Skip one space after a mark, so `# Title` hides `# ` rather than leaving a gap. */
function withSpace(state: EditorState, to: number): number {
  return state.doc.sliceString(to, to + 1) === " " ? to + 1 : to;
}

const CODE_NODES = new Set(["FencedCode", "CodeBlock", "InlineCode", "CodeText"]);

function insideCode(state: EditorState, pos: number): boolean {
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1); node; node = node.parent) {
    if (CODE_NODES.has(node.name)) return true;
  }
  return false;
}

// -- Inline decorations ----------------------------------------------------

// `$x$` but not `$$`, not an escaped `\$`, and not `$ 5 and $ 6` prices.
const INLINE_MATH = /(?<![\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\$)/g;

function inlineDecorations(view: EditorView): DecorationSet {
  const { state } = view;
  // An unfocused editor still has a caret at the top of the note; showing
  // that line's source before anyone clicks reads as a rendering bug.
  const active = view.hasFocus ? activeLines(state) : new Set<number>();
  const found: Range<Decoration>[] = [];
  const lineOf = (pos: number) => state.doc.lineAt(pos).number;
  const isActive = (pos: number) => active.has(lineOf(pos));

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter: (node: SyntaxNodeRef) => {
        const name = node.name;

        const heading = /^ATXHeading(\d)$/.exec(name);
        if (heading) {
          const line = state.doc.lineAt(node.from);
          found.push(HEADING_LINES[Number(heading[1]) - 1].range(line.from));
          return;
        }

        switch (name) {
          case "HeaderMark":
            if (node.node.parent?.name.startsWith("ATXHeading") && !isActive(node.from)) {
              found.push(hidden.range(node.from, withSpace(state, node.to)));
            }
            return;

          case "EmphasisMark":
          case "StrikethroughMark":
            if (!isActive(node.from)) found.push(hidden.range(node.from, node.to));
            return;

          case "InlineCode": {
            const marks = node.node.getChildren("CodeMark");
            if (marks.length === 2 && marks[0].to < marks[1].from) {
              found.push(INLINE_CODE.range(marks[0].to, marks[1].from));
              if (!isActive(node.from)) {
                found.push(hidden.range(marks[0].from, marks[0].to));
                found.push(hidden.range(marks[1].from, marks[1].to));
              }
            }
            return false;
          }

          case "Link": {
            const marks = node.node.getChildren("LinkMark");
            // `[text]` with no `(url)` is literal brackets in a note, not a link.
            if (!node.node.getChild("URL") || marks.length < 2 || marks[0].to >= marks[1].from) return;
            found.push(LINK_TEXT.range(marks[0].to, marks[1].from));
            if (!isActive(node.from)) {
              found.push(hidden.range(marks[0].from, marks[0].to));
              found.push(hidden.range(marks[1].from, node.to));
            }
            return false;
          }

          case "Blockquote": {
            for (let pos = node.from; pos <= node.to; ) {
              const line = state.doc.lineAt(pos);
              found.push(QUOTE_LINE.range(line.from));
              pos = line.to + 1;
            }
            return;
          }

          case "QuoteMark":
            if (!isActive(node.from)) found.push(hidden.range(node.from, withSpace(state, node.to)));
            return;

          case "ListMark": {
            if (isActive(node.from)) return;
            const item = node.node.parent;
            const task = item?.getChild("Task");
            if (task) {
              // The checkbox stands in for the bullet as well as the brackets.
              found.push(hidden.range(node.from, withSpace(state, node.to)));
            } else if (item?.parent?.name === "BulletList") {
              found.push(bullet.range(node.from, node.to));
            }
            return;
          }

          case "TaskMarker":
            if (!isActive(node.from)) {
              const checked = /x/i.test(state.doc.sliceString(node.from, node.to));
              found.push(
                Decoration.replace({ widget: new CheckboxWidget(checked) }).range(node.from, withSpace(state, node.to)),
              );
            }
            return;

          case "HorizontalRule":
            if (!isActive(node.from)) found.push(rule.range(node.from, node.to));
            return;

          case "FencedCode": {
            const first = state.doc.lineAt(node.from);
            const last = state.doc.lineAt(node.to);
            const open = !touches(state, first.from, last.to);
            for (let n = first.number; n <= last.number; n += 1) {
              const line = state.doc.line(n);
              const deco = n === first.number ? CODE_FIRST : n === last.number ? CODE_LAST : CODE_LINE;
              found.push(deco.range(line.from));
              // Fences collapse to an empty padded line when the caret is elsewhere.
              const isFence = (n === first.number || n === last.number) && /^\s*(```|~~~)/.test(line.text);
              if (open && isFence && line.length) found.push(hidden.range(line.from, line.to));
            }
            return false;
          }

          case "Comment":
            // An inline comment inside a paragraph. Whole-line comments are
            // CommentBlock and are collapsed by the block field below.
            if (!isActive(node.from)) found.push(hidden.range(node.from, node.to));
            return;
        }
        return;
      },
    });

    // Inline math is not part of the markdown grammar, so it is found by text.
    for (let pos = from; pos <= to; ) {
      const line = state.doc.lineAt(pos);
      if (!active.has(line.number)) {
        for (const match of line.text.matchAll(INLINE_MATH)) {
          const start = line.from + (match.index ?? 0);
          if (insideCode(state, start)) continue;
          found.push(
            Decoration.replace({ widget: new MathWidget(match[1], false) }).range(start, start + match[0].length),
          );
        }
      }
      pos = line.to + 1;
    }
  }

  return Decoration.set(found, true);
}

const inlinePlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = inlineDecorations(view);
    }

    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.selectionSet ||
        update.focusChanged ||
        update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      ) {
        this.decorations = inlineDecorations(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

// -- Block decorations -----------------------------------------------------

const collapsed = Decoration.replace({ block: true });

function blockDecorations(state: EditorState): DecorationSet {
  const ranges: Array<{ from: number; to: number; deco: Decoration }> = [];

  syntaxTree(state).iterate({
    enter(node) {
      if (node.name !== "CommentBlock") return;
      const first = state.doc.lineAt(node.from);
      const last = state.doc.lineAt(Math.max(node.from, node.to - 1));
      // Only a comment that owns its lines, so no visible text is swallowed.
      if (state.doc.sliceString(first.from, last.to).trim() !== state.doc.sliceString(node.from, node.to).trim()) return;
      if (!touches(state, first.from, last.to)) ranges.push({ from: first.from, to: last.to, deco: collapsed });
      return false;
    },
  });

  // Display math: `$$` alone on a line through the next `$$` line, or `$$...$$` on one line.
  for (let n = 1; n <= state.doc.lines; n += 1) {
    const line = state.doc.line(n);
    const text = line.text.trim();
    if (!text.startsWith("$$") || insideCode(state, line.from)) continue;
    let tex: string | null = null;
    let end = line;
    if (text.length > 4 && text.endsWith("$$")) {
      tex = text.slice(2, -2);
    } else if (text === "$$") {
      for (let m = n + 1; m <= state.doc.lines; m += 1) {
        if (state.doc.line(m).text.trim() === "$$") {
          end = state.doc.line(m);
          tex = state.doc.sliceString(line.to + 1, Math.max(line.to + 1, end.from - 1));
          break;
        }
      }
    }
    if (tex === null) continue;
    if (!touches(state, line.from, end.to)) {
      ranges.push({
        from: line.from,
        to: end.to,
        deco: Decoration.replace({ widget: new MathWidget(tex, true), block: true }),
      });
    }
    n = end.number;
  }

  ranges.sort((a, b) => a.from - b.from);
  const builder = new RangeSetBuilder<Decoration>();
  let last = -1;
  for (const { from, to, deco } of ranges) {
    if (from <= last) continue;
    builder.add(from, to, deco);
    last = to;
  }
  return builder.finish();
}

const blockField = StateField.define<DecorationSet>({
  create: blockDecorations,
  update(value, tr) {
    if (tr.docChanged || tr.selection || syntaxTree(tr.startState) !== syntaxTree(tr.state)) {
      return blockDecorations(tr.state);
    }
    return value;
  },
  provide: (field) => EditorView.decorations.from(field),
});

// -- Interaction -----------------------------------------------------------

const handlers = EditorView.domEventHandlers({
  mousedown(event, view) {
    const target = event.target as HTMLElement | null;
    if (!target) return false;

    // A task box flips its own marker and leaves the caret where it was. The
    // widget replaces the marker, so its position is the marker's `[`.
    if (target instanceof HTMLInputElement && target.classList.contains("cm-lp-task")) {
      const pos = view.posAtDOM(target);
      const marker = view.state.doc.sliceString(pos, pos + 3);
      if (/^\[[ xX]\]$/.test(marker)) {
        view.dispatch({ changes: { from: pos + 1, to: pos + 2, insert: marker[1] === " " ? "x" : " " } });
      }
      event.preventDefault();
      return true;
    }

    // Cmd/Ctrl-click follows a rendered web link instead of revealing it.
    const link = target.closest(".cm-lp-link");
    if (link && (event.metaKey || event.ctrlKey)) {
      const pos = view.posAtDOM(link);
      let url = "";
      syntaxTree(view.state).iterate({
        from: pos,
        to: pos,
        enter(node) {
          if (node.name === "Link") {
            const child = node.node.getChild("URL");
            if (child) url = view.state.doc.sliceString(child.from, child.to);
          }
        },
      });
      if (/^https?:\/\//.test(url)) {
        window.open(url, "_blank", "noopener");
        event.preventDefault();
        return true;
      }
    }

    // A rendered math block reveals its source when clicked.
    const math = target.closest(".cm-lp-math-block, .cm-lp-math");
    if (math) {
      const pos = view.posAtDOM(math);
      view.dispatch({ selection: { anchor: Math.min(pos + 1, view.state.doc.length) } });
      view.focus();
      event.preventDefault();
      return true;
    }
    return false;
  },
});

// -- Theme -----------------------------------------------------------------

const theme = EditorView.theme({
  ".cm-lp-h": { fontWeight: "700", lineHeight: "1.3" },
  ".cm-lp-h1": { fontSize: "1.75em", paddingTop: "0.6em", paddingBottom: "0.2em" },
  ".cm-lp-h2": { fontSize: "1.4em", paddingTop: "0.5em", paddingBottom: "0.15em" },
  ".cm-lp-h3": { fontSize: "1.2em", paddingTop: "0.4em" },
  ".cm-lp-h4, .cm-lp-h5, .cm-lp-h6": { fontSize: "1.05em", paddingTop: "0.3em" },
  ".cm-lp-quote": {
    borderLeft: "3px solid var(--border)",
    paddingLeft: "14px !important",
    color: "var(--muted-foreground)",
  },
  ".cm-lp-codeblock": {
    fontFamily: "var(--font-mono, ui-monospace, monospace)",
    fontSize: "0.9em",
    backgroundColor: "var(--muted)",
    paddingLeft: "14px !important",
    paddingRight: "14px !important",
  },
  ".cm-lp-codeblock-first": { borderTopLeftRadius: "6px", borderTopRightRadius: "6px", paddingTop: "4px" },
  ".cm-lp-codeblock-last": { borderBottomLeftRadius: "6px", borderBottomRightRadius: "6px", paddingBottom: "4px" },
  ".cm-lp-inline-code": {
    fontFamily: "var(--font-mono, ui-monospace, monospace)",
    fontSize: "0.9em",
    backgroundColor: "var(--muted)",
    borderRadius: "4px",
    padding: "1px 4px",
  },
  ".cm-lp-link": { color: "var(--ring)", textDecoration: "underline", textUnderlineOffset: "2px", cursor: "text" },
  ".cm-lp-bullet": { color: "var(--muted-foreground)", display: "inline-block", width: "0.9em" },
  ".cm-lp-task": { margin: "0 6px 0 0", verticalAlign: "middle", cursor: "pointer" },
  ".cm-lp-rule": {
    display: "inline-block",
    width: "100%",
    height: "0",
    borderTop: "1px solid var(--border)",
    verticalAlign: "middle",
  },
  ".cm-lp-math-block": { padding: "8px 0", textAlign: "center", cursor: "pointer", overflowX: "auto" },
  ".cm-lp-math": { cursor: "pointer" },
});

export function livePreview(): Extension {
  return [inlinePlugin, blockField, handlers, theme];
}
