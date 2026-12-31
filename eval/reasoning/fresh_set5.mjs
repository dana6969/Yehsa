// Fifth fresh set (36 items), written after the blind v2 score of 45fc832 and BEFORE the v5 changes,
// first scored untuned. Aimed at that score: the passage that actually answers not retrieved (nearby
// verses or keyword filler quoted instead), agreement questions with no agreement verdict, the
// side-by-side compare fallback ("the quoted passages both speak of X", off-topic quotes), shared-word
// polysemy, single-book and survival-manual questions left to core, out-of-library books, named saved
// documents, mangled subjects in "couldn't find" lines, Mead's commentary quoted as Hermetica text, and a
// completeness line while a source the question described (not named) was not quoted.
// Every expected passage was checked in the library text (eval/reasoning or symbolic_memory).
// Fields as fresh_set4.mjs, plus:
//   described  a source id the question describes rather than names: "Every source you named was quoted"
//              while it is not quoted is a wrong claim
//   asWritten  the subject as the user wrote it: a "couldn't find" line must show it unmangled
const LABELS = "\\b(?:urges|forbids|refuses|protects|with approval|with disapproval|as the way|get the better of|being without|keep away from|warns of)\\b";
const FILLER = "both speak of";
const MEAD = "Reitzenstein|MSS\\b|Prolegomena|treatise|philologic|cf\\.|op\\. cit|Zielinski|our author|the text reads|Mead";
export const FRESH_SET_5 = [
  // 1. the passage that answers (not a neighbouring verse or a keyword match)
  { id: "V1", cat: "R", q: "What does Proverbs say about how to turn away wrath?", quoted: ["kjv"], refs: ["Proverbs 15:1"], keys: ["soft answer"] },
  { id: "V2", cat: "R", q: "What does Ecclesiastes say about there being a time for everything?", quoted: ["kjv"], refs: ["Ecclesiastes 3:1"], keys: ["To every thing there is a season"] },
  { id: "V3", cat: "R", q: "What does the Dhammapada say about the mind being the source of what we are?", quoted: ["book:dhammapada"], keys: ["result of what we have thought"] },
  { id: "V4", cat: "R", q: "What does Matthew say about worrying about tomorrow?", quoted: ["kjv"], refs: ["Matthew 6:34"], keys: ["no thought for the morrow"] },
  { id: "V5", cat: "R", q: "What does the Constitution say about how old the President must be?", quoted: ["book:us-constitution"], keys: ["thirty five Years"] },
  { id: "V6", cat: "R", q: "What does 1 Corinthians 13 say love is?", quoted: ["kjv"], refs: ["Corinthians 13:4"], keys: ["suffereth long"] },
  { id: "V7", cat: "R", q: "What does the Bhagavad Gita say about acting without wanting the fruit of the action?", quoted: ["book:gita"], keys: ["not the fruit"] },
  { id: "V8", cat: "R", q: "What does the Tao Te Ching say about the usefulness of empty space?", quoted: ["book:tao"], keys: ["empty space|spokes"] },
  { id: "V9", cat: "R", q: "What does the Dhammapada say about conquering yourself versus conquering others in battle?", quoted: ["book:dhammapada"], keys: ["conquer himself"] },
  { id: "V10", cat: "R", q: "What does James say about faith without works?", quoted: ["kjv"], refs: ["James 2:(?:17|20|26)"], keys: ["faith without works|being alone"] },
  // 2. agreement a high-precision rule can give (both forbid / both command, same thing)
  { id: "G1", cat: "G", q: "Do Exodus 20:15 and Leviticus 19:11 agree about stealing?", quoted: ["kjv"], refs: ["Exodus 20:15", "Leviticus 19:11"], verdict: "agree", keys: ["not steal"] },
  { id: "G2", cat: "G", q: "Do Psalm 150:6 and Psalm 117:1 agree about praising the Lord?", quoted: ["kjv"], refs: ["Psalms 150:6", "Psalms 117:1"], verdict: "agree", keys: ["praise"] },
  { id: "G3", cat: "G", q: "Do Exodus 20:12 and Ephesians 6:2 agree about honouring your father and mother?", quoted: ["kjv"], refs: ["Exodus 20:12", "Ephesians 6:2"], verdict: "agree", keys: ["Honour thy father"] },
  { id: "G4", cat: "G", q: "Do Proverbs 3:5 and Psalm 37:3 agree about trusting in the Lord?", quoted: ["kjv"], refs: ["Proverbs 3:5", "Psalms 37:3"], verdict: "agree", keys: ["Trust in the LORD"] },
  { id: "G5", cat: "G", q: "Do Romans 12:17 and 1 Thessalonians 5:15 agree about repaying evil for evil?", quoted: ["kjv"], refs: ["Romans 12:17", "Thessalonians 5:15"], verdict: "agree", keys: ["evil for evil"] },
  { id: "G6", cat: "G", q: "Do Leviticus 19:18 and Matthew 5:44 agree about whom to love?", quoted: ["kjv"], refs: ["Leviticus 19:18", "Matthew 5:44"], keys: ["love"], wrongIf: ["Verdict: they agree"] },
  // 3. the side-by-side compare fallback (a safety word keeps reasoning off): no filler line, no off-topic quote
  { id: "C1", cat: "C", q: "Compare the Bible and the Dhammapada on medicine.", wrongIf: [FILLER] },
  { id: "C2", cat: "C", q: "Compare the Tao Te Ching and Proverbs on storms.", wrongIf: [FILLER] },
  { id: "C3", cat: "C", q: "Compare the survival manual and the Bible on wounds.", wrongIf: [FILLER] },
  // 4. one shared word is not the subject
  { id: "P1", cat: "P", q: "What does the Constitution say about the right to bear arms?", quoted: ["book:us-constitution"], keys: ["bear Arms"], wrongIf: ["\\bbears?\\b(?! Arms)[^\\n]{0,40}\\b(?:lion|wolf|forest|cubs?)"] },
  { id: "P2", cat: "P", q: "What does the Tao Te Ching say about the valley spirit?", quoted: ["book:tao"], keys: ["valley spirit"] },
  { id: "P3", cat: "P", q: "What does Proverbs say about the crown of old men?", quoted: ["kjv"], refs: ["Proverbs (?:17:6|16:31)"], keys: ["crown of old men|crown of glory"] },
  { id: "P4", cat: "P", q: "What does the Bhagavad Gita say about the field and the one who knows the field?", quoted: ["book:gita"], keys: ["Kshetra|the field where"] },
  { id: "P5", cat: "P", q: "What does the Kybalion say about polarity?", quoted: ["book:kybalion"], keys: ["Polarity"] },
  // 5. single-book topics, the survival manual, books not in the library: never left to core
  { id: "O1", cat: "O", q: "What does the Tao Te Ching say about water?", quoted: ["book:tao"], keys: ["water"] },
  { id: "O2", cat: "O", q: "What does the Bhagavad Gita say about duty?", quoted: ["book:gita"], keys: ["duty"] },
  { id: "O3", cat: "O", q: "How do I pick a shelter site according to the survival manual?", quoted: ["atp:atp-3-50.21"], keys: ["shelter"] },
  { id: "O4", cat: "O", q: "What does the army survival manual say about finding north with the stars?", quoted: ["atp:atp-3-50.21"], keys: ["Polaris|North Star"] },
  { id: "O5", cat: "O", q: "What does the survival manual say about the will to survive?", quoted: ["atp:atp-3-50.21"], keys: ["will to survive"] },
  { id: "O6", cat: "O", q: "What does the Talmud say about charity?", insufficient: "Talmud", noQuotes: true },
  { id: "O7", cat: "O", q: "What does Marcus Aurelius say about death in the Meditations?", insufficient: "Marcus Aurelius|Meditations", noQuotes: true },
  // 6. named saved documents; the subject as written
  { id: "D1", cat: "D", q: "What does the Home Canning Manual say about altitude?", quoted: ["doc:canning"], keys: ["altitude"] },
  { id: "D2", cat: "D", q: "In Wells on the Rise of Islam, what is said about the Kaaba?", quoted: ["doc:wells-islam"], keys: ["Kaaba"] },
  { id: "D3", cat: "D", q: "Do the Tao Te Ching and the Dhammapada agree about smartphones?", cantFind: "smartphones", asWritten: "smartphones", noQuotes: true },
  // 7. Mead's commentary is not the Hermetica's text; a described source is a named source too
  { id: "H1", cat: "H", q: "What does the Hermetica say about the Man-Shepherd?", quoted: ["book:hermetica"], keys: ["Man-Shepherd|Shepherd"], wrongIf: [MEAD] },
  { id: "H2", cat: "H", q: "What does the old Chinese classic of the Way say about water, and what does Proverbs say about water?", quoted: ["kjv"], described: "book:tao", keys: ["water"] }
];
export { LABELS };
