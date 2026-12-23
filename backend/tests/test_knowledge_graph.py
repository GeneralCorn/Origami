"""The knowledge graph groups segments into nodes and lays them out reproducibly."""

import numpy as np

from routes import graph as graph_route
from services import knowledge_graph
from services.knowledge_graph import (
    build_graph,
    cluster_items,
    cluster_terms,
    item_centroids,
    layout_items,
    neighbour_edges,
)

DIMENSIONS = 16
GROUPS = ("retrieval", "vision", "security")
ITEMS_PER_GROUP = 4
SEGMENTS_PER_ITEM = 3


def _store() -> tuple[np.ndarray, list[dict]]:
    """Twelve Items in three well-separated groups, three segments each."""
    rng = np.random.default_rng(7)
    vectors, metadatas = [], []
    for axis, group in enumerate(GROUPS):
        for number in range(ITEMS_PER_GROUP):
            file_id = f"{group}-{number}"
            for ordinal in range(SEGMENTS_PER_ITEM):
                vector = rng.normal(0.0, 0.05, DIMENSIONS)
                vector[axis] += 1.0
                vectors.append(vector / np.linalg.norm(vector))
                metadatas.append({
                    "file_id": file_id,
                    "title": f"A study of {group} number {number}",
                    "filename": f"{file_id}.pdf",
                    "original_chunk": f"This passage is about {group} methods and their evaluation.",
                    "source_type": "pdf",
                    "modality": "text",
                    "prov_origin": "self",
                    "prov_trust": "trusted",
                    "prov_channel": "upload",
                    "embedding_model": "fastembed:test-model",
                    "schema_version": 3,
                    "chunk_index": ordinal,
                })
    return np.array(vectors), metadatas


def _group(node_id: str) -> str:
    return node_id.rsplit("-", 1)[0]


def test_segments_collapse_into_nodes():
    vectors, metadatas = _store()
    graph = build_graph(vectors, metadatas)
    assert len(graph["nodes"]) == len(GROUPS) * ITEMS_PER_GROUP
    assert {node["segments"] for node in graph["nodes"]} == {SEGMENTS_PER_ITEM}
    assert graph["passages"]["total"] == len(vectors)
    assert graph["model"] == "fastembed:test-model"


def test_one_untrusted_segment_makes_the_node_untrusted():
    vectors, metadatas = _store()
    metadatas[1]["prov_trust"] = "untrusted"
    graph = build_graph(vectors, metadatas)
    by_id = {node["id"]: node for node in graph["nodes"]}
    assert by_id[metadatas[1]["file_id"]]["trust"] == "untrusted"
    assert by_id["vision-0"]["trust"] == "trusted"


def test_edges_join_nearest_neighbours_only():
    """With four Items per group and three neighbours each, no edge should cross groups."""
    vectors, metadatas = _store()
    graph = build_graph(vectors, metadatas)
    ids = [node["id"] for node in graph["nodes"]]
    assert graph["edges"]
    for edge in graph["edges"]:
        assert edge["source"] < edge["target"]
        assert _group(ids[edge["source"]]) == _group(ids[edge["target"]])
    assert all(node["degree"] == ITEMS_PER_GROUP - 1 for node in graph["nodes"])


def test_clusters_recover_the_groups_and_number_the_largest_first():
    vectors, metadatas = _store()
    keep = [row for row, meta in enumerate(metadatas) if meta["file_id"] != "security-3"]
    vectors, metadatas = vectors[keep], [metadatas[row] for row in keep]
    ids = list(dict.fromkeys(meta["file_id"] for meta in metadatas))
    owners = np.array([ids.index(meta["file_id"]) for meta in metadatas])
    labels = cluster_items(item_centroids(vectors, owners, len(ids)), len(GROUPS))
    by_group: dict[str, set[int]] = {}
    for file_id, label in zip(ids, labels.tolist()):
        by_group.setdefault(_group(file_id), set()).add(label)
    assert all(len(found) == 1 for found in by_group.values())
    assert len({next(iter(found)) for found in by_group.values()}) == len(GROUPS)
    assert by_group["security"] == {len(GROUPS) - 1}


