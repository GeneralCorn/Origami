"""The keyword lane, the cross-encoder's score, and the search path that joins them."""

import json
import math
import struct

import numpy as np
import pytest

import services.rag as rag
import services.reranker as reranker
import services.keyword_index as keyword_index
from services.keyword_index import keyword_search


class _Store:
    """Enough of Collection for the keyword lane and a reranked search."""

    name = "documents"

    def __init__(self, records, dense_order=()):
        self.records = list(records)        # (id, document, metadata)
        self.dense_order = list(dense_order)
        self.gets = []

    def count(self):
        return len(self.records)

    def get(self, ids=None, where=None, where_document=None, include=None, limit=None):
        self.gets.append({"ids": ids, "where": where, "where_document": where_document})
        if where == {"modality": "ocr"}:
            matched = []
        else:
            needle = (where_document or {}).get("$contains", "")
            matched = [record for record in self.records if (ids is None or record[0] in ids) and needle in record[1]]
        return {
            "ids": [record[0] for record in matched],
            "documents": [record[1] for record in matched],
            "metadatas": [record[2] for record in matched],
        }

    def query(self, query_texts, n_results, where=None):
        by_id = {record[0]: record for record in self.records}
        top = [by_id[record_id] for record_id in self.dense_order][:n_results]
        return {
            "ids": [[record[0] for record in top]],
            "documents": [[record[1] for record in top]],
            "metadatas": [[record[2] for record in top]],
            "distances": [[0.2 + 0.1 * position for position in range(len(top))]],
        }


def _record(record_id, text, file_id="paper-a", modality="text", source_type="pdf"):
    return (record_id, text, {"file_id": file_id, "modality": modality, "source_type": source_type, "original_chunk": text})


def _write_module(folder, config, tensors):
    """One sentence-transformers module on disk: config.json and a safetensors file."""
    folder.mkdir()
    (folder / "config.json").write_text(json.dumps(config))
    header, body = {}, b""
    for name, tensor in tensors.items():
        data = tensor.astype(np.float32).tobytes()
        header[name] = {"dtype": "F32", "shape": list(tensor.shape), "data_offsets": [len(body), len(body) + len(data)]}
        body += data
    encoded = json.dumps(header).encode()
    (folder / "model.safetensors").write_bytes(struct.pack("<Q", len(encoded)) + encoded + body)


_PASSAGES = [
    _record("a", "The model is trained on a large corpus of text and then evaluated."),
    _record("b", "We evaluate the model on a corpus of text drawn from the web."),
    _record("c", "SkillRouter-Embedding-0.6B reaches 16.63 on the benchmark.", file_id="paper-b"),
    _record("d", "Dense retrie-\nval misses rare words, and ﬁne-tuning does not always help.", modality="ocr", source_type="screenshot"),
]


@pytest.fixture(autouse=True)
def _fresh_index(monkeypatch):
    monkeypatch.setattr(keyword_index, "_cache", None)
    rag.invalidate_line_frequency()
    yield
    rag.invalidate_line_frequency()


def test_a_rare_word_outranks_passages_sharing_only_common_ones():
    """The case dense search loses: the question's one distinctive token
    appears in a single passage, and every other word is everywhere."""
    found = keyword_search(_Store(_PASSAGES), "what does the model SkillRouter-Embedding-0.6B reach on text", 3)

    assert found[0] == "c"


def test_words_split_by_pdf_extraction_are_still_found():
    """A hyphen at a line end and a ligature glyph each hide a word from
    an exact match unless the indexed copy is repaired."""
    store = _Store(_PASSAGES)

    assert keyword_search(store, "retrieval", 2) == ["d"]
    assert keyword_search(store, "fine-tuning", 2) == ["d"]


def test_scopes_limit_the_keyword_lane():
    store = _Store(_PASSAGES)

    assert keyword_search(store, "model corpus text", 5, file_ids=["paper-b"]) == []
    assert keyword_search(store, "retrieval words", 5, modalities=["ocr"]) == ["d"]
    assert keyword_search(store, "retrieval words", 5, source_types=["pdf"]) == []


def test_a_segment_indexed_after_the_first_search_is_found():
    """The index is a copy. A copy that outlived an ingest would hide
    new documents from the keyword lane with no error anywhere."""
    store = _Store(_PASSAGES)
    assert keyword_search(store, "zirconium", 3) == []

    store.records.append(_record("e", "Zirconium appears in exactly one passage."))

    assert keyword_search(store, "zirconium", 3) == ["e"]


def test_a_query_with_no_words_finds_nothing():
    assert keyword_search(_Store(_PASSAGES), "?? !!", 3) == []


def test_a_logit_becomes_a_score_between_zero_and_one(monkeypatch):
    """A cross-encoder's logit is unbounded, and the exponential form of
    the logistic curve overflows on a large one."""
    logits = np.array([-1000.0, reranker.LOGIT_CENTRE, 1000.0], dtype=np.float32)
    monkeypatch.setattr(reranker, "_logits", lambda query, passages: logits)

    assert reranker.relevance("q", ["x", "y", "z"]) == [0.0, 0.5, 1.0]


