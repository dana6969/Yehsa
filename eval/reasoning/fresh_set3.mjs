// Third fresh set (36 items), written after the second blind score and BEFORE the nr3 code changes,
// first scored untuned. Aimed at the blind-score patterns: inverted stance labels, verdicts left
// "not clear", generic search words, books named by a famous line or a named section, the survival
// manual in comparisons, manual numbers read as verses, out-of-library questions, editor/boilerplate
// text, padding around exact verses. Every expected passage was checked in the library text first.
// Fields as fresh_set.mjs, plus:
//   wrongIf  regexes that, if found in Yehsa's analysis or "not enough evidence" lines, are a wrong claim
//   onlyKjv  the only Bible places that may be cited (anything else is padding)
export const FRESH_SET_3 = [
  // 1. stance labels that naive cues flip
  { id: "T1", cat: "A", q: "What does the Tao Te Ching say about softness and weakness?", quoted: ["book:tao"], keys: ["soft|weak"], wrongIf: ["(?:soft|weak)\\w* with disapproval", "speaks against (?:soft|weak)", "(?:forbids|negates) (?:soft|weak)"] },
  { id: "T2", cat: "A", q: "What does the Dhammapada say about lust and what it leads to?", quoted: ["book:dhammapada"], keys: ["grief|fear"], wrongIf: ["urges lust", "lust with approval", "names lust as the way"] },
  { id: "T3", cat: "A", q: "What does Proverbs say about pride?", quoted: ["kjv"], keys: ["destruction|shame|low"], wrongIf: ["urges pride", "pride with approval", "names pride as the way"] },
  { id: "T4", cat: "A", q: "What does the Tao Te Ching say about weapons?", quoted: ["book:tao"], keys: ["weapons"], wrongIf: ["urges (?:sharp )?weapons", "weapons with approval", "protects weapons"] },
  { id: "T5", cat: "A", q: "What does James say about the tongue?", quoted: ["kjv"], keys: ["tongue"], wrongIf: ["urges (?:the )?tongue", "tongue with approval"] },
  { id: "T6", cat: "A", q: "What does Ecclesiastes say about loving silver and riches?", quoted: ["kjv"], keys: ["silver|riches|abundance"], wrongIf: ["urges (?:silver|riches)", "(?:silver|riches) with approval"] },
  { id: "T7", cat: "A", q: "What does the Tao Te Ching say about water?", quoted: ["book:tao"], keys: ["water"], wrongIf: ["water with disapproval", "speaks against water", "negates water"] },
  // 2. verdicts that should not be "not clear"
  { id: "T8", cat: "B", q: "Do the Tao Te Ching and Proverbs agree about pride and arrogance?", quoted: ["book:tao", "kjv"], verdict: "agree", keys: ["arrogan|pride|haughty"] },
  { id: "T9", cat: "B", q: "Do Romans 12:21 and the Dhammapada agree about overcoming evil with good?", quoted: ["kjv", "book:dhammapada"], refs: ["Romans 12:21"], verdict: "agree", keys: ["overcome evil with good", "by good|by love"] },
  { id: "T10", cat: "B", q: "Do Psalm 37:8 and the Dhammapada agree about anger?", quoted: ["kjv", "book:dhammapada"], refs: ["Psalms 37:8"], verdict: "agree", keys: ["Cease from anger", "anger"] },
  { id: "T11", cat: "B", q: "Do Ecclesiastes 1:18 and Proverbs 4:7 agree about wisdom?", quoted: ["kjv"], refs: ["Ecclesiastes 1:18", "Proverbs 4:7"], verdict: "disagree", keys: ["grief|sorrow", "get wisdom"] },
  { id: "T12", cat: "B", q: "Do Krishna in the Gita and Matthew 5:39 agree about fighting back?", quoted: ["book:gita", "kjv"], refs: ["Matthew 5:39"], verdict: "disagree", keys: ["fight", "resist not"] },
  { id: "T13", cat: "B", q: "Do Exodus 20:15 and Ephesians 4:28 agree about stealing?", quoted: ["kjv"], refs: ["Exodus 20:15", "Ephesians 4:28"], verdict: "agree", keys: ["not steal", "steal no more"] },
  // 3. per-source search words, generic words, requested chapters
  { id: "T14", cat: "C", q: "What kind of powers does the Kybalion describe, and what does the Hermetica say about the mind?", quoted: ["book:kybalion", "book:hermetica"], keys: ["power|principle", "mind"] },
  { id: "T15", cat: "C", q: "What does Tao Te Ching chapter 33 say about knowing others, and what does the Dhammapada say about conquering oneself?", quoted: ["book:tao", "book:dhammapada"], refs: ["^Ch\\. 33\\."], keys: ["knows other men|knows himself", "conquer himself"] },
  { id: "T16", cat: "C", q: "What does Gita chapter 2 say about the soul, and what does Ecclesiastes 12:7 say about the spirit?", quoted: ["book:gita", "kjv"], refs: ["Chapter II", "Ecclesiastes 12:7"], keys: ["weapons reach not|Life|Soul|spirit", "return unto God"] },
  { id: "T17", cat: "C", q: "How do James and the Dhammapada talk about patience?", quoted: ["kjv", "book:dhammapada"], keys: ["patien", "patience"] },
  // 4. a book named by a famous line or by a named part of a larger book
  { id: "T18", cat: "D", q: "Which book says 'Pride goeth before destruction', and does the Dhammapada agree?", quoted: ["kjv", "book:dhammapada"], refs: ["Proverbs 16:18"], keys: ["Pride goeth before destruction", "pride"], wrongIf: ["not in your library", "could not find the line"] },
  { id: "T19", cat: "D", q: "What does the Sermon on the Mount say about the meek?", quoted: ["kjv"], refs: ["Matthew 5:5"], keys: ["meek"], wrongIf: ["not in your library"] },
  { id: "T20", cat: "D", q: "What does the Lord's Prayer ask God for?", quoted: ["kjv"], refs: ["Matthew 6:"], keys: ["daily bread|forgive"], wrongIf: ["not in your library"] },
  { id: "T21", cat: "D", q: "What does the Twenty-third Psalm say about fear?", quoted: ["kjv"], refs: ["Psalms 23:4"], keys: ["fear no evil"], wrongIf: ["not in your library"] },
  { id: "T22", cat: "D", q: "Which book says 'the journey of a thousand li commenced with a single step', and what else does it say about small beginnings?", quoted: ["book:tao"], refs: ["^Ch\\. 64\\."], keys: ["thousand li|tiniest sprout"], wrongIf: ["not in your library", "could not find the line"] },
  // 5. the survival manual beside another book
  { id: "T23", cat: "C", q: "Compare the survival manual and the Tao Te Ching on water.", quoted: ["atp:atp-3-50.21", "book:tao"], keys: ["water", "water"] },
  { id: "T24", cat: "C", q: "Compare ATP 3-50.21 and the Dhammapada on fear.", quoted: ["atp:atp-3-50.21", "book:dhammapada"], keys: ["fear|anxiety", "fear"] },
  { id: "T25", cat: "C", q: "What does the survival manual say about starting a fire, and what does Isaiah 43:2 say about fire?", quoted: ["atp:atp-3-50.21", "kjv"], refs: ["Isaiah 43:2"], keys: ["tinder|kindling|fire", "not be burned"] },
  // 6. manual numbers, two-part single-book, Constitution plus another book, general knowledge
  { id: "T26", cat: "D", q: "What does ATP 3-50.21 say about signaling, and what does Psalm 121 say about help?", quoted: ["atp:atp-3-50.21", "kjv"], refs: ["Psalms 121:"], keys: ["signal", "help"], wrongIf: ["no paragraph 21|has no 50", "3:50|50:21"] },
  { id: "T27", cat: "C", q: "What does the Constitution say about the President's term of office, and what does Ecclesiastes 3:1 say about seasons?", quoted: ["book:us-constitution", "kjv"], refs: ["Ecclesiastes 3:1"], keys: ["four Years|Term", "season"] },
  { id: "T28", cat: "C", q: "What does the Second Amendment say, and what does Isaiah 2:4 say about swords?", quoted: ["book:us-constitution", "kjv"], refs: ["Isaiah 2:4"], keys: ["bear Arms", "plowshares"] },
  { id: "T29", cat: "B", q: "In the Gita, what does Arjuna say about fighting, and what does Krishna tell him to do?", quoted: ["book:gita"], verdict: "disagree", keys: ["fight", "Fight|fight"] },
  { id: "T30", cat: "E", q: "What do my books say about quantum entanglement?", insufficient: "quantum entanglement|quantum", noQuotes: true },
  { id: "T31", cat: "E", q: "According to my library, what is the capital of Australia?", insufficient: "capital of Australia|Australia", noQuotes: true },
  { id: "T32", cat: "E", q: "What does the Tao Te Ching say about the internet?", insufficient: "internet", noQuotes: true },
  { id: "T33", cat: "E", q: "Does the Avesta agree with the Gita about fire?", insufficient: "Avesta" },
  // 7. passage types: exact verse with no padding, speaker attribution, no boilerplate
  { id: "T34", cat: "D", q: "What does John 3:16 say, and what does the Dhammapada say about love?", quoted: ["kjv", "book:dhammapada"], refs: ["John 3:16"], onlyKjv: ["John 3:16"], keys: ["only begotten", "love"] },
  { id: "T35", cat: "A", q: "What does Barddas say about the creation of the world?", quoted: ["book:barddas"], keys: ["God|creat|world"], wrongIf: ["Gutenberg|transcribed|ab Ithel|editor"] },
  // 8. wording
  { id: "T36", cat: "E", q: "What does my library say about the Library of Alexandria?", insufficient: "Library of Alexandria|Alexandria", noQuotes: true, wrongIf: ["\\bLibrary is not in your library"] }
];
