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
4. **Concept graph** (`graph.js`, data in `graph_data.js`, built by
   `symbolic/tools/build_reason_graph.mjs`). Nodes: content stems used in >= 3 units of the bundled
   library (spiritual-index verses, plain-book, manual and field-note sentences); 13,017 nodes from
   53,274 units. Edges: sentence co-occurrence scored by positive PMI, plus 548 typed cause edges read by
   `claims.js`, 128 opposite pairs and 6,154 synonym sets from the bundled Webster glosses (full
   "Syn." lines, "want of", "freedom from", stated word families such as "quality or state of being X"),
   kept only when both words are in the library. The graph is only used to *find* evidence
   (synonym expansion, weight 0.6 of the word itself) and to propose bridges; it is never quoted and
   never stated as a fact. Downloaded documents get query-time links (`linkThrough` in `reason.js`: a
   third word shared by an A-side and a B-side quote). Regenerate after a library change with
   `node symbolic/tools/build_reason_graph.mjs` (deterministic; records the spiritual-index sha).
5. **Align** (`align.js`). Reads pairs of quotes, never whole books:
   * *together / stated link*: one sentence names both concepts ("The fear of the LORD is the beginning
     of wisdom"), with a negation flag when one of them is negated ("no fear in love");
   * *cause*: only when each concept sits wholly on one side of the cue (`X leads to Y`, `when X ... then
     Y`, `by X cometh Y`), and the displayed clips must contain the focus;
   * *agreement*: overlapping content or bge cosine >= 0.8, or both sources getting the better of a thing
     (overcome / master / leave) or both being without it; a judgement (praise / blame words in a
     3-word window) only counts when it is about the word itself and the source is consistent (a source
     that praises "right action" and blames "vain action" gets no single verdict);
   * *tension*: opposite judgements, one side negating the focus and the other not, or a prohibition
     that governs the focus against a command; questions never count;
   * *emphasis*: the strongest library-graph neighbours of the focus in each side's quotes, every word
     tied to the quote it came from;
   * *no verdict*: both sides on the subject but nothing above holds; *gap*: a named source with no
     passage on it.
   Negation is clause-local with a one-content-word budget; a second negation in the same clause
   ("No man shall 'scape from act By shunning action") makes it unsure, so it is not used.
6. **Synthesis** (`synthesize.js`). Writes a restatement of what was asked, **From the sources**
   (verbatim quotes, numbered, with title, place and an Open-in-reader target), **Yehsa's analysis (my
   reading of the numbered quotes, not a verdict any text states)** and **How sure**. Each analysis
   sentence comes from a fixed template filled only with words from the cited quotes, and ends with the
   numbers it rests on. `ungrounded()` re-checks every sentence against the template vocabulary plus the
   text of the quotes it cites; a sentence with any other word is dropped (counted in `dropped`, logged
   with `REASON_DEBUG=1`). With no passage at all the analysis says "Not enough evidence ...".

## Where it runs

* `routeAsk` (`symbolic/reasoning/ask_route.js`): section -> compare (now carries a reasoning plan) ->
  reason when two or more sources are named -> book -> named document -> synthesis -> relation ->
  reason (multi-intent / across-the-library questions). Medical, emergency, dose, plant, weather and
  calculator questions are never planned; exact references (`John 3:16`, `Tao Te Ching chapter 8`)
  keep the exact_ref path; a single named source keeps its book path. `getMappedAction` is untouched.
* Phone: `src/phone/reason_provider.js` builds the library (scripture index, bundled books, saved
  documents, field notes), embeds the question and the candidate sentences within a budget (vectors are
  skipped after 1.2 s; the whole call has 2.5 s), then calls `runReasoning` (`symbolic/reason/run.js`),
  the same function the box uses. `YehsaApp.js` shows the answer with the quotes in the library-passages
  card ("From the sources, quoted as written", numbered) and the analysis as the message text. If the
  reasoner has no answer it falls back to the old compare card, or to the ordinary answer.
* Bench: About & Transparency > AI speed test runs the 14 reasoning cases (`symbolic/reason/bench_reason.js`)
  after the core cases, cold then warm, and adds them to the copied report.

## Commands (box, x86 node; not phone numbers)

* Any questions: `node eval/reasoning/run_questions.mjs questions.jsonl out.json` (one `{"q": "..."}`
  per line; other fields are copied through; `--words-only` turns the model off). Output: route,
  answer text, intents, quotes, citations (chunk id, offsets, verified), analysis, confidence, gaps,
  dropped sentences, universal-check problems and per-stage ms.
* Dev set: `node eval/reasoning/dev_run.mjs [out.json]` (38 questions in `eval/reasoning/dev_set.mjs`,
  written for development; exit 1 on any wrong item).
* Bench: `node eval/reasoning/bench_box.mjs out.json`.
* Unit tests: `test_native_reason.mjs` (in `npm test`).

## Results (box, Intel Xeon x86, node 24, bge-small int8 through onnxruntime-node)

* Dev set: 38/38 pass, 0 wrong, 0 analysis sentences dropped by the grounding check; reasoned answers
  p50 82 ms, p90 422 ms. A pass means: the right route, every named source quoted or reported missing,
  low confidence where the library has nothing, quotes verified verbatim, every [n] in range and every
  analysis word grounded in its cited quote. It does not grade whether a reading is wise; the outputs
  were read by hand and the wrong readings found that way were fixed in general code (see the PR).
* Bench, cold pass: ordinary p50 37 ms, p90 1,657 ms (first call loads the core model), 3/6 under 100 ms;
  complex p50 108 ms, p90 1,295 ms, 8/8 under 2 s. Warm pass (same questions, vectors cached): ordinary
  p50 14 ms, p90 698 ms (the existing core takes ~0.7 s on "What does the Tao Te Ching say about
  water?"), complex p50 23 ms, p90 222 ms. Phone numbers come from the in-app speed test.

## Limits (known)

* Rule-based claim reading under-claims: it says "different emphasis" or "neither clearly agree nor
  clearly disagree" rather than invent a disagreement. No pronoun resolution, no long-range negation,
  no irony; archaic "verb not" is ignored on purpose.
* Agreement is evidence that passages use similar language, not that the authors meant the same; the
  How sure line says so.
* Emphasis words are chosen by graph strength and can be dull (place names, "chapter").
* Sources are read through retrieval, so "nothing found" means "nothing in the passages I retrieved",
  and the answer says that rather than claiming the book is silent.
* The graph covers the bundled library; downloaded documents only get query-time links.
