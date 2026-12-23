# Retrieval Benchmark

**Date:** 2026-12-23
**Status:** Measured. The embedding registry in `services/embeddings.py` and the optional reranked search in `services/rag.py` follow from it.
**Question:** does a newer embedding model, a keyword lane or a reranker find the right passage more often than the search Origami ships?

---

## 1. The direct answer

A keyword lane fused with the dense one, followed by a small local cross-encoder, is the change worth making. Shipped search puts a passage that answers the question in its top five for 42 percent of the answerable questions. The same code with `ORIGAMI_SEARCH_RERANK=1` reaches 55 percent, with 20 questions gained and 2 lost. The reranker is a 68 MB download that runs on the CPU, and nothing leaves the machine.

A newer embedding model alone helps less and costs more. `denseon` reaches 53 percent as a pure dense search, for a 572 MB download, vectors twice as wide and indexing about seven times slower. Under the reranker the choice of embedding model stops mattering: every first stage tested lands between 55 and 57 percent. The default therefore stays `bge-small-en-v1.5`, and `denseon` is available through `EMBEDDING_MODEL`.

Reranking is off by default because it adds a model download and roughly 0.4 seconds to every search. Turning it on is the recommended next step once that cost is acceptable.

## 2. What was measured

The corpus is 46 arXiv papers from 2026 on retrieval, agents and document understanding, 1,247 pages in all. They were extracted and split the way `services/ingest.py` does it, which gives 5,238 chunks with a median of 1,154 characters.

The question set has 180 questions, each with its answering passages recorded as verbatim quotes and resolved to chunks:

| Kind | Count | What it tests |
|---|---|---|
| single | 60 | A fact one passage answers, half of them paraphrased away from the passage's wording |
| identifier | 30 | Exact tokens: a model name with its version, a dataset, a metric string, a number |
| near-duplicate | 24 | Passages that look alike and differ in one value, such as two papers' scores on one benchmark |
| multi-part | 30 | A question that needs two or three passages. It counts only when every part is in the top five |
| unanswerable | 36 | Nothing in the corpus answers it. Used only to ask whether the top score separates these from the rest |

Three properties of the set limit what it can show. A language model wrote the questions under authoring rules, so they are cleaner than a person's real queries. The corpus is English scientific prose, which says nothing about screenshots or other languages. With 144 answerable questions, the 95 percent interval on any single number is about eight points wide on either side, so only the paired comparison against the baseline separates close arms.

`hit@5` is the share of answerable questions with every part's passage in the top five, the number of passages the agent asks for. The last column counts questions an arm gets right and the baseline gets wrong, then the reverse, with an exact two-sided sign test. Everything ran on an Apple M2 Max with 64 GB, on the CPU, while other jobs shared the machine, so the timings are upper bounds.

## 3. Results

| Arm | hit@5 | single | identifier | near-dup | multi-part | Gained / lost vs shipped (p) |
|---|---|---|---|---|---|---|
| Shipped search (`bge-small`, exact-token lane) | 0.424 | 0.28 | 0.87 | 0.71 | 0.03 | baseline |
| Dense only, `bge-small` | 0.410 | 0.33 | 0.70 | 0.71 | 0.03 | 4 / 6 (0.754) |
| Keyword only (BM25) | 0.444 | 0.15 | 1.00 | 0.83 | 0.17 | 14 / 11 (0.690) |
| Keyword + dense `bge-small`, fused | 0.465 | 0.30 | 0.87 | 0.83 | 0.10 | 13 / 7 (0.263) |
| Dense only, `bge-base` | 0.417 | 0.28 | 0.73 | 0.79 | 0.07 | 14 / 15 (1.000) |
| Dense only, `mdbr-leaf-ir` | 0.438 | 0.32 | 0.77 | 0.79 | 0.07 | 14 / 12 (0.845) |
| Dense only, `arctic-embed-m-v1.5` | 0.472 | 0.37 | 0.77 | 0.83 | 0.10 | 18 / 11 (0.265) |
| Dense only, `denseon` | 0.528 | 0.45 | 0.90 | 0.88 | 0.03 | 21 / 6 (0.006) |
| Fused, then MiniLM-L6 reranks 50 | 0.472 | 0.28 | 0.97 | 0.79 | 0.10 | 16 / 9 (0.230) |
| Fused, then MiniLM-L6 reranks 15 | 0.500 | 0.30 | 1.00 | 0.83 | 0.13 | 18 / 7 (0.043) |
| **Fused, then Ettin-17M reranks 15** | **0.549** | 0.38 | 1.00 | 0.88 | 0.17 | 20 / 2 (0.000) |
| Fused, then Ettin-17M reranks 50 | 0.556 | 0.37 | 1.00 | 0.92 | 0.20 | 24 / 5 (0.001) |
| Dense `denseon`, then Ettin-17M reranks 50 | 0.569 | 0.42 | 1.00 | 0.92 | 0.17 | 26 / 5 (0.000) |
| Fused, then Ettin-68M reranks 15 | 0.562 | 0.40 | 1.00 | 0.92 | 0.17 | 21 / 1 (0.000) |
| Fused, then Ettin-68M reranks 50 | 0.604 | 0.48 | 1.00 | 0.96 | 0.17 | 29 / 3 (0.000) |
| Fused, then `gte-reranker-modernbert-base` reranks 50 | 0.583 | 0.40 | 0.97 | 0.92 | 0.30 | 28 / 5 (0.000) |
| Fused with `denseon`, then Ettin-68M reranks 50 | 0.611 | 0.50 | 1.00 | 0.96 | 0.17 | 31 / 4 (0.000) |
| Fused with `denseon`, then `gte-reranker-modernbert-base` reranks 50 | 0.611 | 0.47 | 0.97 | 0.92 | 0.30 | 33 / 6 (0.000) |

