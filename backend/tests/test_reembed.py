"""Step C: segments another embedding model produced are re-embedded from stored text."""

import uuid
from types import SimpleNamespace

import chromadb
import pytest
from chromadb.config import Settings

import services.chroma as chroma
import services.migrate as migrate
from config import CHROMA_COLLECTION
from services.embeddings import current_embedding_model_id

_CURRENT = current_embedding_model_id()
_OLD_VECTOR = [9.0, 9.0, 9.0, 9.0]


def _embed(texts):
    return [[float(len(text)), 1.0, 0.0, 0.0] for text in texts]


@pytest.fixture
def store(monkeypatch):
    """An in-memory active collection, with the model swapped for arithmetic."""
    client = chromadb.EphemeralClient(settings=Settings(anonymized_telemetry=False))
    active = client.create_collection(f"active-{uuid.uuid4().hex}", embedding_function=None)
    dropped = []
    monkeypatch.setattr(migrate, "get_embedding_function", lambda: _embed)
    monkeypatch.setattr(chroma, "get_collection", lambda: active)
    monkeypatch.setattr(chroma, "other_width_collections", lambda: [])
    monkeypatch.setattr(chroma, "drop_collection", dropped.append)
    return SimpleNamespace(active=active, client=client, dropped=dropped)


def test_a_segment_from_another_model_is_re_embedded_in_place(store):
    store.active.upsert(
        ids=["old", "unstamped", "current"],
        embeddings=[_OLD_VECTOR, _OLD_VECTOR, _OLD_VECTOR],
        documents=["alpha", "be", "gamma"],
        metadatas=[
            {"embedding_model": "sentence_transformer:BAAI/bge-small-en-v1.5", "file_id": "f1", "tags": ["x"]},
            {"file_id": "f2"},
            {"embedding_model": _CURRENT, "file_id": "f3"},
        ],
    )

    assert migrate.reembed_stale() == 2

    after = store.active.get(ids=["old", "unstamped", "current"], include=["embeddings", "metadatas", "documents"])
    by_id = {record_id: position for position, record_id in enumerate(after["ids"])}
    assert after["embeddings"][by_id["old"]].tolist() == [5.0, 1.0, 0.0, 0.0]
    assert after["embeddings"][by_id["unstamped"]].tolist() == [2.0, 1.0, 0.0, 0.0]
    assert after["embeddings"][by_id["current"]].tolist() == _OLD_VECTOR
    assert after["metadatas"][by_id["old"]] == {"embedding_model": _CURRENT, "file_id": "f1", "tags": ["x"]}
    assert after["documents"][by_id["old"]] == "alpha"


def test_a_second_run_finds_nothing_to_do(store):
    store.active.upsert(ids=["old"], embeddings=[_OLD_VECTOR], documents=["alpha"], metadatas=[{"embedding_model": "other"}])
    migrate.reembed_stale()

    assert migrate.reembed_stale() == 0


def test_segments_at_another_width_are_copied_over_and_their_collection_dropped(store, monkeypatch):
    """Chroma fixes a collection's width at its first write, so a model of
    another width starts a new collection. Without the copy, switching
    models would look like an empty library."""
    source = store.client.create_collection(f"source-{uuid.uuid4().hex}", embedding_function=None)
    source.upsert(
        ids=["kept", "moved"],
        embeddings=[[1.0, 0.0], [0.0, 1.0]],
        documents=["alpha", "be"],
        metadatas=[{"embedding_model": "other", "file_id": "f1"}, {"embedding_model": "other", "file_id": "f2"}],
    )
    store.active.upsert(ids=["kept"], embeddings=[_OLD_VECTOR], documents=["alpha"], metadatas=[{"embedding_model": _CURRENT, "file_id": "f1"}])
    monkeypatch.setattr(chroma, "other_width_collections", lambda: [source])

    assert migrate.reembed_stale() == 1

    after = store.active.get(ids=["moved"], include=["embeddings", "metadatas", "documents"])
    assert after["embeddings"][0].tolist() == [2.0, 1.0, 0.0, 0.0]
    assert after["metadatas"][0] == {"embedding_model": _CURRENT, "file_id": "f2"}
    assert after["documents"][0] == "be"
    assert store.active.get(ids=["kept"], include=["embeddings"])["embeddings"][0].tolist() == _OLD_VECTOR
    assert store.dropped == [source.name]


def test_the_collection_is_named_for_a_width_other_than_the_original(monkeypatch):
    monkeypatch.setattr(chroma, "current_dimensions", lambda: 384)
    assert chroma._collection_name() == CHROMA_COLLECTION

    monkeypatch.setattr(chroma, "current_dimensions", lambda: 768)
    assert chroma._collection_name() == f"{CHROMA_COLLECTION}-768"


def test_only_this_stores_other_widths_count_as_sources(monkeypatch):
    names = [f"{CHROMA_COLLECTION}-768", f"{CHROMA_COLLECTION}-notes", "unrelated"]
    for name in names:
        chroma._client.get_or_create_collection(name, embedding_function=None)
    try:
        found = {collection.name for collection in chroma.other_width_collections()}
    finally:
        for name in names:
            chroma._client.delete_collection(name)

    assert f"{CHROMA_COLLECTION}-768" in found
    assert not found & {f"{CHROMA_COLLECTION}-notes", "unrelated"}