def test_layout_is_reproducible_and_framed_by_the_unit_sphere():
    """Most nodes sit inside the unit sphere, so one outlier cannot shrink the rest."""
    vectors, metadatas = _store()
    first = build_graph(vectors, metadatas)
    second = build_graph(vectors, metadatas)
    assert first["nodes"] == second["nodes"]
    assert first["layout"] == "force"
    radii = sorted(np.linalg.norm([node["x"], node["y"], node["z"]]) for node in first["nodes"])
    assert radii[int(len(radii) * 0.75)] <= 1.0001
    assert radii[-1] < 2.0


def test_layout_keeps_groups_apart():
    vectors, metadatas = _store()
    graph = build_graph(vectors, metadatas)
    points = {node["id"]: np.array([node["x"], node["y"], node["z"]]) for node in graph["nodes"]}
    inside, across = [], []
    for a in points:
        for b in points:
            if a < b:
                (inside if _group(a) == _group(b) else across).append(np.linalg.norm(points[a] - points[b]))
    assert max(inside) < min(across)


def test_layout_spreads_most_along_x_and_least_along_z():
    vectors, metadatas = _store()
    graph = build_graph(vectors, metadatas)
    spread = np.var([[node["x"], node["y"], node["z"]] for node in graph["nodes"]], axis=0)
    assert spread[0] >= spread[1] >= spread[2]


def test_identical_items_do_not_collapse_or_produce_nan():
    vectors = np.tile(np.eye(DIMENSIONS)[0], (4, 1))
    metadatas = [{"file_id": f"copy-{row}", "title": "Same text"} for row in range(4)]
    graph = build_graph(vectors, metadatas)
    coordinates = np.array([[node["x"], node["y"], node["z"]] for node in graph["nodes"]])
    assert np.isfinite(coordinates).all()
    assert len({tuple(row) for row in coordinates.tolist()}) == 4


def test_single_item_sits_at_the_origin_without_edges():
    graph = build_graph(np.eye(DIMENSIONS)[:2], [{"file_id": "only", "title": "One"}] * 2)
    assert graph["edges"] == []
    assert [(node["x"], node["y"], node["z"]) for node in graph["nodes"]] == [(0.0, 0.0, 0.0)]
    assert graph["layout"] == "single"


def test_empty_store_has_the_populated_shape():
    graph = build_graph([], [])
    assert graph["nodes"] == [] and graph["edges"] == [] and graph["clusters"] == []
    assert graph["passages"] == {"positions": [], "owners": [], "total": 0}


def test_records_without_an_item_are_left_out():
    vectors, metadatas = _store()
    metadatas[0] = {"title": "orphan"}
    graph = build_graph(vectors, metadatas)
    assert graph["passages"]["total"] == len(vectors) - 1
    assert len(graph["passages"]["owners"]) == len(vectors) - 1


def test_passage_cloud_is_capped_and_says_so(monkeypatch):
    monkeypatch.setattr(knowledge_graph, "MAX_PASSAGES", 5)
    vectors, metadatas = _store()
    graph = build_graph(vectors, metadatas)
    assert len(graph["passages"]["owners"]) == 5
    assert len(graph["passages"]["positions"]) == 15
    assert graph["passages"]["total"] == len(vectors)


def test_passages_sit_closer_to_their_own_node_than_to_any_other():
    vectors, metadatas = _store()
    graph = build_graph(vectors, metadatas)
    nodes = np.array([[node["x"], node["y"], node["z"]] for node in graph["nodes"]])
    cloud = np.array(graph["passages"]["positions"]).reshape(-1, 3)
    nearest = np.argmin(np.linalg.norm(cloud[:, None, :] - nodes[None, :, :], axis=2), axis=1)
    assert nearest.tolist() == graph["passages"]["owners"]