The row in bold is what `ORIGAMI_SEARCH_RERANK=1` runs. It was measured twice: once in the harness, and once through `services.rag.vector_search` itself against a store built from the same chunks. The two agree: 0.549 with 20 questions gained and 2 lost at the default depth of 15, and 0.556 with 24 gained and 5 lost at depth 50.

Five readings of the table:

1. **Dense search loses exact tokens.** `bge-small` alone finds 70 percent of the identifier questions and BM25 finds all of them. The shipped exact-token lane recovers part of that gap, and the keyword lane closes it.
2. **A keyword lane alone is not enough.** BM25 answers 15 percent of the single-passage questions, half of what dense search manages, because a paraphrase shares few words with its passage. The two lanes fail on different questions, which is why fusing them helps.
3. **The reranker matters more than the embedding model.** Moving from `bge-small` to `denseon` under the reranker changes the result by about one question in 144.
4. **Not every reranker helps.** The MiniLM cross-encoder that fastembed ships is slower than Ettin-17M and gains half as much. Its result at depth 50 is worse than at depth 15, which means it demotes good candidates as the list grows.
5. **A larger reranker buys accuracy at a latency the default cannot pay.** At the default depth of 15, Ettin-68M answers two more questions than Ettin-17M and takes three times as long. At depth 50 it reaches 0.604, and a search then takes 4 to 8 seconds on the CPU. The 17M model stays the default.

Query and passage prefixes are part of a model's contract. `mdbr-leaf-ir` falls from 0.438 to 0.278 without its query prefix, and `denseon` from 0.528 to 0.507, which is why the registry in `services/embeddings.py` stores each model's prefixes and applies them per side.

## 4. Cost

| Component | Download | Speed on this machine |
|---|---|---|
| `bge-small-en-v1.5` (default) | 64 MB | 30 chunks/s to index, 5 ms per query |
| `denseon` | 572 MB | 4 chunks/s to index, 30 ms per query, 768 dimensions |
| Ettin-17M reranker | 68 MB | about 40 to 50 pairs/s, 0.4 s for 15 candidates, 0.9 to 1.0 s for 50 |
| Ettin-68M reranker (not wired in) | 265 MB | about 11 pairs/s, 1.3 s for 15 candidates, 4 to 8 s for 50 |
| `gte-reranker-modernbert-base` (not wired in) | 575 MB | 3 to 6 pairs/s, about 9 s for 50 |
| Keyword index | none | built in memory from the store on first use, rebuilt when the store changes |

## 5. What is not settled

- **Unanswerable questions.** Asking whether the top score is low when nothing answers the question gives an AUROC of 0.59 for shipped search and 0.70 under Ettin-17M. That is better, and still too weak to refuse on.
- **Multi-part questions.** The built path answers one in six, and the best arm three in ten. One search for a two-part question is the wrong tool, and the fix belongs in how the agent issues searches.
- **Screenshots and other languages.** Neither is in this corpus. OCR text from screenshots carries interface chrome that prose does not, and `bge-small-en` is an English model.
- **Larger rerankers on faster hardware.** Ettin-68M and the ModernBERT reranker score higher at depth 50 and are too slow on the CPU. Whether a GPU or Core ML path brings them under a second is untested.
