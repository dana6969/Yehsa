# Educational lesson import

Yehsa can import a lesson as JSON or JSONL. The import feeds the relational layer and the learning store. It does not build a question-to-answer table. Conversational examples and exercise prompts are stored in their own categories and are not returned as answers.

Nothing in the import calls the network.

## File

- One JSON object, or a JSON array of objects, or JSONL (one object per line).
- Unknown relation names are skipped and reported. A lesson with no `concept` is skipped.

## Schema

```json
{
  "concept": "frost",
  "definition": "Frost is ice that forms on a surface when water vapor freezes.",
  "principles": ["Frost requires a surface at or below freezing."],
  "relationships": [
    {
      "rel": "REQUIRES",
      "from": "frost",
      "to": "a freezing surface",
      "evidence": "Frost forms when the surface is at or below freezing."
    }
  ],
  "supportingEvidence": [
    { "text": "Ice crystals on a surface below freezing are frost.", "source": "Field note" }
  ],
  "counterexamples": ["Dew on a warm morning is not frost."],
  "misconceptions": ["Frost falling from the sky as snow."],
  "exercises": [
    {
      "prompt": "The tent is below freezing and damp air meets it. What follows?",
      "expected": ["frost can form"],
      "alternatives": ["the tent may only be wet if the air is not damp"]
    }
  ],
  "conversationalExamples": [
    { "user": "What is 2 plus 2?", "notes": "Not an answer key." }
  ],
  "provenance": { "title": "Field note", "author": "", "locator": "note:frost" }
}
```

`rel` is one of: `IS_A`, `PART_OF`, `CAUSES`, `REQUIRES`, `CONTRADICTS`, `SUPPORTS`, `PRECEDES`, `IMPLIES`, `RESEMBLES`, `DIFFERS_FROM`, `DEPENDS_ON`.

A relationship is stored as **verified** only when `provenance.title` is an exact normalized match for a bundled book or manual (or another title the device already has) and the relationship has `evidence`, or when the owner taps Mark verified. A title that only contains that name is not enough. Otherwise the lesson stays **imported** and the edge stays **unresolved**. Inferred edges (symmetry, multi-hop `IS_A` / `PART_OF` / `DEPENDS_ON` / `PRECEDES`, misconception contrasts) are marked `inferred` and keep the ids they were derived from. A chain of `CAUSES` is not stored as a new verified cause.

## What is not an answer

- `conversationalExamples` are category `example`.
- `exercises` are category `exercise`.
- Retrieval for a normal question skips both.

## Where it lives

Settings → Intelligence & Learning → Conversational memory. Paste JSON/JSONL or pick a file on the phone. The same `loadLessons` function is what the screen calls.

A large file can be applied in slices: `loadLessons(text, state, { start, maxItems })` returns `next` and `done`.
