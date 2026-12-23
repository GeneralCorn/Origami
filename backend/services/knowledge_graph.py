"""The library as a graph: one node per Item, edges between similar Items, a 3D layout.

Everything here is arithmetic over vectors the store already holds. Nothing
is embedded and no model is called, so opening the graph costs a metadata
scan and some linear algebra.

Three choices are worth knowing before changing anything:

1. A node is an Item, placed by the mean direction of its segment vectors.
   Segments appear as a cloud around their Item rather than as nodes of
   their own, because a 300-page PDF would otherwise outvote everything
   near it.
2. Edges are each Item's nearest neighbours, not every pair above a
   threshold. Cosines from a small embedding model sit in a narrow band
   whose position shifts from corpus to corpus, so a fixed cut is either
   empty or a hairball. Rank is stable where magnitude is not.
3. The layout is computed here, not in the renderer. A force simulation in
   the browser costs frames for as long as it runs; finished coordinates
   cost three draw calls, which is what keeps the view cheap to spin.
"""

import math
import re
from collections import Counter

import numpy as np

from services.schema import read_schema_fields

NEIGHBOURS = 3
MAX_CLUSTERS = 6
KMEANS_ITERATIONS = 30
KMEANS_RESTARTS = 12
KMEANS_SEED = 20261222
# The force pass holds every pair of nodes in memory at once. Past this many
# Items the principal-axis projection is used as it stands.
FORCE_LAYOUT_MAX_NODES = 1500
FORCE_PAIR_BUDGET = 100_000
GRAVITY = 0.08
COHESION = 1.5
# The layout is scaled so this share of nodes falls inside the unit sphere.
# Scaling by the farthest node instead lets one outlier shrink everything else.
FRAME_PERCENTILE = 90
SIMILARITY_BLOCK = 1024
MAX_PASSAGES = 20_000
# How far a passage cloud reaches, as a share of the typical distance from
# a node to its nearest neighbour, so clouds touch without merging.
PASSAGE_SPREAD = 0.45
LABEL_TERMS = 3
LABEL_TEXT_CHARS = 6000
TITLE_WEIGHT = 0.5

_TOKEN_RE = re.compile(r"[a-z][a-z0-9]+(?:-[a-z0-9]+)*")
_STOPWORDS = frozenset(
    "the and for with that this from are was were has have had not but can will its our their "
    "which when where what how who why than then also into over under between while each both "
    "such these those may might should would could been being more most less some any all one "
    "two three use used using based via per new show shows shown however therefore thus given "
    "figure table section appendix arxiv preprint abstract introduction conclusion references "
    "own next base you your they them out about only other same very much many well just like "
    "make made way work works first second high low large small good better best "
    "http https www com org pdf png jpg".split()
)


def _unit(rows: np.ndarray) -> np.ndarray:
    return rows / np.maximum(np.linalg.norm(rows, axis=1, keepdims=True), 1e-12)


def _principal_axes(rows: np.ndarray, dims: int = 3) -> np.ndarray:
    """Project rows onto their directions of greatest variance, widest first.

    Each axis is flipped so its largest loading is positive. Eigenvectors
    are only defined up to sign, and without this the same store could come
    back mirrored on the next call.
    """
    centred = rows - rows.mean(axis=0)
    _, vectors = np.linalg.eigh(centred.T @ centred)
    axes = vectors[:, ::-1][:, :dims]
    signs = np.sign(axes[np.argmax(np.abs(axes), axis=0), np.arange(axes.shape[1])])
    signs[signs == 0] = 1.0
    return centred @ (axes * signs)


def item_centroids(vectors: np.ndarray, owners: np.ndarray, item_count: int) -> np.ndarray:
    """One unit vector per Item: the mean direction of its segments."""
    sums = np.zeros((item_count, vectors.shape[1]), dtype=np.float64)
    np.add.at(sums, owners, vectors)
    return _unit(sums)


def neighbour_edges(centroids: np.ndarray, neighbours: int = NEIGHBOURS) -> list[tuple[int, int, float]]:
    """Each Item's nearest neighbours as undirected (low, high, cosine) edges.

    Computed a block of rows at a time so the full similarity matrix never
    exists: at 20,000 Items that matrix alone would be 3 GB.
    """
    count = len(centroids)
    k = min(neighbours, count - 1)
    if k < 1:
        return []
    found: dict[tuple[int, int], float] = {}
    for start in range(0, count, SIMILARITY_BLOCK):
        block = centroids[start:start + SIMILARITY_BLOCK] @ centroids.T
        rows = np.arange(len(block))
        block[rows, start + rows] = -np.inf
        nearest = np.argpartition(-block, k - 1, axis=1)[:, :k]
        for row, targets in enumerate(nearest):
            source = start + row
            for target in targets.tolist():
                found[(min(source, target), max(source, target))] = float(block[row, target])
    return sorted((low, high, weight) for (low, high), weight in found.items())