def test_scores_of_plausible_passages_stay_apart(monkeypatch):
    """The model's logits sit well above zero for anything a first stage
    picked. An uncentred curve maps them all to 0.99, and a 15 percent
    length penalty then outweighs every difference the model found."""
    monkeypatch.setattr(reranker, "_logits", lambda query, passages: np.array([11.0, 9.0, 6.0], dtype=np.float32))

    best, good, weak = reranker.relevance("q", ["x", "y", "z"])

    assert best > good > weak
    assert best - weak > 0.4
    assert good * 0.85 > weak


def test_the_scoring_head_matches_its_layers_written_out(tmp_path):
    """The ONNX export stops at the hidden states. If the layers after
    it are applied wrongly every score is still a number, so nothing
    fails and search quietly ranks by noise."""
    rng = np.random.default_rng(7)
    first = rng.normal(size=(4, 4)).astype(np.float32)
    gain, shift = rng.normal(size=4).astype(np.float32), rng.normal(size=4).astype(np.float32)
    last, offset = rng.normal(size=(1, 4)).astype(np.float32), np.array([0.25], dtype=np.float32)
    _write_module(tmp_path / "2_Dense", {"bias": False, "activation_function": "torch.nn.modules.activation.GELU"}, {"linear.weight": first})
    _write_module(tmp_path / "3_LayerNorm", {}, {"norm.weight": gain, "norm.bias": shift})
    _write_module(tmp_path / "4_Dense", {"bias": True, "activation_function": "torch.nn.modules.linear.Identity"}, {"linear.weight": last, "linear.bias": offset})
    hidden = rng.normal(size=(3, 4)).astype(np.float32)

    expected = []
    for vector in hidden:
        dense = [sum(float(first[row][col]) * float(vector[col]) for col in range(4)) for row in range(4)]
        activated = [0.5 * value * (1.0 + math.erf(value / math.sqrt(2.0))) for value in dense]
        mean = sum(activated) / 4
        spread = math.sqrt(sum((value - mean) ** 2 for value in activated) / 4 + 1e-5)
        normed = [(activated[i] - mean) / spread * float(gain[i]) + float(shift[i]) for i in range(4)]
        expected.append(sum(float(last[0][i]) * normed[i] for i in range(4)) + 0.25)

    assert reranker._head(tmp_path)(hidden) == pytest.approx(expected, abs=1e-4)


@pytest.mark.asyncio
async def test_a_passage_only_the_keyword_lane_finds_can_win(monkeypatch):
    store = _Store(_PASSAGES, dense_order=["a", "b"])
    asked = []

    def _relevance(query, passages):
        asked.append(list(passages))
        return [0.9 if "SkillRouter" in passage else 0.1 for passage in passages]

    monkeypatch.setattr(rag, "SEARCH_RERANK", True)
    monkeypatch.setattr(rag, "get_collection", lambda: store)
    monkeypatch.setattr(rag, "relevance", _relevance)

    hits = await rag.vector_search("what does SkillRouter-Embedding-0.6B reach", n_results=2)

    assert [hit["id"] for hit in hits][0] == "c"
    assert hits[0]["score"] == 0.9
    assert hits[0]["file_id"] == "paper-b"
    assert {record[1] for record in _PASSAGES[:3]} <= set(asked[0])
    assert all(get["where_document"] is None for get in store.gets)


@pytest.mark.asyncio
async def test_search_runs_without_a_reranker_that_cannot_load(monkeypatch):
    store = _Store(_PASSAGES, dense_order=["a", "b"])

    def _unavailable(query, passages):
        raise reranker.RerankerUnavailable("model not downloaded")

    monkeypatch.setattr(rag, "SEARCH_RERANK", True)
    monkeypatch.setattr(rag, "get_collection", lambda: store)
    monkeypatch.setattr(rag, "relevance", _unavailable)

    hits = await rag.vector_search("what does SkillRouter-Embedding-0.6B reach", n_results=3)

    assert [hit["id"] for hit in hits][:2] == ["a", "c"]
    assert hits[1]["matched_token"] == "SkillRouter-Embedding-0.6B"
    assert hits[1]["score"] > hits[2]["score"]


def test_a_failed_load_is_not_retried_at_once(monkeypatch):
    loads = []

    def _fail():
        loads.append(1)
        raise OSError("no network")

    monkeypatch.setattr(reranker, "_cross_encoder", _fail)
    monkeypatch.setattr(reranker, "_retry_at", 0.0)

    for _ in range(2):
        with pytest.raises(reranker.RerankerUnavailable):
            reranker.relevance("q", ["x"])

    assert len(loads) == 1


@pytest.mark.asyncio
async def test_reranking_off_runs_neither_stage(monkeypatch):
    store = _Store(_PASSAGES, dense_order=["a", "b"])

    def _unexpected(*args, **kwargs):
        raise AssertionError("ran with reranking off")

    monkeypatch.setattr(rag, "SEARCH_RERANK", False)
    monkeypatch.setattr(rag, "get_collection", lambda: store)
    monkeypatch.setattr(rag, "keyword_search", _unexpected)
    monkeypatch.setattr(rag, "relevance", _unexpected)

    hits = await rag.vector_search("what does the model reach", n_results=2)

    assert [hit["id"] for hit in hits] == ["a", "b"]
