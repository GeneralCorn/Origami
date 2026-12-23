"""The knowledge graph endpoint: the whole library as nodes, edges and a layout.

The arithmetic lives in services.knowledge_graph. This module reads the
store, runs that arithmetic off the event loop, and remembers the answer.
"""

import asyncio
import logging
import threading
import time

from fastapi import APIRouter

from services.chroma import get_collection
from services.knowledge_graph import build_graph

router = APIRouter()
logger = logging.getLogger(__name__)

# A layout is a full scan plus an all-pairs pass, so it is kept while the
# store is the same size. The age limit covers edits that leave the count
# alone, such as a retitled document.
GRAPH_TTL_S = 120.0

_lock = threading.Lock()
_cache: tuple[float, int, dict] | None = None


def _current_graph() -> dict:
    global _cache
    collection = get_collection()
    count = collection.count()
    with _lock:
        if _cache and _cache[1] == count and time.monotonic() - _cache[0] < GRAPH_TTL_S:
            return _cache[2]
        if count == 0:
            graph = build_graph([], [])
        else:
            started = time.perf_counter()
            result = collection.get(include=["embeddings", "metadatas"])
            graph = build_graph(result["embeddings"], result["metadatas"] or [])
            logger.info(
                "Knowledge graph: %d nodes, %d edges from %d segments in %.2fs",
                len(graph["nodes"]), len(graph["edges"]), count, time.perf_counter() - started,
            )
        _cache = (time.monotonic(), count, graph)
        return graph


@router.get("/graph")
async def graph():
    """Every Item as a node with 3D coordinates, plus its nearest-neighbour edges."""
    return await asyncio.to_thread(_current_graph)
