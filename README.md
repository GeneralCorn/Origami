# Origami

A local-first AI research assistant, becoming a personal knowledge base.

Upload PDFs, write Markdown notes, and chat with an agent that has real context over both. Your files, your embeddings, and the index stay on your machine, and there is no account. Reasoning is the part that reaches the network: the agent runs on Anthropic's API using a key you supply, so the passages it retrieves and the note you have open are sent on the turns it answers.

**Today:** a working research assistant for documents and notes.
**Next:** a signed macOS desktop app that ingests from the rest of your life. See [Roadmap](#roadmap).

## Gallery

Light Theme:

![Lightmode](./images/lightmode.png)

Dark Theme:

![Darkmode](./images/darkmode.png)

## What works today

- **PDF ingestion** with a Contextual Retrieval pipeline. Every chunk gets a short LLM-generated blurb situating it in the whole document before embedding, which meaningfully improves retrieval over naive chunking.
- **Vector search** over ChromaDB, ranking contextualized chunks by cosine similarity.
- **A LangGraph research agent** that plans, retrieves, reviews its own findings, and loops until it has enough to answer.
- **Screenshot filing.** Drop iPhone screenshots and each one is read on-device (the macOS Vision framework, or RapidOCR), classified into a collection you define (shows to watch, tech to try, markets to watch, papers to read, ...) without a model call, indexed, and written into that collection's note with the image and the text. A local vision model adds a caption afterwards if Ollama is running.
- **A 3D map of the library.** One node per item, linked to its nearest neighbours by embedding and grouped into labelled clusters. The layout is computed on the backend from vectors the store already holds, so opening it calls no model.
- **Markdown notes**, editable alongside the chat and usable as agent context.
- **Streaming chat** over the Vercel AI SDK protocol, including visible reasoning.
- **Your corpus stays on disk.** `bge-small-en-v1.5` does the embeddings locally and Chroma stores them on your machine. Nothing is uploaded and there is no account.

Reasoning currently runs on Anthropic's API and needs your own key: the agent calls Claude Haiku and Sonnet for planning, retrieval review, and answers, which means retrieved passages are sent to Anthropic on those turns. Ingestion, embedding, and storage stay local. Restoring a local generation path is on the roadmap below, and until it lands, treat "local" as describing where your data lives rather than where inference happens.

**Stack:** FastAPI + LangGraph + ChromaDB (backend), Electron + Vite + React 19 + AI SDK v6 (desktop app)

## Architecture

![Origami architecture: sources are read and stored on the Mac, and only model calls leave it](./images/architecture.svg)

Electron hosts the React interface and starts the FastAPI backend as a local process, and that backend owns ingest, the Chroma store and search. Two things leave the Mac, both to the Claude API under your own key: each PDF chunk at ingest, for its context blurb, and the top passages plus the open note on each question. Dashed boxes are proposals that are not built.

[docs/OVERVIEW.md](./docs/OVERVIEW.md) walks through each layer, the retrieval method and why each model was chosen.

## Roadmap

Origami is being rebuilt as a **signed macOS desktop application** and expanded from a document tool into a multimodal personal knowledge base. Think of an Obsidian-shaped tool with retrieval and an agent behind it, running locally, and cheap enough to leave running.

The full planning work lives in [`docs/`](./docs) and is worth reading before contributing:

| Document | What it covers |
|---|---|
| [ELECTRON_PORT_PLAN.md](./docs/ELECTRON_PORT_PLAN.md) | The five architectural decisions and the phase sequence |
| [ARCHITECTURE_V2.md](./docs/ARCHITECTURE_V2.md) | The Item and Segment model, provenance and taint, migration order |
| [INTEGRATIONS_RESEARCH.md](./docs/INTEGRATIONS_RESEARCH.md) | Per-source research on what can and cannot legitimately be ingested |
| [COST_MODEL.md](./docs/COST_MODEL.md) | Where token spend actually goes, and the levers that reduce it |
| [SCREENSHOT_PIPELINE.md](./docs/SCREENSHOT_PIPELINE.md) | On-device OCR, collections, the local classifier, and the two-stage screenshot ingest |

### Phases

None of the phases below have been built. They are plans.

| Phase | Work | Status |
|---|---|---|
| Prerequisite | Land the in-flight screenshot and vision work | Done |
| Screenshots | On-device OCR, collections filed into notes, OCR-first pipeline, retrieval ranking. See [SCREENSHOT_PIPELINE.md](./docs/SCREENSHOT_PIPELINE.md) | Built |
| 0 | Portable backend: `ORIGAMI_DATA_DIR`, drop Torch via fastembed, port on stdout | Planned |
| 1 | Electron shell, Python sidecar, renderer moved from Next.js to Vite | Planned |
| 2 | Packaging, Developer ID signing, notarization, macOS permissions | Planned |
| 3 | Item and Segment schema with provenance on every write path | Planned |
| 4 | Cost controls: tool pruning, no polling, model routing | Planned |
| 5 | Connectors, one at a time, starting with snippets and Calendar | Planned |
| 6 | CodeMirror 6 editor and a lower-density interface | Planned |
| 7 | Static launch site on GitHub Pages | Planned |

### What is deliberately not being built

Three commonly requested sources were researched and rejected, with the reasoning recorded in [INTEGRATIONS_RESEARCH.md](./docs/INTEGRATIONS_RESEARCH.md):

- **Google Photos library sync.** The library-read scopes were removed in March 2025 and now return `403 PERMISSION_DENIED`. Apps can only read media they uploaded themselves. Apple Photos via PhotoKit is the primary photo surface instead, with Google Takeout as the bulk import path.
- **Discord.** Automating a user account is a bannable offence, and a bot account can only see servers it is invited to, never your direct messages.
- **WhatsApp.** No sanctioned route exists for personal message history, and unofficial clients get accounts permanently banned.

Also not planned: a hosted cloud tier, Windows or Linux builds, and any form of account or login on the project's public site.

### The principle underneath all of it

Origami will assemble what Simon Willison calls the [lethal trifecta](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/): private data, exposure to content written by other people, and an agent that can reach the network. Because that risk is structural rather than something prompt engineering can fix, provenance and taint tagging land in Phase 3, **before** the first connector exists in Phase 5. Content the user did not write is marked untrusted, and any agent turn that retrieves untrusted content loses its ability to communicate outward.

That ordering is the single most important decision in the roadmap, because retrofitting provenance onto an existing store means re-ingesting everything.

## Prerequisites

- macOS on Apple silicon. The shell is Electron, so Windows and Linux are reachable in principle, but neither has been built or tested and packaging produces an arm64 macOS app only.
- [Node](https://nodejs.org/) 22.12+, which is what the Electron version in `desktop/` requires
- [Python](https://www.python.org/) 3.13+ and [uv](https://docs.astral.sh/uv/)
- An Anthropic API key
- [Ollama](https://ollama.com/), only for screenshot vision

## Setup

Origami is a desktop app. The Electron main process starts the Python backend itself, on a port it picks at runtime, so there is no second terminal to keep alive.

### 1. Backend dependencies

```bash
cd backend
uv sync
cp .env.example .env.local   # add your ANTHROPIC_API_KEY
```

Nothing needs to be started here. `.env.local` is read from the data directory in a packaged build and from this folder in development, so the launcher's environment always wins over both.

### 2. The app

```bash
cd desktop
npm install
npm run dev
```

This compiles the main process, starts the Vite dev server, and launches Electron against it with hot reload.

### 3. Screenshot text and vision

Screenshot text is read on-device. On macOS the Vision framework binding is installed by `uv sync` and used automatically. On Linux, or to compare engines, add the fallback:

```bash
cd backend
uv sync --extra ocr-fallback   # RapidOCR on ONNX Runtime, weights included
```

Captions are optional and come from a local vision model:

```bash
ollama pull qwen2.5vl:7b
```

Without Ollama a screenshot is still read, classified and filed; it just has no caption. Vision is the one model call that runs locally. Everything else in the agent goes to the Anthropic API using the key from step 1.

### Other useful scripts

Run these from `desktop/`.

| Script | What it does |
|---|---|
| `npm run build` | Compiles the main process, typechecks the renderer, builds the production bundle |
| `npm start` | Runs Electron against the built bundle |
| `npm run smoke` | Starts the backend, waits for readiness, prints `SMOKE_TEST_OK`, exits without a window |
| `npm run package` | Produces `out/Origami-darwin-arm64/Origami.app` |
| `npm run make` | Produces the DMG and the ZIP in `out/make` |

Packaged builds are unsigned until a Developer ID is configured. macOS ties a permission grant to a signing identity, so an unsigned build presents as a new application on every rebuild and any permission you grant it is discarded.

### A note on `frontend/`

That directory is the public launch site, not the application UI. The app's interface lives in `desktop/renderer`.

## Configuration

All config is driven by `.env.local` files (git-ignored). Each directory ships a `.env.example` that you copy and edit. **Only edit `.env.local`, never commit it.** If you add a new variable, update `.env.example` too so others can see what's available.

### Backend (`backend/.env.local`)

| Variable | Default | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | none | Required. Every agent and ingestion call uses it |
| `ORIGAMI_DATA_DIR` | the `backend/` folder | Where everything written lives. A packaged build points this at Application Support |
| `ORIGAMI_AUTH_TOKEN` | unset | When set, every request must carry it. Electron generates one per launch |
| `ORIGAMI_PORT` | `8000` | `0` asks the OS for a free port, which is what the desktop app does |
| `OLLAMA_URL` | `http://localhost:11434` | Ollama endpoint, used only by screenshot vision |
| `OLLAMA_VLM_MODEL` | `qwen2.5vl:7b` | The vision model, the one call that runs locally |
| `OLLAMA_KEEP_ALIVE` | `10m` | How long Ollama keeps the vision model resident between screenshots |
| `ORIGAMI_OCR_ENGINE` | `auto` | `auto`, `apple_vision`, `rapidocr`, or `off` to let the VLM read the text |
| `ORIGAMI_OCR_MIN_LINE_CHARS` | `3` | OCR lines shorter than this are kept in the record but never embedded |
| `ORIGAMI_VLM_MAX_SIDE` | `1280` | Longest side of the image sent to the VLM |
| `ORIGAMI_VLM_ENRICH` | `1` | Run the caption pass after OCR has filed the screenshot |
| `ORIGAMI_CLASSIFY_MIN_CONFIDENCE` | `0.35` | Below this the classifier files into the inbox rather than guessing |
| `ORIGAMI_SCREENSHOT_AUTO_PROCESS` | `1` | Start processing the moment a screenshot is uploaded |
| `EMBEDDING_MODEL` | `bge-small-en-v1.5` | `bge-small-en-v1.5`, `all-MiniLM-L6-v2` or `denseon`. Recorded per segment, so a change re-embeds the store from its stored text at the next start |
| `ORIGAMI_SEARCH_RERANK` | `1` | Adds a keyword lane to search and lets a local cross-encoder pick the passages. `0` turns both off. See [RETRIEVAL_BENCHMARK.md](./docs/RETRIEVAL_BENCHMARK.md) |
| `ORIGAMI_RERANK_MODEL` | `cross-encoder/ettin-reranker-17m-v1` | The cross-encoder. A 68 MB download on the first search. If it cannot load, search runs as it does with reranking off and tries the model again five minutes later |
| `ORIGAMI_RERANK_DEPTH` | `15` | How many fused candidates the cross-encoder reads per search. `50` gains about one question in 144 and takes twice as long |
| `ORIGAMI_SEARCH_RESULTS` | `8` | Passages the agent asks for per search |
| `ORIGAMI_SEARCH_NEIGHBOURS` | `1` | Also hands the agent the chunk on either side of each text passage. `0` turns it off. With the three defaults, the answering passage reaches the model for 71 percent of the benchmark questions, against 42 for embedding search alone |
| `CHROMA_DIR` | `chroma_data` | Path to ChromaDB storage |
| `CHROMA_COLLECTION` | `documents` | ChromaDB collection name |
| `FRONTEND_URL` | `http://localhost:3000` | Allowed CORS origin. Electron passes the renderer's real origin instead |
| `CHUNK_SIZE` | `1200` | Characters per chunk during ingestion |
| `CHUNK_OVERLAP` | `300` | Overlap between chunks |

`OLLAMA_MODEL` still exists in `config.py` but is imported by nothing. Text generation moved to the Anthropic API and the local path was removed; whether to restore a local tier is an open decision, and `resolve_model()` in `services/llm.py` is the seam it would go through.

### The renderer

The renderer takes no configuration. Electron passes it the backend's port and a per-launch auth token, because the port is chosen at runtime rather than fixed.

### Switching models

Any Ollama-compatible model works. Larger models give better agent reasoning at the cost of speed.

```bash
ollama pull qwen2.5:7b
# then in backend/.env.local:
OLLAMA_MODEL=qwen2.5:7b
# restart the backend
```

Changing `EMBEDDING_MODEL` does not need a re-ingest. Every segment records the model that embedded it, and at the next start the backend re-embeds the segments another model produced from their stored text. A model with a different vector width gets a collection of its own, and the old one is dropped once every segment has been carried over. `denseon` scores higher on the benchmark in [RETRIEVAL_BENCHMARK.md](./docs/RETRIEVAL_BENCHMARK.md), and it costs a 600 MB download, twice the vector storage and several times the indexing time.

### Adding a new env variable

1. Add it to `backend/config.py` with an `os.getenv()` default
2. Add it to `backend/.env.example` with a comment
3. Add it to your local `backend/.env.local`

## Project Structure

```
Origami/
├── docs/                 # Roadmap and research (read before contributing)
├── backend/              # FastAPI + Python 3.13, run as a sidecar
│   ├── main.py           # App entry, auth gate, routers
│   ├── config.py         # Centralized env var config, ORIGAMI_DATA_DIR
│   ├── routes/           # chat, chats, collections, documents, graph, library, notes, snippets, screenshots, usage
│   ├── services/
│   │   ├── agent.py      # LangGraph research agent
│   │   ├── llm.py        # The one place a model is called: routing, budget, ledger
│   │   ├── schema.py     # Item, Segment, Provenance
│   │   ├── ingest.py     # Contextual Retrieval pipeline for PDFs
│   │   ├── indexing.py   # Shared write path for non-PDF sources
│   │   ├── rag.py        # Dense vector search and its ranking adjustments
│   │   ├── keyword_index.py      # BM25 keyword lane, used when reranking is on
│   │   ├── reranker.py   # Local cross-encoder, used when reranking is on
│   │   ├── knowledge_graph.py    # The library as a graph: neighbours, clusters, 3D layout
│   │   ├── chroma.py     # Vector store access
│   │   ├── migrate.py    # Schema migrations and backfill
│   │   ├── ocr.py        # On-device text recognition: Apple Vision, RapidOCR
│   │   ├── screen_text.py        # Status bars and control labels out of the embed text
│   │   ├── collections.py        # User-defined categories, each backed by a note
│   │   ├── classify_screenshot.py # Keywords + embedding + VLM vote, no model call
│   │   ├── screenshot_pipeline.py # OCR, classify, file, then caption
│   │   ├── vision.py     # Screenshot caption and collection vote, local via Ollama
│   │   └── embeddings.py # The embedding model registry, via fastembed
│   ├── prompts/          # Prompt templates
│   ├── tests/            # pytest suite
│   └── pyproject.toml
├── desktop/              # The application
│   ├── main/             # Electron main process and sidecar lifecycle
│   ├── preload/          # Context bridge
│   ├── renderer/         # Vite + React 19 interface
│   └── scripts/          # Python runtime bundling
├── frontend/             # The public launch site, not the app UI
└── scripts/              # Repo-level maintenance scripts
```

## Contributing

The roadmap in [`docs/`](./docs) is the source of truth for direction. Two conventions matter:

- Research claims in those documents are tagged `[VERIFIED]`, `[SECONDARY]`, or `[UNVERIFIED]`. Do not build against an `[UNVERIFIED]` claim without testing it first. The tags exist because an earlier draft of this planning was written without primary sources and had to be discarded.
- Phase ordering is not arbitrary. Phase 3 before Phase 5 in particular is load-bearing, for the reason given above.

## License

MIT. See [LICENSE](./LICENSE).