def test_cluster_names_are_words_the_members_share_and_others_lack():
    texts = [
        ("Dense retrieval at scale", "bm25 and rerankers compared"),
        ("Hybrid retrieval", "bm25 fused with dense vectors"),
        ("Prompt injection defences", "taint tracking for agents"),
        ("Injection benchmarks", "taint and provenance for agents"),
    ]
    names = cluster_terms(texts, np.array([0, 0, 1, 1]), 2)
    assert "retrieval" in names[0] and "bm25" in names[0]
    assert "injection" in names[1] and "taint" in names[1]
    assert "and" not in names[0].split(", ")


def test_cluster_names_keep_one_spelling_of_a_word():
    texts = [
        ("Agents and caches", "an agent reads a cache through retrieval-augmented retrieval"),
        ("Agent caches", "agents share caches during retrieval-augmented retrieval"),
        ("Unrelated", "weather on tuesday"),
    ]
    terms = cluster_terms(texts, np.array([0, 0, 1]), 2)[0].split(", ")
    assert sorted(terms) == ["agent", "cache", "retrieval"]


def test_neighbour_edges_match_a_brute_force_search_across_blocks(monkeypatch):
    monkeypatch.setattr(knowledge_graph, "SIMILARITY_BLOCK", 5)
    rng = np.random.default_rng(3)
    centroids = rng.normal(size=(23, DIMENSIONS))
    centroids /= np.linalg.norm(centroids, axis=1, keepdims=True)
    similarity = centroids @ centroids.T
    np.fill_diagonal(similarity, -np.inf)
    expected = set()
    for source, row in enumerate(similarity):
        for target in np.argsort(-row)[:2].tolist():
            expected.add((min(source, target), max(source, target)))
    assert {(low, high) for low, high, _ in neighbour_edges(centroids, 2)} == expected


def test_large_stores_fall_back_to_the_projection(monkeypatch):
    monkeypatch.setattr(knowledge_graph, "FORCE_LAYOUT_MAX_NODES", 5)
    vectors, metadatas = _store()
    ids = list(dict.fromkeys(meta["file_id"] for meta in metadatas))
    owners = np.array([ids.index(meta["file_id"]) for meta in metadatas])
    centroids = item_centroids(vectors, owners, len(ids))
    labels = cluster_items(centroids, len(GROUPS))
    positions, method = layout_items(centroids, neighbour_edges(centroids), labels)
    assert method == "projection"
    assert np.isfinite(positions).all()


class _FakeCollection:
    def __init__(self, vectors, metadatas):
        self.vectors, self.metadatas, self.reads = vectors, metadatas, 0

    def count(self) -> int:
        return len(self.metadatas)

    def get(self, include=None):
        self.reads += 1
        return {"embeddings": self.vectors, "metadatas": self.metadatas}


async def test_route_reuses_the_layout_until_the_store_changes(monkeypatch):
    vectors, metadatas = _store()
    collection = _FakeCollection(vectors, metadatas)
    monkeypatch.setattr(graph_route, "get_collection", lambda: collection)
    monkeypatch.setattr(graph_route, "_cache", None)
    first = await graph_route.graph()
    second = await graph_route.graph()
    assert first is second and collection.reads == 1
    collection.vectors, collection.metadatas = vectors[:-3], metadatas[:-3]
    third = await graph_route.graph()
    assert collection.reads == 2
    assert len(third["nodes"]) == len(first["nodes"]) - 1


async def test_route_on_an_empty_store(monkeypatch):
    monkeypatch.setattr(graph_route, "get_collection", lambda: _FakeCollection([], []))
    monkeypatch.setattr(graph_route, "_cache", None)
    result = await graph_route.graph()
    assert result["nodes"] == [] and result["layout"] == "empty"
