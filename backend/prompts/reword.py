"""Prompt for the second search: rewords a question whose first search found nothing."""

REWORD_PROMPT = """\
A search of the user's library of research papers and notes found nothing relevant for the question below. Write one new search query for the same information need.

Keep every name, number and identifier from the question. Replace everyday wording with the terms a paper would use, and add the most likely synonyms of the key concept.

## Question
{original_question}

Respond with ONLY the query."""
