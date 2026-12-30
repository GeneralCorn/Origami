# Origami: what it is and how it works

Origami is a local-first research workspace for macOS. Papers, screenshots and notes go into one library on your Mac, and an agent answers questions from that library and cites the passages it used.

## What it solves

Reading piles up in places that do not talk to each other: PDFs in a folder, screenshots on a phone, notes in an editor. A general chat assistant has seen none of it.

- **One library.** PDFs, screenshots, notes and snippets are read on the Mac, stored on disk and searched together.
- **Answers you can check.** An answer cites the passages it used, and each passage records where it came from and whether a model wrote it.
- **Private by default.** Files, text extraction, embeddings and search stay on the machine. Only model calls leave it, under your own API key.

## Features

| Feature | What it does |
|---|---|
| Workspace | A markdown note beside a chat that answers from the library and can write into the note |
| Library | Every paper, screenshot and note in one list, filtered by source, trust and origin |
| Screenshots | Apple Vision reads a phone screenshot on the device in under 0.2 seconds, and a local classifier files it into collections you define |
| Knowledge graph | A 3D map you can spin, with one node per document linked to its three nearest neighbours by embedding. It is computed from stored vectors with no model call |
| Weekly digest | A log of what was captured each week, grouped by collection |
| Knowledge base | A table of every indexed document and its chunk count |
| Themes | Light, dark and Palenight, inside one window shell shared by every screen |

## How retrieval works

Origami uses Anthropic's Contextual Retrieval. Each chunk is embedded together with a short description of where it sits in its document, so a passage that only says "the method" still matches a question that names the paper.

1. **Chunk.** A PDF is split into 1,200-character chunks that overlap by 300 characters.
2. **Add context.** Claude Haiku writes a blurb of up to 100 tokens that places the chunk in its document. The blurb is stored in front of the chunk.
3. **Embed.** `bge-small-en-v1.5` embeds blurb and chunk together on the CPU, and Chroma keeps the vector on disk.
4. **Search.** The question is embedded the same way and matched by cosine similarity. A question that carries an exact token, such as a model name or a paper id, also runs a text lookup, because embeddings lose those.
5. **Answer.** Claude Haiku routes the question, reads the passages, takes notes and decides whether to search again. A search that yields no notes runs once more under a reworded query. The answer is written from those notes and cites its passages, and an answer with no notes behind it says that the library does not cover the question.

Screenshots skip step 2. Apple Vision reads their text on the device, and search demotes lines that repeat across many screenshots, since those are interface furniture.

Anthropic's full recipe adds keyword search and a reranker. Both run by default: BM25 results are fused with the dense ranking, and a 17M-parameter cross-encoder rereads the best 15 candidates. On 180 questions over 46 papers, that lifts the right passage into the top five from 42 to 55 percent of the time, for about 0.4 seconds a search. The agent reads eight passages and the chunk on either side of each, which puts the right passage in front of it 71 percent of the time. `ORIGAMI_SEARCH_RERANK=0` goes back to embedding search alone.

## Architecture

Sources are read and stored on the Mac, and only model calls cross to a hosted API. Electron hosts the React interface and starts a FastAPI backend as a local process, and that backend owns ingest, the Chroma store and search.

![Origami architecture: six layers on the Mac and one hosted API](../images/architecture.svg)

Two things leave the Mac, both to the Claude API under your own key: each PDF chunk at ingest, for its context blurb, and the top passages plus the open note on each question.

Dashed boxes are proposals that are not built: calendar and photo sources, a provenance ledger, a personal-context store and a Claude Code surface.

## Models and why

Every local model runs on a laptop CPU, and each one kept its place on Origami's own benchmark of 180 questions over 46 papers.

| Job | Model | Why this one |
|---|---|---|
| Embeddings | `bge-small-en-v1.5`, 384 dimensions, on the CPU | A 64 MB download that indexes 30 chunks a second and answers a query in 5 ms. `bge-base` is three times larger and scored the same |
| Reranking | Ettin-17M cross-encoder | The largest gain for the smallest cost: 42 to 55 percent for a 68 MB download and 0.4 seconds. Ettin-68M reaches 60 percent, and a search then takes 4 to 8 seconds |
| Stronger embeddings, optional | DenseOn, 149M parameters | The only embedding swap that beat the default by itself, at 53 percent. It costs 572 MB and indexes seven times slower |
| Context blurbs, routing, notes | Claude Haiku 4.5 | Many short calls, so the cheapest capable model carries them |
| Final answer | Claude Sonnet 4.6 | One call per question, used when the answer draws on several sources |
| Screenshot text | Apple Vision, on the device | Under 0.2 seconds a screenshot, with no download and nothing sent anywhere |
| Screenshot captions, optional | `qwen2.5vl:7b` through Ollama | A local vision model, so a caption never leaves the Mac |

The reranker matters more than the embedding model. With Ettin-17M reading the candidates, every first stage lands between 55 and 57 percent, which is why `bge-small` stays the default. Ettin-17M is `cross-encoder/ettin-reranker-17m-v1`, a model that scores a question and a passage together.

## Where to read more

| Document | What it adds |
|---|---|
| [RETRIEVAL_BENCHMARK.md](RETRIEVAL_BENCHMARK.md) | The full benchmark tables behind every number above |
| [MODEL_STRATEGY.md](MODEL_STRATEGY.md) | Which model calls can leave the hosted API and which cannot |
| [SCREENSHOT_PIPELINE.md](SCREENSHOT_PIPELINE.md) | How a dropped screenshot becomes a filed, searchable note entry |
| [ARCHITECTURE_V2.md](ARCHITECTURE_V2.md) | The Item and Segment model and the provenance rule |
| [STATUS.md](STATUS.md) and the [roadmap](../README.md#roadmap) | Where the project stands and where it goes next |
