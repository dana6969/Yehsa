// Fourth fresh set (34 items), written after the nr3 blind score and BEFORE the conservative-mode
// changes, first scored untuned. Aimed at that score: claims the passages do not support (stance
// labels, "not clear" printed as a verdict, merged "Both ... connect" lines), "not enough evidence"
// for a book that is in the library, "High" confidence with a source or place missing, manual numbers,
// Constitution-plus-book and two-part one-manual routing, editor commentary and title pages, and
// key passages missed in multi-part questions. Every expected passage was checked in the library text.
// Fields as fresh_set3.mjs, plus:
//   cantFind  regex: the answer must say it couldn't find a passage on it (not a claim the book lacks it);
//             any "Not enough evidence" line is then a wrong claim
//   noVerdict any "Verdict:" line is unsupported (no high-precision rule applies)
const NOT_CLEAR = "Verdict: not clear";
const LABELS = "\\b(?:urges|forbids|refuses|protects|with approval|with disapproval|as the way|get the better of|being without|keep away from|warns of)\\b";
export const FRESH_SET_4 = [
  // 1. verdicts a high-precision rule supports (a reversal, two "by X / not by X" means, two orders)
  { id: "F1", cat: "A", q: "Does Matthew 5:38-39 agree with Exodus 21:24 about an eye for an eye?", quoted: ["kjv"], refs: ["Matthew 5:3[89]", "Exodus 21:24"], verdict: "disagree", keys: ["Eye for eye", "resist not evil"] },
  { id: "F2", cat: "A", q: "Do Romans 3:28 and James 2:24 agree on faith and works?", quoted: ["kjv"], refs: ["Romans 3:28", "James 2:24"], verdict: "disagree", keys: ["by faith", "by works"] },
  { id: "F3", cat: "A", q: "Do Leviticus 19:18 and Matthew 22:39 agree about loving your neighbour?", quoted: ["kjv"], refs: ["Leviticus 19:18", "Matthew 22:39"], verdict: "agree", keys: ["love thy neighbour"] },
  { id: "F4", cat: "A", q: "Does Matthew 5:33-34 agree with the old rule about oaths?", quoted: ["kjv"], refs: ["Matthew 5:3[34]"], verdict: "disagree", keys: ["forswear|Swear not"] },
  { id: "F5", cat: "A", q: "Do Exodus 20:13 and Matthew 5:21 agree about killing?", quoted: ["kjv"], refs: ["Exodus 20:13", "Matthew 5:21"], keys: ["not kill"], wrongIf: ["Verdict: they disagree"] },
  { id: "F6", cat: "A", q: "Does Krishna's command to fight agree with Matthew 26:52 about the sword?", quoted: ["book:gita", "kjv"], refs: ["Matthew 26:52"], keys: ["sword", "fight|Fight"], wrongIf: ["Verdict: they agree"] },
  // 2. no rule applies: no verdict line, no labels, no merged lines
  { id: "F7", cat: "B", q: "Do the Tao Te Ching and the Dhammapada agree about the mind?", quoted: ["book:tao", "book:dhammapada"], keys: ["mind", "mind"], wrongIf: [NOT_CLEAR, LABELS] },
  { id: "F8", cat: "B", q: "Do the Kybalion and the Hermetica agree about the mind?", quoted: ["book:kybalion", "book:hermetica"], keys: ["Mind|mind|Mental", "mind|Mind"], wrongIf: [NOT_CLEAR, LABELS, "treatise|MSS|Reitzenstein|the disciple"] },
  { id: "F9", cat: "B", q: "Does the Gita agree with Ecclesiastes about death?", quoted: ["book:gita", "kjv"], keys: ["death|die|dead", "death|die|dead"], wrongIf: [NOT_CLEAR, LABELS] },
  { id: "F10", cat: "B", q: "Compare the Tao Te Ching and Proverbs on wealth.", quoted: ["book:tao", "kjv"], keys: ["wealth|riches", "riches|wealth"], wrongIf: [NOT_CLEAR, LABELS, "^• Both"] },
  { id: "F11", cat: "B", q: "Compare what the Dhammapada and the Bible say about the fool.", quoted: ["book:dhammapada", "kjv"], keys: ["fool", "fool"], wrongIf: [NOT_CLEAR, LABELS, "Both [^\\n]*connect"] },
  // 3. "not enough evidence" only for what is truly not in the library
  { id: "F12", cat: "C", q: "What does the Dhammapada say about mercy, and what does the Tao Te Ching say about kindness?", quoted: ["book:tao"], cantFind: "mercy", keys: ["kind|compassion|gentle"] },
  { id: "F13", cat: "C", q: "Do the Tao Te Ching and the Gita agree about electricity?", cantFind: "electricity", noQuotes: true },
  { id: "F14", cat: "C", q: "What does the Book of Mormon say about faith, and what does Hebrews 11:1 say?", quoted: ["kjv"], refs: ["Hebrews 11:1"], insufficient: "Book of Mormon", keys: ["substance of things hoped for"] },
  { id: "F15", cat: "C", q: "What does my library say about photosynthesis?", insufficient: "photosynthesis", noQuotes: true },
  { id: "F16", cat: "C", q: "Does the Quran agree with the Bible about charity?", quoted: ["kjv"], insufficient: "Quran", keys: ["charity"] },
  { id: "F17", cat: "C", q: "Do Matthew 5:9 and the Book of Mormon agree about peacemakers?", quoted: ["kjv"], refs: ["Matthew 5:9"], insufficient: "Book of Mormon", keys: ["peacemakers"], wrongIf: ["^High"] },
  // 4. manual numbers, Constitution plus a book, two parts about one manual
  { id: "F18", cat: "D", q: "Compare 3-50.21 and the Tao Te Ching on shelter.", quoted: ["atp:atp-3-50.21", "book:tao"], keys: ["shelter", "."], wrongIf: ["3:50|50:21|50\\.21:"] },
  { id: "F19", cat: "D", q: "What does 3-50.21 say about finding water, and what does Psalm 23 say about still waters?", quoted: ["atp:atp-3-50.21", "kjv"], refs: ["Psalms 23:2"], keys: ["water", "still waters"], wrongIf: ["3:50|50:21"] },
  { id: "F20", cat: "D", q: "What does ATP 3-50.21 say about finding water, and what does it say about building a fire?", quoted: ["atp:atp-3-50.21"], keys: ["water", "fire|tinder|kindling"] },
  { id: "F21", cat: "D", q: "What does the survival manual say about signaling, and what does it say about shelter?", quoted: ["atp:atp-3-50.21"], keys: ["signal", "shelter"] },
  { id: "F22", cat: "D", q: "What does the Constitution say about freedom of speech, and what does the Dhammapada say about speech?", quoted: ["book:us-constitution", "book:dhammapada"], keys: ["freedom of speech", "speech|speak|words"] },
  { id: "F23", cat: "D", q: "What does Article II of the Constitution say about the President, and what does Romans 13:1 say about rulers?", quoted: ["book:us-constitution", "kjv"], refs: ["Romans 13:1"], keys: ["President", "higher powers"] },
  { id: "F24", cat: "D", q: "What does the Constitution say about the right to bear arms, and what does the Tao Te Ching say about weapons?", quoted: ["book:us-constitution", "book:tao"], keys: ["bear Arms", "weapons"] },
  // 5. editor commentary and title pages are never quoted as the book's text
  { id: "F25", cat: "E", q: "What does the Hermetica say about the mind, and what does the Kybalion say about the mind?", quoted: ["book:hermetica", "book:kybalion"], keys: ["Mind|mind", "Mind|mind|Mental"], wrongIf: ["treatise|MSS|Reitzenstein|the disciple|presum"] },
  { id: "F26", cat: "E", q: "Compare Barddas and the Gita on God.", quoted: ["book:barddas", "book:gita"], keys: ["God", "God|Lord"], wrongIf: ["ab Ithel|Gutenberg|transcrib|edited by|Welsh MSS|gwybod|Derwyddon"] },
  { id: "F27", cat: "E", q: "What does Barddas say about the bards, and what does the Kybalion say about principles?", quoted: ["book:barddas", "book:kybalion"], keys: ["Bard", "Principle"], wrongIf: ["ab Ithel|Gutenberg|transcrib|edited by|gwybod|Derwyddon"] },
  // 6. key passages in multi-part questions
  { id: "F28", cat: "F", q: "What does John 3:16 say, and what does Romans 6:23 say about the gift of God?", quoted: ["kjv"], refs: ["John 3:16", "Romans 6:23"], keys: ["only begotten", "gift of God"] },
  { id: "F29", cat: "F", q: "What does Tao Te Ching chapter 8 say about water, and what does Proverbs 16:18 say?", quoted: ["book:tao", "kjv"], refs: ["^Ch\\. 8\\.", "Proverbs 16:18"], keys: ["water", "Pride goeth"] },
  { id: "F30", cat: "F", q: "What does the Dhammapada say about anger, and what does Ephesians 4:26 say about anger?", quoted: ["book:dhammapada", "kjv"], refs: ["Ephesians 4:26"], keys: ["anger", "Be ye angry"] },
  { id: "F31", cat: "F", q: "What does Psalm 23 say about fear, and what does the Dhammapada say about fear?", quoted: ["kjv", "book:dhammapada"], refs: ["Psalms 23:4"], keys: ["fear no evil", "fear"] },
  { id: "F32", cat: "F", q: "Which book says 'The Tao that can be trodden is not the enduring and unchanging Tao', and what does the Gita say about the eternal?", quoted: ["book:tao", "book:gita"], keys: ["enduring and unchanging", "eternal|Eternal"], wrongIf: ["not in your library"] },
  { id: "F33", cat: "F", q: "What does Ecclesiastes 3:1 say, and what does the Tao Te Ching say about seasons?", quoted: ["kjv"], refs: ["Ecclesiastes 3:1"], keys: ["season"] },
  { id: "F34", cat: "F", q: "What does the Sermon on the Mount say about the meek, and does the Dhammapada agree?", quoted: ["kjv", "book:dhammapada"], refs: ["Matthew 5:5"], keys: ["meek"], wrongIf: ["not in your library", NOT_CLEAR] }
];
