# Retrieval Benchmark

**Date:** 2026-12-23
**Status:** Measured. The embedding registry in `services/embeddings.py`, the reranked search in `services/rag.py` and the neighbour lookup beside it follow from it. Reranking, eight passages and neighbours became the defaults after the answer check in section 7. The second search and the wording for answers that do not come from the library follow from section 8.
**Question:** does a newer embedding model, a keyword lane or a reranker find the right passage more often than the search Origami ships?

---

## 1. The direct answer

A keyword lane fused with the dense one, followed by a small local cross-encoder, is the change worth making. Shipped search puts a passage that answers the question in its top five for 42 percent of the answerable questions. The same code with `ORIGAMI_SEARCH_RERANK=1` reaches 55 percent, with 20 questions gained and 2 lost. The reranker is a 68 MB download that runs on the CPU, and nothing leaves the machine.

A newer embedding model alone helps less and costs more. `denseon` reaches 53 percent as a pure dense search, for a 572 MB download, vectors twice as wide and indexing about seven times slower. Under the reranker the choice of embedding model stops mattering: every first stage tested lands between 55 and 57 percent. The default therefore stays `bge-small-en-v1.5`, and `denseon` is available through `EMBEDDING_MODEL`.

Reranking adds a 68 MB model download and roughly 0.4 seconds to every search. It shipped off for that reason and is on by default since the answer check in section 7. `ORIGAMI_SEARCH_RERANK=0` turns it off, and a search runs without it when the model cannot load.

A second change needs no model. A search often lands on the chunk beside the one that holds the answer, so handing the agent the chunk on either side of each passage puts the answering passage in front of it for 65 percent of the questions instead of 55, at the same search time. It is on by default, `ORIGAMI_SEARCH_NEIGHBOURS=0` turns it off, and section 6 has the measurement.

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

- **Unanswerable questions.** Asking whether the top score is low when nothing answers the question gives an AUROC of 0.59 for shipped search and 0.70 under Ettin-17M. That is better, and still too weak to refuse on. The agent therefore refuses on what it read and not on a score: an answer written without a single note says so, and section 8 has the count.
- **Multi-part questions.** The built path answers one in six, and the best arm in section 3 three in ten. Reading the neighbours of each passage raises that to 12 of 30 at five passages and 16 of 30 at eight. A separate search for each part does not help (section 6), because each part still has to land its exact passage in two or three places.
- **Whether answers improve.** Sections 3 and 6 say whether the answering passage reached the model. Section 7 checks the written answer on 35 of the 180 questions and section 8 on all of them. What stays open is the miss that still produces notes. On 22 of the 42 questions whose first search lacks the passage, the agent takes notes from nearby text and never searches again.
- **Context blurbs.** The benchmark store holds bare chunks. The blurb Claude Haiku writes in front of each chunk at ingest was not part of any arm, so the app with an API key set may sit above or below these numbers.
- **Screenshots and other languages.** Neither is in this corpus. OCR text from screenshots carries interface chrome that prose does not, and `bge-small-en` is an English model.
- **Larger rerankers on faster hardware.** Ettin-68M and the ModernBERT reranker score higher at depth 50 and are too slow on the CPU. Whether a GPU or Core ML path brings them under a second is untested.

## 6. Reading around a hit

Section 3 counts a question as answered only when the answering chunk is among the five passages the agent asks for. A second round on the same 144 answerable questions asked what else puts that chunk in front of the model. Every setting below ran through `services.rag` against the store built for section 3.

| What the agent reads per search | Reranking off | Reranking on, depth 15 | Reranking on, depth 50 | Text read |
|---|---|---|---|---|
| 5 passages | 0.424 | 0.549 | 0.556 | 5,500 characters |
| **5 passages and the chunk on either side of each** | 0.507 | **0.653** | 0.667 | 13,900 characters |
| 8 passages and the chunk on either side of each (the default) | 0.556 | 0.708 | 0.708 | 21,400 characters |
| 15 passages, no neighbours | 0.549 | 0.625 | 0.674 | 16,500 characters |

The row in bold is reranking with `ORIGAMI_SEARCH_RESULTS=5` and `ORIGAMI_SEARCH_NEIGHBOURS=1`. The row below it, at depth 15, is what the defaults run.

Four readings:

