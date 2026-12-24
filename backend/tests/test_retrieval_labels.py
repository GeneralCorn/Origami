"""What the analyzer is actually shown for one retrieval hit.

ARCHITECTURE_V2 section 2: "Conflating the two is how a system confidently
cites something nobody wrote." The storage side records the distinction;
these tests pin the point where the agent reads it.
"""

from prompts import ANALYZE_PROMPT
from services.agent import _excerpt_block
from services.llm import Prompt

_CAPTION_HIT = {
    "text": "The user appears to be debugging a failing production database and looks frustrated.",
    "source": "shot.png",
    "source_type": "screenshot",
    "modality": "caption",
    "content_source": "generated",
    "prov_trust": "untrusted",
}

_OCR_HIT = {
    "text": "ERROR: connection refused at line 42",
    "source": "shot.png",
    "source_type": "screenshot",
    "modality": "ocr",
    "content_source": "extracted",
    "prov_trust": "untrusted",
}


def test_a_model_written_caption_is_labelled_as_one():
    block = _excerpt_block(1, _CAPTION_HIT)

    assert "WRITTEN BY A MODEL" in block
    assert "a description of an image" in block
    assert _CAPTION_HIT["text"] in block


def test_text_that_came_out_of_the_artifact_is_labelled_verbatim():
    block = _excerpt_block(2, _OCR_HIT)

    assert "WRITTEN BY A MODEL" not in block
    assert "verbatim from the source" in block
    assert "text read out of an image" in block


def test_the_two_are_distinguishable_in_the_assembled_prompt():
    """The failure this prevents: the VLM's guess about the user's mood and
    the terminal text that was really on screen arrive as two anonymous
    paragraphs under one "excerpts" heading, with an instruction to cite
    both."""
    chunks_text = "\n\n---\n\n".join(
        _excerpt_block(i + 1, hit) for i, hit in enumerate([_CAPTION_HIT, _OCR_HIT])
    )
    rendered = Prompt.render(ANALYZE_PROMPT, {
        "current_query": "what was on screen",
        "current_notes": "None yet.",
        "chunks_text": chunks_text,
        "active_notes": "No active notes.",
    }).text

    speculation = rendered.index(_CAPTION_HIT["text"])
    on_screen = rendered.index(_OCR_HIT["text"])
    assert rendered.count("WRITTEN BY A MODEL about the source") == 1
    assert rendered.rindex("WRITTEN BY A MODEL about the source", 0, speculation) > 0
    assert "verbatim from the source" in rendered[speculation:on_screen]


def test_provenance_trust_reaches_the_prompt():
    assert "trust: untrusted" in _excerpt_block(1, _CAPTION_HIT)


def test_a_screenshot_hit_is_named_by_title_collection_and_engine():
    block = _excerpt_block(3, {
        **_OCR_HIT,
        "title": "Severance episode page",
        "collection": "shows-to-watch",
        "ocr_engine": "apple_vision",
    })

    assert '(screenshot "Severance episode page", filed under shows-to-watch)' in block
    assert "text read out of an image by apple_vision, verbatim from the source" in block


def test_a_hit_without_the_newer_fields_still_renders():
    """Records written before collections existed carry none of them."""
    block = _excerpt_block(4, _OCR_HIT)
    assert block.startswith("[4] shot.png (screenshot) — text read out of an image, verbatim")


async def test_retrieval_reads_the_configured_count_and_reach(monkeypatch):
    from services import agent
    from services.llm import Budget

    asked = {}

    async def fake_search(query, n_results, file_ids=None):
        asked["n_results"] = n_results
        return [_OCR_HIT]

    def fake_neighbours(hits, reach):
        asked["reach"] = reach
        return [*hits, _CAPTION_HIT]

    monkeypatch.setattr(agent, "vector_search", fake_search)
    monkeypatch.setattr(agent, "with_neighbours", fake_neighbours)
    monkeypatch.setattr(agent, "SEARCH_RESULTS", 8)
    monkeypatch.setattr(agent, "SEARCH_NEIGHBOURS", 1)
    state = agent._initial_state([], "", "q", "normal_rag", 1, Budget.interactive(), False, "", None, None)

    state = await agent.retrieve_node(state)

    assert asked == {"n_results": 8, "reach": 1}
    assert len(state["retrieved_excerpts"]) == 2
