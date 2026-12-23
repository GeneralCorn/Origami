import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import MDEditor from "@uiw/react-md-editor";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { useTheme } from "@/lib/theme";
import { resolveScreenshotSrc } from "@/lib/api/screenshots";
import LiveMarkdownEditor from "./cm6/live-markdown-editor";
import "katex/dist/katex.min.css";

/** "live" edits in place with rendered markdown; "split" is source beside preview. */
export type EditorMode = "live" | "split";

const MODE_KEY = "origami.editor.mode";
const SPLIT_KEY = "origami.editor.split";
const SPLIT_MIN = 0.2;
const SPLIT_MAX = 0.8;

function readNumber(key: string, fallback: number): number {
  const value = Number(window.localStorage.getItem(key));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** The editor mode, remembered across launches. */
export function useEditorMode(): [EditorMode, (mode: EditorMode) => void] {
  const [mode, setMode] = useState<EditorMode>(() =>
    window.localStorage.getItem(MODE_KEY) === "split" ? "split" : "live",
  );
  const update = useCallback((next: EditorMode) => {
    window.localStorage.setItem(MODE_KEY, next);
    setMode(next);
  }, []);
  return [mode, update];
}

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  mode?: EditorMode;
}

export default function MarkdownEditor({ value, onChange, mode = "split" }: MarkdownEditorProps) {
  if (mode === "live") {
    return <LiveMarkdownEditor value={value} onChange={onChange} />;
  }
  return <SplitMarkdownEditor value={value} onChange={onChange} />;
}

function SplitMarkdownEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { theme } = useTheme();
  const scrollRestore = useRef<{ el: HTMLTextAreaElement; top: number } | null>(
    null
  );
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [split, setSplit] = useState(() => readNumber(SPLIT_KEY, 0.5));
  const [toolbarHeight, setToolbarHeight] = useState(0);
  const [dragging, setDragging] = useState(false);

  // Restore scroll position synchronously before paint.
  useLayoutEffect(() => {
    if (scrollRestore.current) {
      scrollRestore.current.el.scrollTop = scrollRestore.current.top;
      scrollRestore.current = null;
    }
  });

  // The divider starts below MDEditor's toolbar, whose height depends on wrapping.
  useEffect(() => {
    const toolbar = wrapRef.current?.querySelector<HTMLElement>(".w-md-editor-toolbar");
    if (!toolbar) return;
    const observer = new ResizeObserver(() => setToolbarHeight(toolbar.offsetHeight));
    observer.observe(toolbar);
    setToolbarHeight(toolbar.offsetHeight);
    return () => observer.disconnect();
  }, []);

  const startDrag = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    event.preventDefault();
    const bounds = wrap.getBoundingClientRect();
    let latest = split;
    setDragging(true);
    const onMove = (move: PointerEvent) => {
      latest = Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, (move.clientX - bounds.left) / bounds.width));
      setSplit(latest);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.localStorage.setItem(SPLIT_KEY, latest.toFixed(3));
      setDragging(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, [split]);

  const resetSplit = useCallback(() => {
    window.localStorage.removeItem(SPLIT_KEY);
    setSplit(0.5);
  }, []);

  const handleChange = useCallback(
    (val?: string) => onChange(val ?? ""),
    [onChange]
  );

  // Intercept the closing $ that completes $$[content]$$ and expand to block format.
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key !== "$") return;

      const ta = e.currentTarget;
      const pos = ta.selectionStart;
      const before = ta.value.slice(0, pos);

      // This $ would turn $$[content]$ into $$[content]$$
      const match = before.match(/\$\$([^\n]*)\$$/);
      if (!match) return;

      e.preventDefault();

      const content = match[1];
      const matchStart = before.length - match[0].length;
      const after = ta.value.slice(pos);

      scrollRestore.current = { el: ta, top: ta.scrollTop };

      onChange(
        ta.value.slice(0, matchStart) + "$$\n" + content + "\n$$" + after
      );
    },
    [onChange]
  );

  return (
    <div
      ref={wrapRef}
      className={`md-split relative h-full flex flex-col ${dragging ? "md-split--dragging" : ""}`}
      style={{ "--md-split": `${(split * 100).toFixed(2)}%` } as React.CSSProperties}
      data-color-mode={theme === "light" ? "light" : "dark"}
    >
      {/* Markdown editor */}
      <div className="flex-1 overflow-hidden">
        <MDEditor
          value={value}
          onChange={handleChange}
          height="100%"
          visibleDragbar={false}
          preview="live"
          textareaProps={{ onKeyDown: handleKeyDown }}
          previewOptions={{
            remarkPlugins: [remarkMath],
            rehypePlugins: [rehypeKatex],
            // Collection notes embed screenshots by the relative path the
            // backend writes; the preview needs the served URL with the
            // launch token to actually draw them.
            urlTransform: resolveScreenshotSrc,
          }}
        />
      </div>
      {/* Shown only while MDEditor is in its side-by-side mode (see globals.css). */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize source and preview"
        aria-valuenow={Math.round(split * 100)}
        aria-valuemin={SPLIT_MIN * 100}
        aria-valuemax={SPLIT_MAX * 100}
        title="Drag to resize. Double-click to reset."
        onPointerDown={startDrag}
        onDoubleClick={resetSplit}
        className="md-split-handle"
        style={{ top: toolbarHeight }}
      />
    </div>
  );
}