1. **A search often lands next to the answer.** With reranking on, the two adjacent chunks answer 15 more questions and lose none, since the wider list contains the narrower one. Single-passage questions go from 23 to 29 of 60, and multi-part questions from 5 to 12 of 30.
2. **Neighbours use the text better than a longer list when the reranker reads 15 candidates.** Five passages with neighbours reach 0.653 on 13,900 characters, and 15 separate passages reach 0.625 on 16,500. At depth 50 the two are level, and with reranking off the longer list is ahead.
3. **The lookup is free and the text is not.** A segment id is an Item id and an ordinal, so the neighbours are one lookup by id, and the median search stayed at 0.3 seconds. The agent's reading call receives about 2,100 more input tokens per search at five passages.
4. **A reach of one is enough.** Five passages with two chunks on either side reach 0.694 over 20 chunks. Eight passages with one on either side reach 0.708 over the same 20.

The numbers show the answering passage reaching the model more often. Section 7 checks whether the answer then improves.

Three ideas were measured on the same questions and did not pay:

- **One search per part.** A current Haiku-class model, shown only the question text, stood in for a planning call. It split 24 of the 30 multi-part questions and 8 of the other 114. Searching each part and interleaving the results answered 3 more questions and lost 1 at five passages (0.549 to 0.562, p = 0.63), and changed nothing on top of neighbours (0.653 to 0.646). A two-part question is two single-passage questions, and the single-passage rate is the limit. An extra model call on every turn is not justified.
- **A cap on passages per document.** Keeping at most three chunks from one paper lowers `hit@5` from 0.556 to 0.493 at depth 50, because the right paper usually supplies several of the best passages.
- **A free context prefix.** Embedding each chunk with its paper's title in front gained 5 questions and lost 6 at five passages under the reranker. Adding the nearest section heading gained 9 and lost 6. Neither differs from no change (p = 1.00 and 0.61).

## 7. Answers end to end

Sections 3 and 6 stop at retrieval. A third round asked the running app. The backend was started with each setting below, each one received the same 35 questions through `/api/chat`, and graders that did not know which setting had produced an answer scored it against the benchmark's reference answer. The graders were Claude Sonnet instances, and a mechanical check of the numeric answers agreed with them. The index was the bare-chunk store from section 3.

The 35 questions are a stratified sample. Of the 29 answerable ones, 8 are questions only the full setting retrieves in section 6, 8 are questions neighbours alone add, 8 are questions every setting retrieves, and 5 are questions none does. Six unanswerable questions complete the set. The raw counts therefore overstate the gap on the whole benchmark.

| Setting, scored on the 29 answerable questions | Correct | Partly | Wrong | Declined | A searched turn |
|---|---|---|---|---|---|
| Embedding search, 5 passages (the old defaults) | 6 | 4 | 5 | 14 | 9.0 s, 1.1 cents |
| The same with neighbours | 9 | 4 | 3 | 13 | 9.3 s, 1.4 cents |
| Reranking, 8 passages, neighbours | 18 | 2 | 2 | 7 | 12.6 s, 1.8 cents |
| **The same with the router change below (the defaults)** | **24** | 1 | 0 | 4 | 13.6 s, 1.9 cents |

Four readings:

1. **Retrieval turns into answers.** Across the first three settings the answering chunk reached the model on 31 searched turns, and 29 of those answers were correct. Under the full setting it was 17 of 17, so the extra text did not cost accuracy.
2. **Wrong answers fall.** A turn that lacks the passage usually says so. Five answers were wrong under the old defaults, two under the full setting and none after the router change.
3. **Unanswerable questions do not move.** Four of the six were declined under every setting, and the two out-of-corpus questions were answered from general knowledge each time.
4. **The price is about 4 seconds and 0.8 cents on a searched turn.**

The first three rows share a loss that no search setting touches. The classifier that picks a route sent 8 of the 35 questions to `fast_fact`, which answers without opening the library, and none of the 7 answerable ones was answered correctly. Over the whole benchmark it sent 27 of the 144 answerable questions there: 20 of the 30 written as a bare list of keywords, 3 of the 12 written as an agent's lookup, and 4 of the 102 written as questions.

The classify prompt now names a bare list of identifiers as a lookup, sends research and technical questions to search, and breaks ties toward search. With that prompt none of the 144 skips search. Sixteen control messages route as intended, as they did before: greetings, arithmetic and requests to reformat an earlier answer stay on `fast_fact`, and four lookups reach search. Six of the seven questions that had skipped search are now answered correctly, and on the 27 questions searched both times every verdict in the last row matches the row above it.

