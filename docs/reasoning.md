# Native reasoning and synthesis (no language model)

Dana, Dec 1: keep the semantic retrieval, do not add an LLM for its own sake, and make Yehsa reason
over what it retrieves: split complex questions, honour explicitly named sources, find agreement,
disagreement and relationships between passages, connect concepts across books, explain concisely
from evidence, keep quotation apart from analysis, say when evidence is thin, keep exact citations
and Open-in-reader, all offline.

## What already existed (kept)

* Word index (BM25 per source, `reasoning/bm25.js`), meaning index (bge-small int8, scripture rows
  precomputed in `assets/meaning/scripture.i8`, other sentences embedded on demand and cached).
* `exact_ref.js` / `exactVerse` (#55): exact chapter/verse/paragraph requests resolve from the book's
  real structure and never through semantic search.
* `compare_sources.js` (#49): one quotation per named source or a "Not retrieved" line, then a
  one-line "interpretation" built from shared words.
* `doc_reasoner.js` (R8): documented / inference / deduction for long many-part questions.
* `grounded_answer.js` (#53): up to two verified passages under the core answer.

What was missing is the step between "here are passages" and "here is what they mean together".

## Options considered

| Option | What it is | For | Against |
|---|---|---|---|
| A. Small LLM over retrieved passages | 0.5-1.5B GGUF | fluent | measured in #53: wrong statements, 400+ MB, 20-30 s on phone, cannot be verified sentence by sentence. Rejected (Dana). |
| B. Pure template over shared words (today's #49) | count shared words | fast, safe | says "both speak of X" and nothing else; no disagreement, no structure. |
| C. Full knowledge graph of the whole library at index time (triples for every sentence) | OpenIE-style rules | rich | rule triples on KJV/Hermetica are noisy; tens of MB; slow to build on phone; most triples never used. |
| D. **Hybrid: claim analysis at query time + a compact concept graph at index time** | see below | grounded, every analytic sentence traces to cited sentences; ~1-2 MB; fast | rule-based, so it under-claims (it reports less than a model would) and it cannot paraphrase. |

Chosen: **D**. It is deterministic, offline, cheap, and every sentence Yehsa writes in its own
voice is a template filled only with words taken from the cited passages, with the evidence ids
stored next to it.

## Design (symbolic/reason/)

1. **Plan** (`plan.js`). Splits the question into intents (clauses joined by "and"/"also"/";" or
   several question marks; `question_parts.js` clauses reused) and gives each a kind: compare,
   agree, conflict, relate (X and Y), cause (why / what leads to), define, condition, how, ask.
   Finds explicitly named sources (`compare_sources.namedSources`) and an exact place written next
   to each one (`refNearSource`). Safety, medical, emergency, dose, plant, weather and calculator
   questions are never planned here; they stay with the core answers. Pure, < 1 ms.
2. **Evidence** (`evidence.js`). Per intent and per source: exact refs first through
   `exactVerse`/`exact_ref` (no semantic step at all); otherwise BM25 over that source (scripture
   verses or book/document sentences), focus terms expanded with the concept graph, then re-ranked by
   meaning (bge-small cosine; scripture rows use the precomputed vectors, other sentences are embedded
   in one small batch) when the embedder is available. Each evidence item keeps source id, title,
   ref/page, chunk id and character offsets, and is verified verbatim against the chunk it came from.
   Named sources that return nothing are reported as "not retrieved"; nothing from another book is
   substituted.
3. **Claims** (`claims.js`). Each evidence sentence is read into a small structured claim: content
   stems, polarity and negation scope, modality (command / prohibition / permission / statement),
   quantifier (universal / existential / negative-universal), conditional (if/when ... then),
   cause -> effect (because, therefore, leads to, ...), definition (X is / means / is called Y).
4. **Concept graph** (`graph.js`, built by `symbolic/tools/build_reason_graph.mjs` at index time
   into `symbolic/reason/graph_data.js`). Nodes: content stems seen in at least two places in the
   bundled library. Edges: sentence co-occurrence weighted by PPMI, plus typed edges from claims
   (cause, is-a, opposes). Every edge keeps up to two evidence pointers (source id, chunk, offset)
   that the runtime re-reads and verifies before quoting. Opposites come from the bundled dictionary
   (glosses such as "want of courage", "absence of", "opposite of") and from negating morphology
   (un-/in-/dis-/-less), restricted to words the library uses; built by the same tool. Downloaded and
   imported documents get the same co-occurrence edges computed over their retrieved sentences at
   question time (no index-time graph yet).
5. **Align** (`align.js`). Compares claims across sources (and within one source when asked
   whether it contradicts itself): agreement (same focus, same polarity, overlapping content or
   meaning similarity above a calibrated threshold), tension (shared key term with opposite polarity,
   or prohibition vs command, or a dictionary opposite applied to the same focus), different emphasis
   (on-topic but disjoint content), quantifier contrast (absolute vs qualified), and links (a concept
   shared by evidence from two different domains). Each finding carries the evidence numbers it rests
   on and a strength.
6. **Synthesis** (`synthesize.js`). Writes: a one-line restatement of what was asked (one line per
   intent), **From the sources** (verbatim quotes with citation and Open-in-reader target),
   **Yehsa's analysis** (findings as short sentences, each ending with the evidence numbers, e.g.
   "[1][3]"), and **How sure** (coverage of the requested sources and intents, strength of the
   findings, and any intent that had no evidence: "I found nothing on this in X, so I don't compare
   it"). The analysis may only use words that appear in the cited passages, the question, or the
   fixed connective templates; `checkGrounding()` re-checks this before the answer is returned.

## Where it runs

* `routeAsk` sends a question to `reason` when it names two or more sources with a comparison cue
  (replacing the old one-line interpretation), asks whether sources agree/contradict, asks how two
  concepts relate across the library, or has two or more separate intents. Everything else keeps the
  existing path, so ordinary answers (and `getMappedAction`) are untouched.
* Phone: `src/phone/reason_provider.js` loads the needed sources (scripture index, books, saved
  documents), the question vector and a small batch of sentence vectors, with a time budget, then
  calls the pure `reasonAnswer`. Without the embedder it still answers on the word index (labelled).
* Node: `node eval/reasoning/run_questions.mjs in.jsonl out.json` runs the same code on the box.
* Bench: the About > AI speed test screen runs the reasoning cases too (ordinary vs complex timings).

## Limits (by design)

* Rule-based claim reading under-claims: it will say "different emphasis" rather than invent a
  disagreement. It does not resolve pronouns or long-range negation.
* Agreement is evidence that passages say similar things, not proof the authors meant the same.
  The analysis says so.
* The graph covers the bundled library; downloaded documents only get query-time links.
