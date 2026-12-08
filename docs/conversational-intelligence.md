# Conversational intelligence (no cloud model)

Yehsa's Ask path stays the one already shipped. `getMappedAction` does not import this layer. `symbolic/ask.js` does not import it. A plain question is passed through unchanged, so the frozen 411, the field notes, and the function router keep their answers.

The new code is `symbolic/converse/`. The phone calls `prepareTurn` at the start of `runAsk`. It answers only when the turn is about the conversation, a stored relation, a correction, or Yehsa's own recorded state. Otherwise it returns `pass`, or `rewrite` when a word like "that" has one clear referent and the existing Ask path should hear the rewritten question.

## 1. Context

`context.js` keeps two stores:

- **Session** (temporary): subject, subject stack, last turns (bounded), entities, unresolved questions, conclusions, preferences.
- **Archive** (indexed): a token index of past snippets, capped. A query returns a few scored hits, not the transcript.

"that", "it", "the other one", "what we discussed", and a bare "why?" resolve against the session. Two things of the same kind in the previous turn make "it" a clarification instead of a guess. "the other one" is the one that is not the focus.

Neural vectors are read from the existing vector cache when a vector is already there. This layer does not load the embedder.

Both stores are serialized on the phone (`yehsa.converse.v1`). The session is not written into verified knowledge.

## 2. Intent

`intent.js` labels explicit questions, implied questions, statements, clarification, challenges, corrections, hypotheticals, emotion (via the existing `readEmotion`), figurative idioms, direction changes, and requests to run a function. A function request and a normal question are returned as `pass` so `runAsk` and `ASK_FUNCTIONS` still do the work.

Clarification is asked when two readings would not get the same answer, or when a pronoun has two live referents. It is not asked for every short question.

Intent itself is symbolic. Prototype vectors are not scored here, because scoring them would load the meaning model on the turn.

## 3. Relations

`relations.js` stores entities and the relations `IS_A`, `PART_OF`, `CAUSES`, `REQUIRES`, `CONTRADICTS`, `SUPPORTS`, `PRECEDES`, `IMPLIES`, `RESEMBLES`, `DIFFERS_FROM`, `DEPENDS_ON`.

Verified edges require provenance. Multi-hop walks are bounded by depth and time, and a repeated node stops that branch as a cycle. `IS_A`, `PART_OF`, `DEPENDS_ON`, and `PRECEDES` may add an **inferred** transitive edge. `CAUSES` is not stored across hops: a chain is described as a chain. `SUPPORTS` is not reported as a cause.

This layer does not mine the bundled books into relations. The existing concept graph in `symbolic/reason/` still belongs to cross-book reasoning and is not copied in as fact.

## 4. Pipeline

On a turn this layer handles, the order is: interpret, resolve references, find stored concepts, read relations or memory, check contradictions and alternatives, estimate whether the evidence is enough, compose, then `reflect.js`.

Deduction is the syllogism reader (`reason.js`): premises the user just typed stay hypothetical. Induction counts repeated token pairs and, only when asked, reports a hypothesis with the count. Abduction and analogy are not given a free pass to fact: a cause list would be hypotheses, and a resemblance is not copied as a property. Comparison of two books is rewritten into the existing `compareQuestion` path. A conditional or a clashing pair ("every metal conducts, and this metal does not") does not pick a winner.

Limits live in `limits.js`: depth 4, 4 hops, 2 reflection passes, 40 ms, and caps on turns, archive, records, and edges. `timeMs: 0` stops before the work and says the limit was reached.

Plain questions do not run this pipeline. That is deliberate: their answers stay the production answers.

## 5. Composition

`compose.js` builds a sentence from a claim's subject, verb, complement, number, and status. Verified claims can carry a source line. Inferred, hypothetical, user, and hypothesis claims get a status sentence from that status, not from the question text. The same opening is not repeated. Concise and detailed modes follow the stored preference.

Core Ask text, when the turn passes through, is still the note or calculation the app already produced. This layer does not paraphrase those facts.

## 6. Awareness

The session tracks the subject stack ("back to knots"), unresolved clarifications, and conclusions already spoken. A challenge restates the previous conclusion's stored status. "Never mind" clears the unresolved list. A new question replaces the subject only when it names one.

## 7. Self-knowledge

`capabilities.js` builds a registry from `ASK_FUNCTIONS` plus the snapshot the phone passes: bundled model file name, whether a provider is enabled, location consent, permission toggles, look-up switch, tasks, and errors. Empty fields stay "not recorded".

"What can you do" / "who are you" still use the existing capability summary. "Are you conscious?", "what functions can you run?", "did you send that?", and "are you online?" are answered from the registry. The registry has no consciousness and no emotion. The reply says so.

## 8. Learning

`learn.js` is OBSERVE → INTERPRET → VERIFY → ASSOCIATE → STORE → RETRIEVE → REEVALUATE.

Categories: `verified`, `user`, `preference`, `hypothesis`, `unresolved`, plus `exercise` and `example` which retrieval skips. A user statement is never promoted to verified by itself. A verified lesson requires provenance. Corrections push a revision and, if they touch a verified record, demote it to user. Delete keeps a tombstone. Rollback restores the previous revision and keeps the replaced text in the history.

The owner screen is Settings → Intelligence & Learning → Conversational memory. It lists category, confidence, provenance, time, and revision count, and it can correct, delete, roll back, and import a lesson. Buttons use the shared 48dp Action control.

On the phone the blob is `AsyncStorage` key `yehsa.converse.v1`. In Node, `fileMemory(dir)` writes `converse.json`. Both survive a process restart. No network.

## 9. Reflection

`reflect.js` checks: was the turn understood, are verified claims sourced, is context missing, is there a contradiction, does the reply touch the question, and are inferences labeled. Passes stop at the configured limit. The stored metadata is the stage list and the pass count. "How did you get that?" prints that record, or says none is stored. It does not write a reasoning story.

Stage timestamps are coarse (the compose step's elapsed time). They are measured, not filled in.

## 10. Lessons

See `docs/educational-import.md`.

## 11. Performance

The pass path is a few regexes plus an index insert for the turn. Relation walks and reflection run only when the turn is one this layer handles. The meaning model, the network, the camera, and `getMappedAction` stay out of it.

## 12. What was checked

`eval/converse/dev_suite.mjs` is a development suite. It is not the frozen 411 and not a secret holdout. `node eval/converse/run_dev.mjs` prints pass/fail by category, elapsed time, CPU milliseconds per case, and heap. `npm test` includes `test_converse_r19.mjs`, which requires every category to pass.

Reproduce:

```bash
node eval/converse/run_dev.mjs
node --test --test-concurrency=1 test_converse_r19.mjs
node eval/hotpath.mjs /tmp/yehsa-hotpath.json
```
