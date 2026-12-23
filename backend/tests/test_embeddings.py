"""The embedding registry: a prefix per side, one function per model, custom sources."""

import uuid

import chromadb
import numpy as np
from chromadb.config import Settings

from config import EMBEDDING_MODEL
from services.embeddings import (
    EMBEDDING_MODELS,
    FastembedEmbeddingFunction,
    _register_source,
    get_embedding_function,
)


class _Recorder:
    """Stands in for fastembed's TextEmbedding and keeps what it was asked to embed."""

    def __init__(self):
        self.seen = []

    def embed(self, texts):
        self.seen.extend(texts)
        return [np.array([len(text), 1.0, 0.0, 0.0], dtype=np.float32) for text in texts]


def _function(model_key: str) -> tuple[FastembedEmbeddingFunction, _Recorder]:
    function = FastembedEmbeddingFunction(model_key)
    recorder = _Recorder()
    function._model = recorder
    return function, recorder


def test_a_model_trained_with_prefixes_gets_one_per_side():
    """Without its prefixes a retrieval model loses much of its accuracy,
    and nothing fails: the search only returns worse passages."""
    function, recorder = _function("denseon")

    function(["alpha"])
    function.embed_query(["alpha"])

    assert recorder.seen == ["document: alpha", "query: alpha"]


def test_a_model_without_prefixes_embeds_the_text_as_given():
    function, recorder = _function("bge-small-en-v1.5")

    function(["alpha"])
    function.embed_query(["alpha"])

    assert recorder.seen == ["alpha", "alpha"]


def test_chroma_embeds_query_texts_through_the_query_side():
    """services.rag passes query_texts and relies on chromadb routing them
    to embed_query. A chromadb upgrade that stopped doing so would drop
    the query prefix silently."""
    function, recorder = _function("denseon")
    client = chromadb.EphemeralClient(settings=Settings(anonymized_telemetry=False))
    collection = client.create_collection(f"prefix-{uuid.uuid4().hex}", embedding_function=function)

    collection.add(ids=["1"], documents=["alpha"])
    collection.query(query_texts=["beta"], n_results=1)

    assert recorder.seen == ["document: alpha", "query: beta"]


def test_a_custom_source_registers_once():
    """fastembed raises on a second registration of the same name, and a
    process can build more than one function for a model."""
    from fastembed import TextEmbedding

    spec = EMBEDDING_MODELS["denseon"]

    _register_source(spec)
    _register_source(spec)

    listed = {model["model"]: model["dim"] for model in TextEmbedding.list_supported_models()}
    assert listed[spec["model_name"]] == spec["dimensions"]


def test_a_model_key_has_one_function():
    """Two functions for one model would hold two copies of its weights."""
    assert get_embedding_function() is get_embedding_function()
    assert get_embedding_function() is get_embedding_function(EMBEDDING_MODEL)
