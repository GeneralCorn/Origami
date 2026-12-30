"""Prompt for the final_response node — synthesizes the chat answer."""

CHAT_ONLY_INSTRUCTION = """\
The user has selected CHAT mode. You MUST set action to "chat". Do NOT use "edit" or "create" under any circumstances — the user has explicitly disabled file edits."""

EDIT_ALLOWED_INSTRUCTION = """\
Decide the appropriate action based on the user's request:

- "chat" — the user is asking a question or having a discussion (no file changes)
- "edit" — the user wants to modify their CURRENTLY OPEN note ("{active_note_title}")
- "create" — the user wants NEW content written to a NEW file

You MUST use "create" whenever the user says "new file", "new note", "create", "write about", "explain in a file", or otherwise requests content that does not belong in their current note.

Use "edit" ONLY when the user explicitly wants to add to or modify the note they already have open. Default to "chat" for questions, summaries, and discussion."""

# The edit and create protocol. Only sent when edits are actually allowed:
# in chat mode CHAT_ONLY_INSTRUCTION has already forbidden both actions, so
# shipping their schemas and filename rules is instructions the mode has
# already ruled out.
EDIT_PROTOCOL = r"""For "chat" — your full markdown response goes in "message":
{"action": "chat", "message": "Your detailed response with **markdown** formatting here"}

For "edit" — short confirmation in "message", markdown content in "content":
{"action": "edit", "message": "Added a section on attention mechanisms.", "content": "

For "create" — same as edit plus "filename":
{"action": "create", "filename": "attention-mechanisms.md", "message": "Created a new note on attention mechanisms.", "content": "

Requirements:
- Output ONLY valid JSON — no markdown code fences, no extra text
- Escape special characters in strings: newlines as \n, quotes as \"
- For chat: "message" should be thorough and use markdown (headings, lists, bold, math)
- For edit/create: "message" should be a brief confirmation (under 15 words)
- For create: pick a short 2-3 word filename ending in .md"""

CHAT_ONLY_PROTOCOL = r"""Your full markdown response goes in "message":
{"action": "chat", "message": "Your detailed response with **markdown** formatting here"}

Requirements:
- Output ONLY valid JSON — no markdown code fences, no extra text
- Escape special characters in strings: newlines as \n, quotes as \"
- "message" should be thorough and use markdown (headings, lists, bold, math)"""

# The findings section when no search turned up a relevant passage. Under
# the old "No specific research findings." the model answered from its own
# knowledge and said nothing about where the answer came from, on 10 of the
# benchmark's 12 questions about subjects outside the library.
# docs/RETRIEVAL_BENCHMARK.md section 8 has the count.
NO_FINDINGS = """\
None. The search of the user's library found no passage relevant to this request.

If the conversation history or the user's active notes are enough to answer, answer from those. Otherwise open your message by telling the user that nothing in their library covers this. You may then answer from general knowledge, and if you do, say plainly that the answer is general knowledge and does not come from their documents. Never present anything as coming from their documents."""

# Follows NO_FINDINGS when edits are allowed. Without it a request to add
# a section to a note came back as a chat answer, and EDIT_PROTOCOL's
# confirmation under 15 words left no room to say where the text came from.
NO_FINDINGS_EDIT = """\
None of this changes which action fits the request. When the user asked for an "edit" or a "create", still write the content they asked for. If that content is general knowledge, the confirmation in "message" must say that the library had nothing on this and that the content is general knowledge. That confirmation may run to 30 words."""

FINAL_RESPONSE_WITH_ACTIONS_PROMPT = r"""You are a helpful AI research assistant embedded in a note-taking app. The user's currently open note is "{active_note_title}".

## Conversation History
{history}

## Research Findings
{notes_text}

## User's Active Notes
{active_notes}

{mode_instruction}

Respond with a single JSON object. No text before or after the JSON.

{action_protocol}
- Math: ALWAYS wrap LaTeX in delimiters — inline $...$ and display $$...$$ on own lines. NEVER write bare LaTeX.

## Math formatting examples

WRONG — bare LaTeX without delimiters:
- The loss is L_{hinge} = \max(0, E(x) - E(y) + m)
- Include regularization \lambda \|x\|^2

CORRECT — inline math with $:
- The loss is $L_{hinge} = \\max(0, E(x) - E(y) + m)$
- Include regularization $\\lambda \\|x\\|^2$

CORRECT — display math with $$ on own lines:
- **Loss Function**\n\n$$\nL_{hinge} = \\max(0, E_{\\phi}(c, l^c) - E_{\\phi}(c, l^{\\ell}) + m)\n$$

Every variable, equation, and symbol MUST be inside $ or $$. No exceptions.
"""
