import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LocateFixed, Orbit, Rows3, Search, Sparkles, X } from "lucide-react";

import { fetchGraph, type GraphNode, type KnowledgeGraph } from "@/lib/api/graph";
import type { SourceType } from "@/lib/api/library";
import { HeaderButton, PageHeader } from "@/components/layout/app-shell";
import { useNavigate } from "@/lib/router";
import { resolveHexColor, useTheme, type Theme } from "@/lib/theme";

import { GraphScene, type SceneLabel } from "./graph-scene";

// Chosen by search rather than by eye. In a scatter any two colours can end
// up side by side, and the usual eight-hue chart palette fails that test.
// Every pair here clears the colour-blind (8) and normal-vision (15) OKLab
// distance floors on each theme's panel colour.
const CLUSTER_COLORS: Record<Theme, string[]> = {
  light: ["#5296df", "#e02159", "#2e7a50", "#aa9117", "#5828c4", "#980067"],
  dark: ["#469efa", "#e62a38", "#1fb870", "#e17f08", "#805ef9", "#ca38b1"],
  palenight: ["#469efa", "#e62a38", "#1fb870", "#e17f08", "#805ef9", "#ca38b1"],
};

const KIND_NAMES: Record<GraphNode["source_type"], string> = {
  pdf: "PDF",
  note: "Note",
  snippet: "Snippet",
  screenshot: "Screenshot",
  photo: "Photo",
  calendar: "Calendar event",
  message: "Message",
};

const LABEL_CLASSES: Record<SceneLabel["kind"], string> = {
  cluster:
    "whitespace-nowrap text-[12px] font-medium text-foreground/80 [text-shadow:0_0_8px_var(--card),0_0_3px_var(--card)]",
  node: "max-w-72 truncate rounded-full bg-popover px-2.5 py-1 text-[12px] text-popover-foreground shadow-md ring-1 ring-border/70",
};

const HIDDEN = 0;
const DIMMED = 0.3;
const BACKGROUND = 0.5;
const NEIGHBOUR_LABELS = 4;