def cluster_count_for(item_count: int) -> int:
    return min(MAX_CLUSTERS, max(1, round(math.sqrt(item_count))))


def _kmeans(points: np.ndarray, cluster_count: int, rng: np.random.Generator) -> tuple[np.ndarray, float]:
    """One spherical k-means run from a k-means++ start: labels and total cohesion."""
    centres = [points[int(rng.integers(len(points)))]]
    for _ in range(cluster_count - 1):
        distance = 1.0 - np.max(points @ np.array(centres).T, axis=1)
        weights = np.maximum(distance, 0.0) ** 2
        total = weights.sum()
        pick = int(rng.choice(len(points), p=weights / total)) if total > 0 else int(rng.integers(len(points)))
        centres.append(points[pick])
    centres = np.array(centres)
    labels = np.full(len(points), -1, dtype=np.int64)
    for _ in range(KMEANS_ITERATIONS):
        updated = np.argmax(points @ centres.T, axis=1)
        if np.array_equal(updated, labels):
            break
        labels = updated
        for cluster in range(cluster_count):
            members = points[labels == cluster]
            if len(members):
                centres[cluster] = _unit(members.sum(axis=0, keepdims=True))[0]
    return labels, float(np.sum(points * centres[labels]))


def cluster_items(centroids: np.ndarray, cluster_count: int) -> np.ndarray:
    """Group Items by direction, largest cluster numbered 0.

    The corpus mean is removed first. Vectors from a small embedding model
    share a large common component, and with it left in every Item looks
    like every other and one cluster swallows the library. The restarts
    are seeded, so the same store always gets the same grouping: the colour
    of a region is what a person remembers it by.
    """
    count = len(centroids)
    if cluster_count <= 1:
        return np.zeros(count, dtype=np.int64)
    if count <= cluster_count:
        return np.arange(count, dtype=np.int64)
    points = _unit(centroids - centroids.mean(axis=0))
    rng = np.random.default_rng(KMEANS_SEED)
    labels, _ = max((_kmeans(points, cluster_count, rng) for _ in range(KMEANS_RESTARTS)), key=lambda run: run[1])
    order = sorted(set(labels.tolist()), key=lambda c: (-int((labels == c).sum()), c))
    rank = np.zeros(cluster_count, dtype=np.int64)
    rank[order] = np.arange(len(order))
    return rank[labels]


