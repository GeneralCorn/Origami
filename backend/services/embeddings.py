"""
Embedding model registry.

Backed by fastembed (ONNX, no Torch dependency). To switch models, set
EMBEDDING_MODEL in .env.local. Segments another model embedded are
re-embedded in the background by services.migrate, from the text the
store already holds.
"""

from functools import lru_cache

from chromadb import Documents, EmbeddingFunction, Embeddings

from config import EMBEDDING_MODEL, MODELS_DIR

EMBEDDING_BACKEND = "fastembed"

# query_prefix and document_prefix are the strings a model's publisher
# documents for retrieval. A model trained with them loses much of its
# accuracy without them (docs/RETRIEVAL_BENCHMARK.md), so they are kept
# here beside the model and never at a call site.
# source describes an ONNX export that fastembed does not list itself.
EMBEDDING_MODELS = {
    "bge-small-en-v1.5": {
        "model_name": "BAAI/bge-small-en-v1.5",
        "dimensions": 384,
        "description": "BAAI BGE small — better retrieval benchmarks than MiniLM",
    },
    "all-MiniLM-L6-v2": {
        "model_name": "sentence-transformers/all-MiniLM-L6-v2",
        "dimensions": 384,
        "description": "Fast baseline, decent quality",
    },
    "denseon": {
        "model_name": "lightonai/DenseOn",
        "dimensions": 768,
        "query_prefix": "query: ",
        "document_prefix": "document: ",
        "source": {
            "hf": "onnx-community/DenseOn-ONNX",
            "model_file": "onnx/model.onnx",
            "pooling": "CLS",
        },
        "description": "ModernBERT base, 149M parameters, stronger on papers and slower to index",
    },
}


def _register_source(spec: dict) -> None:
    """Teach fastembed about a registry model it does not list itself."""
    from fastembed import TextEmbedding
    from fastembed.common.model_description import ModelSource, PoolingType

    listed = {model["model"].lower() for model in TextEmbedding.list_supported_models()}
    if spec["model_name"].lower() in listed:
        return
    source = spec["source"]
    TextEmbedding.add_custom_model(
        model=spec["model_name"],
        pooling=PoolingType[source["pooling"]],
        normalization=True,
        sources=ModelSource(hf=source["hf"]),
        dim=spec["dimensions"],
        model_file=source["model_file"],
    )


class FastembedEmbeddingFunction(EmbeddingFunction[Documents]):
    """Chroma embedding function backed by fastembed.

    The ONNX model is loaded lazily on first use so importing the backend
    stays cheap and no model download happens at process startup.

    Chroma embeds what it stores through __call__ and a search's
    query_texts through embed_query, which is where a model's two
    prefixes are applied.
    """

    def __init__(self, model_key: str):
        self._spec = EMBEDDING_MODELS[model_key]
        self._model = None

    def _embed(self, prefix: str, texts: Documents) -> Embeddings:
        if self._model is None:
            from fastembed import TextEmbedding

            if "source" in self._spec:
                _register_source(self._spec)
            self._model = TextEmbedding(
                model_name=self._spec["model_name"],
                cache_dir=str(MODELS_DIR),
            )
        return list(self._model.embed([f"{prefix}{text}" for text in texts]))

    def __call__(self, input: Documents) -> Embeddings:
        return self._embed(self._spec.get("document_prefix", ""), input)

    def embed_query(self, input: Documents) -> Embeddings:
        return self._embed(self._spec.get("query_prefix", ""), input)


@lru_cache(maxsize=None)
def _embedding_function(model_key: str) -> FastembedEmbeddingFunction:
    return FastembedEmbeddingFunction(model_key)


def get_embedding_function(model_key: str | None = None) -> FastembedEmbeddingFunction:
    """The one embedding function for a model key, so its ONNX session loads once."""
    return _embedding_function(model_key or EMBEDDING_MODEL)


def current_embedding_model_id(model_key: str | None = None) -> str:
    """Identifier recorded on every segment this process embeds.

    The backend prefix is load-bearing: fastembed ships quantized ONNX, so
    its vectors are not interchangeable with the sentence-transformers
    build of the same checkpoint (ARCHITECTURE_V2 section 5).
    """
    key = model_key or EMBEDDING_MODEL
    return f"{EMBEDDING_BACKEND}:{EMBEDDING_MODELS[key]['model_name']}"


def current_dimensions() -> int:
    """Vector width of the configured model."""
    return EMBEDDING_MODELS[EMBEDDING_MODEL]["dimensions"]
