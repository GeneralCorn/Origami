"""A keyword lane for search: BM25 over every segment's text, held in memory.

Dense search finds passages that mean what the question means and loses
the ones that only share a rare word with it: a model name, a dataset, a
number. Keyword ranking has the opposite strengths, so the two lanes are
fused in services/rag.py.

SQLite's FTS5 does the tokenising and the ranking. The table lives in
memory and is rebuilt from the store when the segment count changes or
the copy is older than KEYWORD_INDEX_TTL_S, the same lifetime the line
frequency cache has. Nothing is written beside the store, so there is no
second index on disk to fall out of step with it.
"""

import re
import sqlite3
import threading
import time
import unicodedata

KEYWORD_INDEX_TTL_S = 120.0

_TERM_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._\-]*[A-Za-z0-9]|[A-Za-z0-9]")
_LINE_END_HYPHEN_RE = re.compile(r"(?<=[a-z])-\s*\n\s*(?=[a-z])")
_SCOPES = ("file_id", "source_type", "modality")

_lock = threading.Lock()
_cache: tuple[float, str, int, sqlite3.Connection, list[str]] | None = None


def index_text(text: str) -> str:
    """The copy the index reads: ligatures folded and line-end hyphens rejoined.

    PDF extraction leaves "retrie-\\nval" and the single glyph "ﬁ" in the
    text. Both hide a word from an exact match on it.
    """
    return _LINE_END_HYPHEN_RE.sub("", unicodedata.normalize("NFKC", text))


def _build(collection) -> tuple[sqlite3.Connection, list[str]]:
    stored = collection.get(include=["documents", "metadatas"])
    connection = sqlite3.connect(":memory:", check_same_thread=False)
    connection.execute(
        "CREATE VIRTUAL TABLE segments USING fts5("
        "body, file_id UNINDEXED, source_type UNINDEXED, modality UNINDEXED, tokenize = 'unicode61')"
    )
    connection.executemany(
        "INSERT INTO segments(rowid, body, file_id, source_type, modality) VALUES (?, ?, ?, ?, ?)",
        [
            (position + 1, index_text(document or ""), *(str(metadata.get(scope, "")) for scope in _SCOPES))
            for position, (document, metadata) in enumerate(zip(stored["documents"], stored["metadatas"]))
        ],
    )
    return connection, stored["ids"]


def keyword_search(
    collection,
    query: str,
    limit: int,
    file_ids: list[str] | None = None,
    source_types: list[str] | None = None,
    modalities: list[str] | None = None,
) -> list[str]:
    """Record ids of the segments that best match the query's words, best first.

    Terms are joined with OR, so a passage does not need every word of
    the question, and BM25 puts the ones holding its rare words on top.
    """
    global _cache
    terms = _TERM_RE.findall(unicodedata.normalize("NFKC", query))
    if not terms:
        return []
    clauses = ["segments MATCH ?"]
    values: list[str | int] = [" OR ".join(f'"{term}"' for term in terms)]
    for scope, allowed in zip(_SCOPES, (file_ids, source_types, modalities)):
        if allowed:
            clauses.append(f"{scope} IN ({', '.join('?' * len(allowed))})")
            values.extend(allowed)
    values.append(limit)
    with _lock:
        now = time.monotonic()
        count = collection.count()
        if not _cache or _cache[1] != collection.name or _cache[2] != count or now - _cache[0] > KEYWORD_INDEX_TTL_S:
            _cache = (now, collection.name, count, *_build(collection))
        connection, record_ids = _cache[3], _cache[4]
        rows = connection.execute(
            f"SELECT rowid FROM segments WHERE {' AND '.join(clauses)} ORDER BY bm25(segments) LIMIT ?", values
        ).fetchall()
    return [record_ids[rowid - 1] for (rowid,) in rows]
