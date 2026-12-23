import { API_URL, apiFetch } from "./config";
import type { SourceType } from "./library";

export interface GraphNode {
  id: string;
  title: string;
  source_type: SourceType;
  collection: string;
  origin: string;
  trust: "trusted" | "untrusted";
  segments: number;
  cluster: number;
  /** How many nearest-neighbour edges touch this node. */
  degree: number;
  x: number;
  y: number;
  z: number;
}

export interface GraphEdge {
  /** Indexes into `nodes`, source below target. */
  source: number;
  target: number;
  /** Cosine similarity between the two documents' mean vectors. */
  weight: number;
}

export interface GraphCluster {
  id: number;
  /** Words the cluster's documents share and the rest of the library lacks. */
  label: string;
  size: number;
  x: number;
  y: number;
  z: number;
}

export interface KnowledgeGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  clusters: GraphCluster[];
  passages: {
    /** Flat x, y, z triples, one per passage shown. */
    positions: number[];
    /** The node each passage belongs to. */
    owners: number[];
    /** Passages in the store, which exceeds the number shown once a cap applies. */
    total: number;
  };
  layout: "force" | "projection" | "single" | "empty";
  /** The embedding model whose vectors placed the nodes. */
  model: string;
}

export async function fetchGraph(): Promise<KnowledgeGraph> {
  const response = await apiFetch(`${API_URL}/api/graph`);
  if (!response.ok) {
    throw new Error(`Failed to fetch the graph: ${response.statusText}`);
  }
  return response.json();
}