interface Neighbour {
  index: number;
  weight: number;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function ToggleButton({
  pressed,
  onClick,
  label,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors @2xl:px-3 ${
        pressed ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-foreground"
      }`}
    >
      {children}
      <span className="hidden @2xl:inline">{label}</span>
    </button>
  );
}

export function GraphView() {
  const navigate = useNavigate();
  const { theme } = useTheme();
  const [graph, setGraph] = useState<KnowledgeGraph | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasWebgl, setHasWebgl] = useState(true);
  const [selected, setSelected] = useState(-1);
  const [hovered, setHovered] = useState(-1);
  const [pinnedCluster, setPinnedCluster] = useState(-1);
  const [query, setQuery] = useState("");
  // The kinds shown. Empty shows every kind, so the filter never starts closed.
  const [kinds, setKinds] = useState<ReadonlySet<SourceType>>(() => new Set());
  const [showPassages, setShowPassages] = useState(false);
  const [spinning, setSpinning] = useState(() => !prefersReducedMotion());
  const stageRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<GraphScene | null>(null);

  useEffect(() => {
    let live = true;
    fetchGraph()
      .then((data) => live && setGraph(data))
      .catch((cause) => live && setError(cause instanceof Error ? cause.message : String(cause)));
    return () => {
      live = false;
    };
  }, []);

  const neighbours = useMemo(() => {
    const byNode = new Map<number, Neighbour[]>();
    for (const edge of graph?.edges ?? []) {
      byNode.set(edge.source, [...(byNode.get(edge.source) ?? []), { index: edge.target, weight: edge.weight }]);
      byNode.set(edge.target, [...(byNode.get(edge.target) ?? []), { index: edge.source, weight: edge.weight }]);
    }
    for (const list of byNode.values()) {
      list.sort((a, b) => b.weight - a.weight);
    }
    return byNode;
  }, [graph]);

  const kindCounts = useMemo(() => {
    const counts = new Map<SourceType, number>();
    for (const node of graph?.nodes ?? []) {
      counts.set(node.source_type, (counts.get(node.source_type) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [graph]);

  const shown = useCallback(
    (index: number) => kinds.size === 0 || kinds.has(graph?.nodes[index]?.source_type as SourceType),
    [graph, kinds],
  );

  const clusterSizes = useMemo(() => {
    const sizes = new Map<number, number>();
    graph?.nodes.forEach((node, index) => {
      if (shown(index)) {
        sizes.set(node.cluster, (sizes.get(node.cluster) ?? 0) + 1);
      }
    });
    return sizes;
  }, [graph, shown]);

  const shownCount = useMemo(
    () => [...clusterSizes.values()].reduce((total, size) => total + size, 0),
    [clusterSizes],
  );

  const toggleKind = useCallback((kind: SourceType) => {
    setKinds((current) => {
      const next = new Set(current);
      if (next.has(kind)) {
        next.delete(kind);
      } else {
        next.add(kind);
      }
      return next;
    });
  }, []);

  // A document filtered out of view cannot stay selected or pin its group.
  useEffect(() => {
    if (selected >= 0 && !shown(selected)) {
      setSelected(-1);
    }
    if (pinnedCluster >= 0 && !clusterSizes.has(pinnedCluster)) {
      setPinnedCluster(-1);
    }
  }, [selected, pinnedCluster, shown, clusterSizes]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!graph || !needle) {
      return null;
    }
    return graph.nodes.flatMap((node, index) =>
      shown(index) && node.title.toLowerCase().includes(needle) ? [index] : [],
    );
  }, [graph, query, shown]);

  const strengths = useMemo(() => {
    if (!graph || (!matches && pinnedCluster < 0 && selected < 0 && kinds.size === 0)) {
      return null;
    }
    const values = new Float32Array(graph.nodes.length).fill(1);
    const matched = matches ? new Set(matches) : null;
    const near = selected >= 0 ? new Set((neighbours.get(selected) ?? []).map((n) => n.index)) : null;
    graph.nodes.forEach((node, index) => {
      if (!shown(index)) {
        values[index] = HIDDEN;
      } else if ((matched && !matched.has(index)) || (pinnedCluster >= 0 && node.cluster !== pinnedCluster)) {
        values[index] = DIMMED;
      } else if (near && index !== selected && !near.has(index)) {
        values[index] = BACKGROUND;
      }
    });
    return values;
  }, [graph, matches, pinnedCluster, selected, neighbours, kinds, shown]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!graph?.nodes.length || !stage) {
      return;
    }
    let scene: GraphScene;
    try {
      scene = new GraphScene(
        stage,
        graph,
        {
          onHover: setHovered,
          onSelect: (index) => {
            setSelected(index);
            if (index >= 0) {
              setPinnedCluster((pinned) => (pinned >= 0 && graph.nodes[index].cluster !== pinned ? -1 : pinned));
            }
          },
          onGrab: () => setSpinning(false),
        },
        LABEL_CLASSES,
        !prefersReducedMotion(),
      );
    } catch {
      setHasWebgl(false);
      return;
    }
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [graph]);

  useEffect(() => {
    const styles = getComputedStyle(document.documentElement);
    sceneRef.current?.setColors({
      ink: resolveHexColor(styles.getPropertyValue("--foreground").trim()),
      surface: resolveHexColor(styles.getPropertyValue("--card").trim()),
      clusters: CLUSTER_COLORS[theme],
    });
  }, [graph, theme]);

  useEffect(() => {
    sceneRef.current?.setEmphasis({ strengths, selected });
  }, [graph, strengths, selected]);

  useEffect(() => {
    sceneRef.current?.setPassagesVisible(showPassages);
  }, [graph, showPassages]);

  useEffect(() => {
    sceneRef.current?.setAutoRotate(spinning);
  }, [graph, spinning]);

  useEffect(() => {
    if (!graph) {
      return;
    }
    const named = new Set<number>();
    if (hovered >= 0) {
      named.add(hovered);
    }
    if (selected >= 0) {
      named.add(selected);
      (neighbours.get(selected) ?? [])
        .filter((n) => shown(n.index))
        .slice(0, NEIGHBOUR_LABELS)
        .forEach((n) => named.add(n.index));
    }
    const labels: SceneLabel[] = [...named].map((index) => {
      const node = graph.nodes[index];
      return { key: `node-${index}`, text: node.title, kind: "node", x: node.x, y: node.y, z: node.z, node: index };
    });
    for (const cluster of graph.clusters) {
      if (cluster.label && clusterSizes.has(cluster.id) && (pinnedCluster < 0 || cluster.id === pinnedCluster)) {
        labels.push({
          key: `cluster-${cluster.id}`,
          text: cluster.label,
          kind: "cluster",
          x: cluster.x,
          y: cluster.y,
          z: cluster.z,
        });
      }
    }
    sceneRef.current?.setLabels(labels);
  }, [graph, hovered, selected, pinnedCluster, neighbours, shown, clusterSizes]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelected(-1);
        setPinnedCluster(-1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const goTo = useCallback((index: number) => {
    setSelected(index);
    setSpinning(false);
    sceneRef.current?.focusNode(index);
  }, []);

  const palette = CLUSTER_COLORS[theme];
  const node = graph && selected >= 0 ? graph.nodes[selected] : null;
  const shownPassages = graph ? graph.passages.owners.length : 0;
  const modelName = graph?.model.split(":").pop()?.split("/").pop() ?? "";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Knowledge graph"
        meta={
          graph?.nodes.length
            ? `${(kinds.size ? `${shownCount.toLocaleString()} of ` : "") + graph.nodes.length.toLocaleString()} documents, ${graph.passages.total.toLocaleString()} passages`
            : null
        }
      >
        <HeaderButton icon={Rows3} label="View as a list" onClick={() => navigate("/library")} />
      </PageHeader>

      <div className="flex min-h-0 flex-1">
        <section className="@container relative min-w-0 flex-1 overflow-hidden bg-card">
          {error ? (
            <p className="p-8 text-sm text-destructive">Could not load the graph: {error}</p>
          ) : !graph ? (
            <p className="p-8 text-sm text-muted-foreground">Laying out the library…</p>
          ) : graph.nodes.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
              <h2 className="text-base font-semibold">Nothing to map yet</h2>
              <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
                Add a PDF or drop a few screenshots. Each one becomes a point here, placed beside the
                documents it most resembles.
              </p>
              <button
                type="button"
                onClick={() => navigate("/capture")}
                className="mt-1 h-9 rounded-full bg-foreground px-4 text-sm font-medium text-background"
              >
                Add screenshots
              </button>
            </div>
          ) : !hasWebgl ? (
            <p className="p-8 text-sm text-muted-foreground">
              The 3D view needs WebGL, which is not available here. The list view shows the same documents.
            </p>
          ) : (
            <>
              <div ref={stageRef} className="absolute inset-0 cursor-grab" />

              <form
                className="absolute top-3 left-3 flex h-9 w-72 items-center gap-2 rounded-full bg-popover pr-2 pl-3 shadow-sm ring-1 ring-border/70 focus-within:ring-2 focus-within:ring-ring"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (matches?.length) {
                    goTo(matches[0]);
                  }
                }}
              >
                <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Find a document by title"
                  aria-label="Find a document by title"
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                />
                {matches ? (
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {matches.length === 1 ? "1 match" : `${matches.length} matches`}
                  </span>
                ) : null}
                {query ? (
                  <button
                    type="button"
                    aria-label="Clear the search"
                    onClick={() => setQuery("")}
                    className="flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </form>

              {kindCounts.length > 1 ? (
                <div
                  role="group"
                  aria-label="Show documents of these kinds"
                  className="absolute top-14 left-3 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-1 rounded-full bg-popover p-1 shadow-sm ring-1 ring-border/70"
                >
                  <button
                    type="button"
                    aria-pressed={kinds.size === 0}
                    onClick={() => setKinds(new Set())}
                    className={`h-7 rounded-full px-2.5 text-xs font-medium transition-colors ${
                      kinds.size === 0 ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    }`}
                  >
                    All
                  </button>
                  {kindCounts.map(([kind, count]) => {
                    const on = kinds.has(kind);
                    return (
                      <button
                        key={kind}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleKind(kind)}
                        className={`flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors ${
                          on ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-foreground"
                        }`}
                      >
                        {KIND_NAMES[kind] ?? kind}
                        <span className={`tabular-nums ${on ? "opacity-70" : "opacity-60"}`}>{count}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
              <div className="absolute bottom-3 left-3 w-64 rounded-xl bg-popover p-2 shadow-sm ring-1 ring-border/70">
                <ul>
                  {graph.clusters.map((cluster) => {
                    const pinned = pinnedCluster === cluster.id;
                    const size = clusterSizes.get(cluster.id) ?? 0;
                    if (!size) {
                      return null;
                    }
                    return (
                      <li key={cluster.id}>
                        <button
                          type="button"
                          aria-pressed={pinned}
                          onClick={() => setPinnedCluster(pinned ? -1 : cluster.id)}
                          className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs transition-colors ${
                            pinned ? "bg-accent font-medium" : "hover:bg-accent/60"
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: palette[cluster.id % palette.length] }}
                          />
                          <span className="min-w-0 flex-1 truncate">{cluster.label || "Unnamed group"}</span>
                          <span className="tabular-nums text-muted-foreground">{size}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {pinnedCluster >= 0 ? (
                  <button
                    type="button"
                    onClick={() => setPinnedCluster(-1)}
                    className="mt-1 w-full rounded-md px-2 py-1 text-left text-xs font-medium text-foreground transition-colors hover:bg-accent"
                  >
                    Show all groups
                  </button>
                ) : null}
                <p className="mt-1.5 border-t border-border/60 px-2 pt-2 text-[11px] leading-relaxed text-muted-foreground">
                  Documents sit near the ones they read most like. Lines join each to its closest three.
                  {pinnedCluster < 0 ? " Pick a group to bring it forward." : ""}
                  {showPassages ? " Small dots are a document's passages." : ""}
                  {shownPassages < graph.passages.total
                    ? ` Showing ${shownPassages.toLocaleString()} of ${graph.passages.total.toLocaleString()} passages.`
                    : ""}
                  {modelName ? ` Placed with ${modelName}.` : ""}
                </p>
              </div>

              <div className="absolute right-3 bottom-3 flex items-center gap-0.5 rounded-full bg-popover p-1 shadow-sm ring-1 ring-border/70">
                <ToggleButton pressed={showPassages} onClick={() => setShowPassages(!showPassages)} label="Passages">
                  <Sparkles className="h-3.5 w-3.5" />
                </ToggleButton>
                <ToggleButton pressed={spinning} onClick={() => setSpinning(!spinning)} label="Spin">
                  <Orbit className="h-3.5 w-3.5" />
                </ToggleButton>
                <button
                  type="button"
                  aria-label="Reset view"
                  title="Reset view"
                  onClick={() => sceneRef.current?.resetView()}
                  className="flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground @2xl:px-3"
                >
                  <LocateFixed className="h-3.5 w-3.5" />
                  <span className="hidden @2xl:inline">Reset view</span>
                </button>
              </div>
            </>
          )}
        </section>

        {graph && node ? (
          <aside className="flex w-80 shrink-0 flex-col overflow-y-auto border-l border-border/70 bg-card p-5">
            <div className="flex items-start gap-3">
              <h2 className="min-w-0 flex-1 text-[15px] leading-snug font-semibold">{node.title}</h2>
              <button
                type="button"
                aria-label="Close the details"
                onClick={() => setSelected(-1)}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-[5.5rem_1fr] gap-y-1.5 text-xs">
              <dt className="text-muted-foreground">Kind</dt>
              <dd>{KIND_NAMES[node.source_type] ?? node.source_type}</dd>
              <dt className="text-muted-foreground">Group</dt>
              <dd className="flex items-center gap-1.5">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: palette[node.cluster % palette.length] }}
                />
                <span className="truncate">
                  {graph.clusters.find((cluster) => cluster.id === node.cluster)?.label || "Unnamed group"}
                </span>
              </dd>
              <dt className="text-muted-foreground">Passages</dt>
              <dd className="tabular-nums">{node.segments.toLocaleString()}</dd>
              {node.collection ? (
                <>
                  <dt className="text-muted-foreground">Collection</dt>
                  <dd>{node.collection}</dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">Origin</dt>
              <dd>{node.origin}</dd>
              <dt className="text-muted-foreground">Trust</dt>
              <dd>{node.trust}</dd>
            </dl>

            <h3 className="mt-6 text-xs font-medium text-muted-foreground">Linked documents</h3>
            <ul className="mt-1.5 -mx-2">
              {(neighbours.get(selected) ?? []).filter((neighbour) => shown(neighbour.index)).map((neighbour) => (
                <li key={neighbour.index}>
                  <button
                    type="button"
                    onClick={() => goTo(neighbour.index)}
                    className="flex w-full items-baseline gap-3 rounded-lg px-2 py-1.5 text-left text-[13px] leading-snug transition-colors hover:bg-accent"
                  >
                    <span className="line-clamp-2 min-w-0 flex-1">{graph.nodes[neighbour.index].title}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                      {neighbour.weight.toFixed(2)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
              The number is cosine similarity between the two documents, averaged over their passages.
            </p>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