def _force_layout(positions: np.ndarray, edges: list[tuple[int, int, float]], labels: np.ndarray) -> np.ndarray:
    """Fruchterman-Reingold in three dimensions, cooled linearly.

    Every pair repels and every edge pulls, with stronger pull on closer
    neighbours. Each node is also drawn towards the middle of its own
    cluster: three neighbours per node make a sparse graph, and without
    that pull the clusters interleave in the centre and the picture reads
    as one ball. A weak pull towards the origin keeps a component with no
    edge to the rest from drifting out of frame.
    """
    count = len(positions)
    cluster_count = int(labels.max()) + 1
    members = np.bincount(labels, minlength=cluster_count)[:, None]
    spacing = count ** (-1 / 3)
    sources = np.array([low for low, _, _ in edges])
    targets = np.array([high for _, high, _ in edges])
    weights = np.array([weight for _, _, weight in edges])
    spread = weights.max() - weights.min()
    pull = 0.5 + 0.5 * (weights - weights.min()) / spread if spread > 0 else np.ones(len(edges))
    iterations = max(60, min(200, FORCE_PAIR_BUDGET * 100 // (count * count)))
    for step in range(iterations):
        temperature = 0.1 * (1 - step / iterations)
        delta = positions[:, None, :] - positions[None, :, :]
        distance = np.linalg.norm(delta, axis=2)
        np.fill_diagonal(distance, 1.0)
        distance = np.maximum(distance, 1e-6)
        force = (delta * (spacing ** 2 / distance ** 2)[:, :, None]).sum(axis=1)
        span = positions[sources] - positions[targets]
        length = np.linalg.norm(span, axis=1, keepdims=True)
        tug = span * (length / spacing) * pull[:, None]
        np.subtract.at(force, sources, tug)
        np.add.at(force, targets, tug)
        centres = np.zeros((cluster_count, 3))
        np.add.at(centres, labels, positions)
        force += COHESION * ((centres / members)[labels] - positions)
        force -= GRAVITY * positions
        size = np.maximum(np.linalg.norm(force, axis=1, keepdims=True), 1e-9)
        positions = positions + force / size * np.minimum(size, temperature)
    return positions


def layout_items(
    centroids: np.ndarray,
    edges: list[tuple[int, int, float]],
    labels: np.ndarray,
) -> tuple[np.ndarray, str]:
    """Coordinates centred on the origin, and which method produced them.

    The result is rotated onto its own principal axes, so x carries the
    most spread and z the least. The opening camera looks down z and sees
    the widest face.
    """
    count = len(centroids)
    if count == 1:
        return np.zeros((1, 3)), "single"
    positions = _principal_axes(centroids)
    if positions.shape[1] < 3:
        positions = np.pad(positions, ((0, 0), (0, 3 - positions.shape[1])))
    extent = np.abs(positions).max()
    positions = positions / extent if extent > 0 else positions
    # Identical centroids project to the same point, where repulsion has no
    # direction. A fixed, index-derived nudge separates them reproducibly.
    positions = positions + 1e-3 * np.sin(np.arange(count)[:, None] * np.array([12.9898, 78.233, 37.719]))
    method = "projection"
    if 3 <= count <= FORCE_LAYOUT_MAX_NODES and edges:
        positions = _force_layout(positions, edges, labels)
        method = "force"
    positions = _principal_axes(positions)
    frame = np.percentile(np.linalg.norm(positions, axis=1), FRAME_PERCENTILE)
    return (positions / frame if frame > 0 else positions), method


def _nearest_gaps(positions: np.ndarray) -> np.ndarray:
    """Distance from each node to its closest other node, found block by block."""
    gaps = np.full(len(positions), np.inf)
    for start in range(0, len(positions), SIMILARITY_BLOCK):
        block = positions[start:start + SIMILARITY_BLOCK]
        distances = np.linalg.norm(block[:, None, :] - positions[None, :, :], axis=2)
        distances[np.arange(len(block)), np.arange(start, start + len(block))] = np.inf
        gaps[start:start + len(block)] = distances.min(axis=1)
    return gaps


def passage_cloud(
    vectors: np.ndarray,
    owners: np.ndarray,
    centroids: np.ndarray,
    positions: np.ndarray,
) -> tuple[np.ndarray, np.ndarray]:
    """Place each segment near its Item, offset by how it differs from the Item's mean.

    The offsets share one set of axes across the corpus, so two clouds
    leaning the same way differ from their Items in the same way. Distance
    between clouds still belongs to the Items; this does not claim that
    nearby dots from different Items are similar passages.

    Each cloud is sized to its own Item's nearest gap and capped below half
    of it, so a passage is always closer to its own Item than to any other.
    """
    if len(vectors) > MAX_PASSAGES:
        keep = np.linspace(0, len(vectors) - 1, MAX_PASSAGES).astype(np.int64)
        vectors, owners = vectors[keep], owners[keep]
    offsets = _principal_axes(_unit(vectors.astype(np.float64)) - centroids[owners])
    if offsets.shape[1] < 3:
        offsets = np.pad(offsets, ((0, 0), (0, 3 - offsets.shape[1])))
    lengths = np.linalg.norm(offsets, axis=1, keepdims=True)
    reach = np.percentile(lengths, 95)
    if reach <= 0:
        return positions[owners], owners
    offsets = offsets * np.minimum(1.0, reach / np.maximum(lengths, 1e-12)) / reach
    gaps = _nearest_gaps(positions) if len(positions) > 1 else np.ones(1)
    room = PASSAGE_SPREAD * np.minimum(gaps, np.median(gaps))
    return positions[owners] + offsets * room[owners, None], owners


def _distinct_terms(ranked) -> list[str]:
    """The first few ranked terms, keeping one of any family such as agent and agents.

    Plurals and hyphenated compounds score together because they occur
    together, and a name made of three spellings of one word says a third
    of what it could. The shorter spelling is the one kept.
    """
    chosen: list[str] = []
    for token in ranked:
        root = token.removesuffix("es") if token.endswith("ches") else token.removesuffix("s")
        family = next(
            (i for i, kept in enumerate(chosen) if root in kept or kept.removesuffix("s") in token),
            None,
        )
        if family is None:
            if len(chosen) == LABEL_TERMS:
                break
            chosen.append(token)
        elif len(token) < len(chosen[family]):
            chosen[family] = token
    return chosen


def cluster_terms(texts: list[tuple[str, str]], labels: np.ndarray, cluster_count: int) -> list[str]:
    """Name each cluster by the words its Items share and the rest lack.

    A term scores by the share of the cluster's Items that contain it minus
    the share of all other Items that do, so a word every paper uses scores
    nothing and a word one member uses cannot outrank a word they all use.
    Titles count again because a title is the author's own summary. No
    model is involved, so a name is only ever words that occur in the Items
    it names.
    """
    item_count = len(texts)
    title_tokens = [set(_TOKEN_RE.findall(title.casefold())) - _STOPWORDS for title, _ in texts]
    body_tokens = [
        title_tokens[i] | (set(_TOKEN_RE.findall(body.casefold())) - _STOPWORDS)
        for i, (_, body) in enumerate(texts)
    ]
    everywhere = Counter(token for tokens in body_tokens for token in tokens)
    names: list[str] = []
    for cluster in range(cluster_count):
        members = [i for i in range(item_count) if labels[i] == cluster]
        if not members:
            names.append("")
            continue
        others = max(1, item_count - len(members))
        inside = Counter(token for i in members for token in body_tokens[i])
        in_titles = Counter(token for i in members for token in title_tokens[i])
        scored = sorted(
            (
                -(
                    inside[token] / len(members)
                    - (everywhere[token] - inside[token]) / others
                    + TITLE_WEIGHT * in_titles[token] / len(members)
                ),
                token,
            )
            for token in inside
            if len(token) > 2
        )
        names.append(", ".join(_distinct_terms(token for _, token in scored)))
    return names


def build_graph(vectors: np.ndarray, metadatas: list[dict]) -> dict:
    """Turn the store's segment vectors and metadata into nodes, edges and clusters."""
    index_of: dict[str, int] = {}
    nodes: list[dict] = []
    bodies: list[list[str]] = []
    owners = np.full(len(metadatas), -1, dtype=np.int64)
    model = ""
    for row, meta in enumerate(metadatas):
        file_id = meta.get("file_id", "")
        if not file_id:
            continue
        fields = read_schema_fields(meta)
        position = index_of.get(file_id)
        if position is None:
            position = len(nodes)
            index_of[file_id] = position
            nodes.append({
                "id": file_id,
                "title": meta.get("title") or meta.get("filename") or "Untitled",
                "source_type": fields["source_type"],
                "collection": meta.get("collection", ""),
                "origin": fields["prov_origin"],
                "trust": fields["prov_trust"],
                "segments": 0,
            })
            bodies.append([])
        node = nodes[position]
        node["segments"] += 1
        # Pessimistic, the same way the library reads it: one untrusted
        # segment makes the whole Item untrusted.
        if fields["prov_trust"] == "untrusted":
            node["trust"] = "untrusted"
        if sum(len(part) for part in bodies[position]) < LABEL_TEXT_CHARS:
            bodies[position].append(meta.get("original_chunk") or "")
        model = model or fields["embedding_model"]
        owners[row] = position

    if not nodes:
        return {"nodes": [], "edges": [], "clusters": [], "passages": {"positions": [], "owners": [], "total": 0}, "layout": "empty", "model": ""}

    kept = owners >= 0
    vectors, owners = np.asarray(vectors)[kept], owners[kept]
    centroids = item_centroids(vectors, owners, len(nodes))
    edges = neighbour_edges(centroids)
    cluster_count = cluster_count_for(len(nodes))
    labels = cluster_items(centroids, cluster_count)
    positions, method = layout_items(centroids, edges, labels)
    cloud, cloud_owners = passage_cloud(vectors, owners, centroids, positions)
    names = cluster_terms(
        [(node["title"], " ".join(bodies[i])[:LABEL_TEXT_CHARS]) for i, node in enumerate(nodes)],
        labels,
        cluster_count,
    )

    degree = Counter()
    for low, high, _ in edges:
        degree[low] += 1
        degree[high] += 1
    for i, node in enumerate(nodes):
        node["cluster"] = int(labels[i])
        node["degree"] = degree[i]
        node["x"], node["y"], node["z"] = (round(float(v), 4) for v in positions[i])

    clusters = []
    for cluster in range(cluster_count):
        members = positions[labels == cluster]
        if not len(members):
            continue
        centre = members.mean(axis=0)
        clusters.append({
            "id": cluster,
            "label": names[cluster],
            "size": int(len(members)),
            "x": round(float(centre[0]), 4),
            "y": round(float(centre[1]), 4),
            "z": round(float(centre[2]), 4),
        })

    return {
        "nodes": nodes,
        "edges": [{"source": low, "target": high, "weight": round(weight, 4)} for low, high, weight in edges],
        "clusters": clusters,
        "passages": {
            "positions": np.round(cloud, 3).ravel().tolist(),
            "owners": cloud_owners.tolist(),
            "total": int(len(vectors)),
        },
        "layout": method,
        "model": model,
    }
