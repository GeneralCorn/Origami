"""A local cross-encoder: it reads the query and one passage together and scores the pair.

An embedding model compresses a passage before it has seen the question,
so two passages about the same topic land close together whether or not
either answers it. A cross-encoder sees both at once, which costs one
model pass per passage and is only affordable over a short candidate list.

The model is an Ettin reranker run through onnxruntime on the CPU. Its
published ONNX file stops at the hidden states, and the score comes from
three small layers the export leaves out: Dense, LayerNorm and Dense over
the first token. Those are read from the model's safetensors files and
applied in numpy. docs/RETRIEVAL_BENCHMARK.md has the comparison that
chose this model over the smaller ones fastembed ships.
"""

import json
import math
import struct
import time
from functools import lru_cache
from pathlib import Path

import numpy as np

from config import MODELS_DIR, RERANK_MODEL

MAX_TOKENS = 512
BATCH_SIZE = 8
HEAD_MODULES = ("2_Dense", "3_LayerNorm", "4_Dense")
LAYER_NORM_EPSILON = 1e-5
# Where the logistic curve that turns a logit into a score is centred, and
# how wide it is. This model's logits run from about 3 to 12 on passages a
# first stage has already picked, so the plain curve would map every one
# of them above 0.99. These were read off the benchmark's logits: the best
# passage for an answerable question scores near 0.8, and the best passage
# for a question the library cannot answer near 0.4.
LOGIT_CENTRE = 8.0
LOGIT_SCALE = 2.0
RETRY_AFTER_S = 300.0

_retry_at = 0.0


class RerankerUnavailable(RuntimeError):
    """The cross-encoder could not be downloaded or loaded."""

_erf = np.vectorize(math.erf)


def _read_safetensors(path: Path) -> dict[str, np.ndarray]:
    """Tensors from a safetensors file: an 8-byte length, a JSON header, then raw data."""
    raw = path.read_bytes()
    (size,) = struct.unpack("<Q", raw[:8])
    header = json.loads(raw[8:8 + size])
    kinds = {"F32": np.float32, "F16": np.float16, "F64": np.float64}
    return {
        name: np.frombuffer(raw[8 + size + entry["data_offsets"][0]:8 + size + entry["data_offsets"][1]], dtype=kinds[entry["dtype"]])
        .reshape(entry["shape"])
        .astype(np.float32)
        for name, entry in header.items()
        if name != "__metadata__"
    }


def _head(folder: Path):
    """The scoring layers, as one function from first-token vectors to logits."""
    layers = [
        (json.loads((folder / module / "config.json").read_text()), _read_safetensors(folder / module / "model.safetensors"))
        for module in HEAD_MODULES
    ]

    def apply(hidden: np.ndarray) -> np.ndarray:
        value = hidden
        for config, tensors in layers:
            if "norm.weight" in tensors:
                centred = value - value.mean(axis=-1, keepdims=True)
                value = centred / np.sqrt((centred ** 2).mean(axis=-1, keepdims=True) + LAYER_NORM_EPSILON)
                value = value * tensors["norm.weight"] + tensors["norm.bias"]
                continue
            value = value @ tensors["linear.weight"].T
            if config.get("bias"):
                value = value + tensors["linear.bias"]
            if config["activation_function"].endswith("GELU"):
                value = 0.5 * value * (1.0 + _erf(value / math.sqrt(2.0)))
        return value[:, 0]

    return apply


@lru_cache(maxsize=1)
def _cross_encoder():
    import onnxruntime
    from huggingface_hub import snapshot_download
    from tokenizers import Tokenizer

    folder = Path(snapshot_download(
        RERANK_MODEL,
        cache_dir=str(MODELS_DIR),
        allow_patterns=["onnx/model.onnx", "tokenizer.json", *(f"{module}/*" for module in HEAD_MODULES)],
    ))
    tokenizer = Tokenizer.from_file(str(folder / "tokenizer.json"))
    tokenizer.enable_truncation(max_length=MAX_TOKENS, strategy="only_second")
    tokenizer.enable_padding(pad_id=tokenizer.token_to_id("[PAD]"), pad_token="[PAD]")
    session = onnxruntime.InferenceSession(str(folder / "onnx" / "model.onnx"), providers=["CPUExecutionProvider"])
    return tokenizer, session, _head(folder)


def _loaded():
    """The cross-encoder, or RerankerUnavailable when it cannot be had.

    The model is a download, so a first launch with no network, or a
    network that blocks the hub, fails here. A failed load is not tried
    again for five minutes: a blocked connection takes seconds to time
    out, and every search would otherwise wait on it.
    """
    global _retry_at
    if time.monotonic() < _retry_at:
        raise RerankerUnavailable("the last load failed and is not retried yet")
    try:
        return _cross_encoder()
    except Exception as exc:
        _retry_at = time.monotonic() + RETRY_AFTER_S
        raise RerankerUnavailable(str(exc)) from exc


def _logits(query: str, passages: list[str]) -> np.ndarray:
    """One logit per passage. Pairs are batched by length so padding stays small."""
    tokenizer, session, head = _loaded()
    wanted = {model_input.name for model_input in session.get_inputs()}
    lengths = [sum(encoding.attention_mask) for encoding in tokenizer.encode_batch([(query, passage) for passage in passages])]
    order = np.argsort(lengths)[::-1]
    logits = np.zeros(len(passages), dtype=np.float32)
    for start in range(0, len(passages), BATCH_SIZE):
        picked = order[start:start + BATCH_SIZE]
        batch = tokenizer.encode_batch([(query, passages[position]) for position in picked])
        feed = {
            "input_ids": np.array([encoding.ids for encoding in batch], dtype=np.int64),
            "attention_mask": np.array([encoding.attention_mask for encoding in batch], dtype=np.int64),
            "token_type_ids": np.array([encoding.type_ids for encoding in batch], dtype=np.int64),
        }
        hidden = session.run(None, {name: values for name, values in feed.items() if name in wanted})[0]
        logits[picked] = head(hidden[:, 0])
    return logits


def relevance(query: str, passages: list[str]) -> list[float]:
    """How well each passage answers the query, from 0 to 1, in passage order.

    A logistic curve maps the model's unbounded logit to the range
    cosine scores already use, so the adjustments in services/rag.py
    weigh the same against either. It is written with tanh, which
    saturates where the exponential form overflows.
    """
    if not passages:
        return []
    centred = (_logits(query, passages).astype(np.float64) - LOGIT_CENTRE) / LOGIT_SCALE
    return (0.5 * (1.0 + np.tanh(centred / 2.0))).tolist()