Three limits apply. The sample is 35 questions. The benchmark that exposed the routing loss also shaped the new prompt, so its count of zero is in-sample and the control messages are the independent check. Reweighting each stratum to its share of the benchmark puts the old defaults near 25 percent correct and the new ones near 72, from five to eight questions per stratum.

## 8. The whole benchmark, a second search and answers from outside the library

Section 7 scored 35 questions. The same check then ran on all 180 under the shipped defaults, with the same blind grading. The run cost $3.47, and a turn took 14 seconds at the median.

| The 144 answerable questions | Correct | Partly | Wrong | Declined |
|---|---|---|---|---|
| All | 99 (69 percent) | 13 | 7 | 25 |
| The first search held the answering passage, 102 | 93 (91 percent) | 6 | 1 | 2 |
| It did not, 42 | 6 (14 percent) | 7 | 6 | 23 |

Reading is not the weak step. When the passage reaches the model the answer is right nine times in ten, and almost every loss sits in the 42 questions whose search missed. Questions written as keywords or identifiers score 26 of 30, questions written in a reader's own words 66 of 102, and near-duplicate papers are told apart on 23 of 24.

The 36 unanswerable questions split by kind. A question about a paper that is not in the library was declined 5 times in 6, and a question the library's papers nearly answer 16 times in 18. A question about a subject the library does not hold at all was declined once in 12. The search took no notes on any of the 12, and on 10 the agent then answered from the model's own knowledge without saying so.

### Saying where an answer came from

When no search takes a note, the answer step is now told that the library held nothing relevant. It answers from the conversation or the open note when those hold the answer. Otherwise it opens by saying that the library does not cover the question, and labels anything it adds as general knowledge. A turn that writes into a note keeps its action, and its confirmation says that the text is general knowledge. The table grades the old and new answers together.

| The 36 unanswerable questions | Declined | General knowledge, labelled | Answered without a label |
|---|---|---|---|
| Before | 22 | 3 | 11 |
| After | 20 | 15 | 1 |

All 12 questions about a subject outside the library are now labelled. Two answers that used to decline now add a labelled general answer, which is the cost of the wording. The one unlabelled answer left took notes from a nearby passage, so the new wording never applied to it.

### Searching a second time

Three ways to search again were scored on the 42 questions whose first search missed. A hit means that the first and second reads together cover the answering passage.

| Second search | Misses recovered, of 42 |
|---|---|
| The next eight passages under the same query | 7 |
| A query reworded by Claude Haiku into the terms a paper would use | 12 |
| A passage Claude Haiku writes as if it answered the question | 6 to 8 |

Rewording is the best of the three, and its count depends on the prompt. The shipped prompt recovers 12 in every run. A draft with the same instructions in a different layout recovered 16, because a search is sensitive to single words in the query.

The agent now rewords the question and searches once more when a first pass reads passages and takes no notes, on every route. The passages are still judged against the question as the user wrote it. On the benchmark 53 of the 180 turns take that path: 21 answerable questions and 32 unanswerable ones. The table covers the 42 questions whose first search missed and one more whose first pass took no notes.

| The 43 answerable questions that were asked again | Correct | Partly | Wrong | Declined |
|---|---|---|---|---|
| Before | 7 | 6 | 7 | 23 |
| After | 10 | 9 | 6 | 18 |

The second search found passages for 7 of the 21 answerable turns, and those went from seven declined answers to three correct, two partly correct and two declined. No answer got worse. The 22 questions that did not take the new path moved by one verdict, which is the noise between two runs of the same code. With the other 101 questions counted as first graded, the benchmark moves from 100 to 103 correct of 144.

A turn that searches twice takes 11.3 seconds and 2.4 cents at the median, against 7.5 seconds and 1.2 cents before. A turn whose first search takes notes costs what it did. The ceiling on model calls for an ordinary turn rises from three to five, and a deep research turn stays at seven because the rewording takes the place of its first review.

Three limits apply. Old and new answers were graded together and blind, and the graders gave 76 of 79 old answers the verdict they had received in the first grading, so one verdict of difference is not a result. The count for rewording is in-sample and moves by about four questions with the wording of the prompt. The second search reaches less than half of the misses: 22 of the 42 take notes from nearby passages on the first pass and never search again, and 7 of the 12 questions the rewording recovers are among them.
