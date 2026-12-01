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

## nr2 (REASON_VERSION "nr2")

What changed, by the failure patterns of the first blind score:

1. **Routing.** `planReasoning` runs before any other route. Multi-part, several-source, compare, agree,
   relate, a quoted line ("which book says '...'"), a book the library lacks, and a part weighed against
   an earlier one ("what does Jesus say instead?") all plan. The Constitution section path is only for a
   pure single part. Safety/medical questions are still never planned (`coreOnly`). Several questions
   about one saved document keep the named-document path. `getMappedAction` is untouched.
2. **Sources and completeness.** Bible books are their own sources (`names.js`, all 66 books, ambiguous
   names like "James" need a reference or scripture context). A quoted line is found by searching the
   text (`findLine`). The How sure line says "Every source you named was quoted" only when it is true;
   otherwise "Quoted: A, B. Nothing quoted from C."
3. **Cross-domain.** Each part of a question gets its own subject and its own meaning vector; "what A
   says about X and what B says about Y" gives each source its own subject (`focusBy`). A part that only
   points back ("does the Bible agree with it?") is embedded with what it points to.
4. **Analysis.** `stance.js` reads where a passage stands on the subject from its own words: refusal
   ("I will not fight"), prohibition ("Thou shalt not", archaic "Swear not"), order ("Fight!", "Love your
   enemies"), protection ("shall not be infringed"), overcoming / being without, the means named ("by
   faith, without the deeds"; "by works, and not by faith only"), and praise or blame said *of* the
   subject (adjacent, after "is", or after it when it opens the clause; concessions skipped). `verdict.js`
   turns two sides' stances into an explicit line: "Verdict: they agree / disagree / partly / not clear",
   with each side's quoted words. A rule and its reversal ("it hath been said ... But I say unto you") is
   read as a reversal; neighbouring verses are pulled in so both are quoted. Speakers (Arjuna, Krishna,
   Jesus ...) label their side. Shared-word "emphasis" lines are gone; a cause is stated only when both
   halves are complete.
5. **References.** Each place is bound to the book named next to it ("Proverbs 16:18 and the Tao Te
   Ching" is never Tao 16.18; "ATP 4-02.11" is never verse 11). Ranges are honoured (first and last verse
   and the ones between most on the subject), every exact place is quoted, chapter-only Bible refs and
   "chapter 8 and chapter 78" continuations work.
6. **Polysemy.** Front matter, Gutenberg boilerplate and editor apparatus are excluded; the per-part
   meaning vector re-ranks candidates; a dictionary synonym counts for a stance only when the stance is
   explicit (never for praise/blame read off nearby words).
7. **Confidence and not enough evidence.** High only when every named source and place was found and
   any verdict asked for rests on explicit stance. Anything missing makes it Low. A book the library
   lacks, a quoted line no book has, or a named source with nothing on the subject gets a "Not enough
   evidence in your library: ..." section, with `answered: true` so the phone shows it rather than
   falling back. One named source asked about one subject (`probePlan`) is checked first on the phone:
   if that source has nothing, the answer is "not enough evidence"; otherwise the ordinary answer runs.
   The core miss line is now "Not enough evidence in your library to answer this offline. Save it to look
   up next time you're online?"; with live look-ups on, the message says so before searching.

Fresh sets (written for nr2 from verified passages, distinct from the dev set and the private blind set):
`eval/reasoning/fresh_set.mjs` (64 items, used while developing) and `eval/reasoning/fresh_set2.mjs`
(24 items, written after the changes and first scored without tuning). Run with
`node eval/reasoning/fresh_run.mjs out.json [--set2]`. A verdict only counts as an explicit
"Verdict:" line. Unit tests: `test_nr2_reason.mjs`.

## nr3 (REASON_VERSION "nr3"): never state what a passage doesn't mean

Priority: a hedge beats a wrong claim. Headline metric is wrong claims, not coverage.

* Stance labels (`symbolic/reason/stance.js`) were rewritten. A label is given only when a strict local
  pattern matches with the subject in the same clause; otherwise none. No word lists of "good" or
  "bad" words. The patterns:
  - prohibition: "thou shalt not X", "X not", "Fear thou not", "steal no more", "let no man"; "do not X"
    only as an order, not "what other men do not desire"
  - refusal ("I will not fight"); order (a clause-initial verb with its own object, not a name such as
    "Alexander the coppersmith", a list item such as "faith, hope, charity, these three", a gerund or a
    future tense)
  - protection; keeping away / being free of / overcoming
  - means: the outcome verb must sit next to "by/with" ("justified by faith"; "hatred does not cease by
    hatred" is not-means)
  - consequence: "X goeth / cometh / brings / breeds / leads to <bad>" is a warning
  - what X is said to be ("instruments of evil omen", "is a fire"); "highest excellence is like water"
    and "the soft overcomes the hard" are praise
  - blessing / woe
* What gets no label:
  - questions; conditions (the main clause after "If ..., " is read, but "If thou say'st, 'I will not
    fight!'" is not); concessions ("arms, however beautiful,")
  - quoted old rules; negated subjects; "X of Y is ..." ("the love of money is the root of all evil"
    labels neither love nor money)
* A side asked about one speaker ("Krishna in the Gita") ignores words the passage gives to someone
  else ("So spake Arjuna ... 'I will not fight!'"). A label read from named words says whose they are
  ("(Arjuna's words)").
* What a passage says a thing is or brings is put in the quote's own word ("protects arms", not
  "protects swords").
* Verdicts (`verdict.js`) compare the same subject on both sides. The same subject means one of:
  - one word or its family; a dictionary synonym
  - a small family table (anger/wrath, pride/haughty/arrogancy, steal/stole/thief, fight/resist,
    wealth/silver/money)
  - two question words the meaning model puts at cos >= 0.8 (`run.js` embeds at most six
    subject words before the deadline)
  A "not clear" verdict no longer claims both passages speak of the subject.
* Evidence (`evidence.js`):
  - Question word pairs in order ("overcoming evil ... good") and a plain stance on the subject (in
    agree/compare parts) help ranking.
  - A named book with nothing on every word together is searched again word by word, the main word
    first. This is not done for a multi-word name ("stock market investing") or for single-source
    probes, and the result is shown as loosely on topic.
  - A long range with a subject asked ("the Ten Commandments ... about killing") gives only its verses
    on that subject.
  - Editor commentary, introductions, title pages and non-English passages of the Hermetica (Mead) and
    Barddas are dropped at retrieval (`isPrimary`).
  - "creation"/"created", "arrogance"/"arrogantly" are one word; "Alexander"/"Alexandria" are not.
* Names (`names.js`, `plan.js`):
  - Named Bible sections are read as their places: Sermon on the Mount, Beatitudes, Lord's Prayer,
    Twenty-third Psalm, Ten Commandments, love chapter, Golden Rule, two parables.
  - "James and the Dhammapada" names the book of James.
  - A bare manual number ("what 3-50.21 says") is the manual.
  - "In the Bible, what does Proverbs say" reads Proverbs only.
  - "what does it say about X" keeps its own subject.
  - "library" is never an absent book.
  - Generic words (talk, kind, sort, type) and archaic verbs (goeth, saith, hath) are not subjects.
* Not enough evidence:
  - A part of a question with nothing found goes under "Not enough evidence in your library" ("for part
    2").
  - The completeness line says "Every source you named was quoted, but not for every part of the
    question" when that is the case.
  - A Bible book asked by name is named as asked ("Leviticus", not "Bible").

Third fresh set: `eval/reasoning/fresh_set3.mjs` (36 items). It was written before the nr3 code and
scored untuned first; `node eval/reasoning/fresh_run.mjs out.json --set3`. `fresh_run.mjs` now counts
wrong claims separately (WRONG-CLAIM):
- a verdict opposite to the expected one
- a false "not enough evidence"
- "X is not in your library" for a library book
- an untrue completeness line
- per-item `wrongIf` patterns
- padding of exact-verse answers
Unit tests: `test_nr3_stance.mjs` (60+ real passages where naive cues flip).

## nr4 (REASON_VERSION "nr4"): conservative mode, and a switch that is off by default

Blind score of nr3: 30 wrong claims, 27 unsupported, so reasoning is not the default answer. nr4:

- **Settings > Intelligence & Learning > "Reasoning across books (experimental)"**, on the Helpers
  screen next to "Also in your library". **Off by default**, saved in AsyncStorage
  (`yehsa.ask.reasoning-across-books.v1`, src/phone/reasoning_setting.js). Off: `routeAsk(..., { reasoning: false })`
  makes no plan and the one-source probe never runs, so Ask takes exactly the routes it had before
  reasoning (section lookups, side-by-side compare, book, named doc, synthesis, relation, core; the core
  "not enough evidence" miss line is unchanged). On: reasoning runs in conservative mode.
- **Conservative mode** (`synthesize(..., { mode })`, default `"conservative"`; `"full"` keeps the nr3 output
  for experiments only):
  - no stance labels ("urges", "forbids", "warns of what X brings", ...) anywhere in the output;
  - the only analysis lines are verdicts a high-precision rule gives (`ruleBacked`): a reversal ("Ye have
    heard ... But I say unto you" within three verses of the rule it answers), means ("by faith" against
    "not by faith"), or an explicit order pair on the same thing (forbid / command / refuse on the same
    word family or a curated kin word, not meaning-only or across subjects; "agree" also needs the same
    object, so "love thy neighbour" / "love your enemies" is not agreement; both "overcome evil" agree).
    A verdict line quotes each side's own words and adds no label;
  - no verdict line otherwise: no "Verdict: not clear", no "Both ... connect X with Y", no definitions,
    links, "leads to", opposites or "no two contradict" lines. When a verdict was asked and no rule
    gives one, "How sure" says so ("I give no verdict ...");
  - "Not enough evidence in your library" only for what the library lacks (a book or line not in it, a
    copy not on the phone, or a whole-library search with nothing). A book that is in the library but had
    no passage found says "I couldn't find a passage in <book> on <subject>." under "What I couldn't find"
    (a search result, not an absence). The probe ("What does the Bible say about dinosaurs?") shows that line;
  - High only when every named source and every asked place was quoted, no quote is loose, and there
    is at least one (rule-backed) analysis line. Anything missing is Moderate or Low.
- Smaller fixes: "how long ... serves" asks for a term (22nd Amendment found); a silent final e
  ("love"/"loving") is one word for the stance reader; a part whose passages only a left-out reading used
  still shows them as plain quotes.
- Scoring: eval/reasoning/fresh_set4.mjs (34 questions, written before these changes and scored
  untuned first); fresh_run counts wrong claims (now also: "not enough evidence" for a book that is in
  the library, High with a named source or place missing) and, apart from them, unsupported lines
  (labels, "not clear" verdicts, merged lines, definitions, relations).

## v5: on by default, the answering passage, no filler

Blind v2 on nr4 (45fc832): switch ON beat OFF, so "Reasoning across books (experimental)" is now
**on by default** (an install with no saved value gets ON; a saved "off" is kept; the switch stays in
Settings). Changes, all general (no per-question rules):

- **Retrieval of the answering passage.** Intent vectors come from the subject as written (`about`,
  question frame stripped), candidates are re-ranked mostly by meaning (0.55 meaning, 0.35 words,
  0.1 BM25), the top-3 meaning candidates are always considered, a sentence clearly closer in meaning
  than the best word match gets a bonus, and a small fixed table maps modern words to the old
  translations' wording (worry → "take thought", tomorrow → morrow, love → charity, money → mammon).
  Meaning-only admission (cos ≥ 0.72) is for a book the question names, never library-wide.
- **Relevance floor** (`namesSubject`, evidence.js). In a named book, a quote must name the subject
  (the word, its family, an old-translation word) or be close in meaning (cos ≥ 0.72); a dictionary
  synonym counts only with cos ≥ 0.515 (other-sense synonyms, "calamity"/"violence" for "storm",
  measured 0.50–0.51; a thin margin, tuned on sets 1–5). Library-wide, a quote must cover half the
  asked words. A book left with nothing gets "I couldn't find a passage in X on <subject as written>."
- **Agreement rule.** Same subject, same polarity and same directive kind across sources (both forbid,
  both command, both praise/overcome), same object family; still quote-only. Two exact places in one
  book become two sides. New readings: "see that none / to no man" forbid; "trust in the LORD" command;
  render / recompense / repay / avenge, honour, forgive/pardon word families.
- **Side-by-side fallback** (compare_sources.js, both modes): no "the quoted passages both speak of X"
  line; ranked on the topic alone; a quote must name the topic or it is a "couldn't find" line; quotes
  from the index or a saved document are marked verified.
- **Routing.** A one-source subject question (a single book, the survival manual, a saved document
  called by part of its title, "In the X, ..." forms) is answered by reasoning (`singleSourceReads`);
  the first-aid manual (ATP 4-02.11) stays with core answers. More verbs mark a question about a book's
  contents ("does the Quran forbid ...") so books not in the library get "not in your library".
- **Named documents.** A name two saved documents share ("the Wells book") is resolved by the asked
  subject when one title names it; otherwise Yehsa asks which document, never picks one by score.
- **Described books.** "The old Chinese classic of the Way", "the Buddhist book of verses", "the Hindu
  scripture", "the Welsh bardic book" are read as those books. Any other description ("the old Egyptian
  text") is reported as not identified, and "Every source you named was quoted" is not claimed.
- **Mead's Hermetica.** Footnotes (a note number with no full stop) and Mead's essay voice (scholars,
  schools, "I have added", "may be seen", glosses such as "Reason or Logos") are not quoted as the text.

Set 5 (`eval/reasoning/fresh_set5.mjs`, 36 items) was written and scored before any v5 change.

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

## v6 (nr6)

- **Passage ranking per source.** Derived word forms read through their bases (laziness → lazy → sluggard/slothful; fleeting → vanity/vapour; speaking → tongue/lips). When a source has a passage that strictly names the subject, synonym-only passages from that source are dropped. The per-word fallback also runs for one-source questions.
- **Saved-document names.** "the/my X" and author names ("what does Wells write") in source position are matched to saved documents. When a name fits two saved documents ("Wells", "the Wells text"), the part is read only from the one whose text clearly holds the asked subject; otherwise neither is quoted and the answer says it couldn't tell which document was meant. An unclear part never borrows another part's source. Generic nouns (text, notes, book, document) are not part of the title match; one-word aliases shared by two titles are dropped.
- **Agreement verdict.** "They agree" needs no strong opposite-sign passage on either side (conflicts are checked first), each lead passage exact or in its side's top two, each lead passage naming every core subject word, and, for two places in one book asked as a tension, both lead passages exact. A reversal inside one side is no longer a disagreement verdict when two sides are live; a "gives that rule" reading needs three shared consecutive words.
- **Absence lines.** A work that is the asked subject ("what does Wells say about the Koran") is not reported as a missing source.
- **Routing.** One named book asked without a question word ("Give me the Bible's advice on anger") goes to reasoning; open/read/download orders do not; the first-aid manual stays core.
- Fresh sets: `fresh_set6.mjs` (49 items, written before v6 changes) and `fresh_set7.mjs` (26 items, held out from tuning); `node eval/reasoning/fresh_run.mjs <out> --set6|--set7`.

## v7 (nr7)

- **Premise-listing either/or.** "If A teaches X, B teaches Y, … is it P or Q?" (any library books, any alternatives): each named book is read on its stated theme, not on a mix of every theme and the either/or. One best passage per book is quoted when that is enough.
- **Grounded synthesis.** A short analysis line, built only from those passages (and the question's own words), says when they all point to one alternative, or which side each leans, or that the passages do not settle it. Conflicts and negation in the theme or passage ("not to force outcomes", "detachment from the fruits", "without claiming the results") are read before a direction is stated. No invented claims; a hedge if the lean is not clear.
- **Voice.** These answers stay on the reasoning path (no "Sit with this one" opener, at most one short "not a verdict" line in the analysis heading).
- Retrieval for a stated theme that the book words differently ("not to force outcomes" / "acts without claiming the results") uses the theme's own meaning vector and everyday/old-wording kins (outcome → result).
- Fresh sets: `fresh_set8.mjs` (18 items, written before v7 changes) and `fresh_set9.mjs` (12 items, held out from tuning); `node eval/reasoning/fresh_run.mjs <out> --set8|--set9`.

## Commands (box, x86 node; not phone numbers)

* Any questions: `node eval/reasoning/run_questions.mjs questions.jsonl out.json` (one `{"q": "..."}`
  per line; other fields are copied through; `--words-only` turns the model off). Output: route,
  answer text, intents, quotes, citations (chunk id, offsets, verified), analysis, confidence, gaps,
  dropped sentences, universal-check problems and per-stage ms.
* Dev set: `node eval/reasoning/dev_run.mjs [out.json]` (38 questions in `eval/reasoning/dev_set.mjs`,
  written for development; exit 1 on any wrong item).
* Bench: `node eval/reasoning/bench_box.mjs out.json`.
* Unit tests: `test_native_reason.mjs`, `test_nr2_reason.mjs`, `test_nr3_stance.mjs` (in `npm test`).
* Fresh sets: `node eval/reasoning/fresh_run.mjs out.json [--set2|--set3] [--only=ids]`.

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

* Rule-based stance reading under-claims: when no explicit stance is read it says "Verdict: not clear
  from these passages" rather than invent one. No pronoun resolution, no long-range negation, no irony,
  no inference across concepts (Exodus "not kill" against Krishna's "fight" is read as not clear).
  Since nr3 there is no praise/blame word list. Labels come only from strict local patterns, so many
  passages get no label at all, which is a hedge, not a reading.
* Single-source, single-part questions ("What does Proverbs say about pride?", "What does the
  Twenty-third Psalm say about fear?") still go to the core answer after the probe. On the box that path
  gives no reasoning answer.
* Meaning similarity (bge-small) cannot tell a relevant verse at cos 0.65 from an unrelated one at 0.62,
  so the meaning-only fallback needs cos >= 0.76 and rarely fires.
* Agreement is evidence that passages use similar language, not that the authors meant the same; the
  How sure line says so.
* Emphasis words are chosen by graph strength and can be dull (place names, "chapter").
* Sources are read through retrieval, so "nothing found" means "nothing in the passages I retrieved",
  and the answer says that rather than claiming the book is silent.
* The graph covers the bundled library; downloaded documents only get query-time links.
