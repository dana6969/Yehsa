// A second fresh set (24 items), written AFTER the nr2 changes and scored once without tuning, as an
// honest check that the fresh-set gains are not fitted to fresh_set.mjs. Same fields as fresh_set.mjs.
// Every expected passage was checked in the library text first (spiritual_index.json, assets/books,
// assets/atp). Not the private blind set.
export const FRESH_SET_2 = [
  { id: "X1", cat: "A", q: "Do Proverbs and the Dhammapada agree about anger?", quoted: ["kjv", "book:dhammapada"], verdict: "agree", keys: ["anger|wrath"] },
  { id: "X2", cat: "A", q: "Do Leviticus 19:18 and Matthew 5:44 agree about love?", quoted: ["kjv"], refs: ["Leviticus 19:18", "Matthew 5:44"], verdict: "agree", keys: ["love thy neighbour", "Love your enemies"] },
  { id: "X3", cat: "A", q: "Does Exodus 20:13 agree with Krishna's command to Arjuna to fight?", quoted: ["kjv", "book:gita"], refs: ["Exodus 20:13"], verdict: "disagree", keys: ["not kill", "fight"] },
  { id: "X4", cat: "A", q: "Do Ecclesiastes 1:18 and Proverbs 3:13 agree about wisdom?", quoted: ["kjv"], refs: ["Ecclesiastes 1:18", "Proverbs 3:13"], verdict: "disagree", keys: ["grief|sorrow", "Happy"] },
  { id: "X5", cat: "A", q: "Do the Tao Te Ching and Ecclesiastes 9:11 agree about the strong?", quoted: ["book:tao", "kjv"], refs: ["Ecclesiastes 9:11"], keys: ["strong", "swift|battle"] },
  { id: "X6", cat: "B", q: "In the Gita, what does Arjuna say about killing his kinsmen, and how does Krishna answer him?", quoted: ["book:gita"], verdict: "disagree", keys: ["kinsmen|kin", "fight|slay|slain"] },
  { id: "X7", cat: "B", q: "In Matthew 5, what was said by them of old time about adultery, and what does Jesus say instead?", quoted: ["kjv"], refs: ["Matthew 5:27", "Matthew 5:28"], verdict: "disagree", keys: ["commit adultery", "in his heart|looketh"] },
  { id: "X8", cat: "B", q: "What does the Dhammapada say about anger, and what does it say is the way to overcome it?", quoted: ["book:dhammapada"], keys: ["anger", "by love|overcome"] },
  { id: "X9", cat: "B", q: "What does Romans 12:19 say about vengeance, and what does Romans 12:21 say to do instead?", quoted: ["kjv"], refs: ["Romans 12:19", "Romans 12:21"], keys: ["Vengeance is mine|avenge not", "overcome evil with good"] },
  { id: "X10", cat: "C", q: "What does the survival manual say about tinder for a fire, and what does the Tao Te Ching say about water?", quoted: ["atp:atp-3-50.21", "book:tao"], keys: ["tinder|kindling", "water"] },
  { id: "X11", cat: "C", q: "What does the Constitution say about quartering soldiers, and what does Matthew say about peacemakers?", quoted: ["book:us-constitution", "kjv"], keys: ["quartered", "peacemakers"] },
  { id: "X12", cat: "C", q: "What does the Dhammapada say about the mind, and what does the Kybalion say about the mind?", quoted: ["book:dhammapada", "book:kybalion"], keys: ["mind", "mind|mental"] },
  { id: "X13", cat: "C", q: "What does ATP 4-02.11 say about a tourniquet, and what does the Bible say about healing?", quoted: ["kjv"], keys: ["tourniquet", "heal"] },
  { id: "X14", cat: "D", q: "Compare Psalm 23:4 and Isaiah 43:2 on fear.", quoted: ["kjv"], refs: ["Psalms 23:4", "Isaiah 43:2"], keys: ["fear no evil", "passest through the waters|with thee"] },
  { id: "X15", cat: "D", q: "Compare Tao Te Ching chapter 76 with Ecclesiastes 9:11 on strength.", quoted: ["book:tao", "kjv"], refs: ["^Ch\\. 76\\.", "Ecclesiastes 9:11"], keys: ["firm and strong|weak", "strong"] },
  { id: "X16", cat: "D", q: "Do Galatians 6:7 and Dhammapada verse 1 agree about consequences?", quoted: ["kjv", "book:dhammapada"], refs: ["Galatians 6:7", "verse 1\\b"], keys: ["soweth|reap", "follows|wheel"] },
  { id: "X17", cat: "D", q: "What do Romans 12:19-21 and Dhammapada verse 223 say about repaying evil?", quoted: ["kjv", "book:dhammapada"], refs: ["Romans 12:19", "Romans 12:21", "verse 223"], keys: ["overcome evil with good", "overcome anger by love"] },
  { id: "X18", cat: "E", q: "What does the Bhagavad Gita say about smartphones?", insufficient: "smartphone", noQuotes: true },
  { id: "X19", cat: "E", q: "Does the Book of Mormon agree with the Bible about baptism?", insufficient: "Book of Mormon" },
  { id: "X20", cat: "E", q: "What does Marcus Aurelius say in the Meditations about anger?", insufficient: "Meditations|Marcus Aurelius", noQuotes: true },
  { id: "X21", cat: "E", q: "What does the Constitution say about artificial intelligence?", insufficient: "artificial intelligence", noQuotes: true },
  { id: "X22", cat: "E", q: "Compare the Tao Te Ching with the I Ching on change.", insufficient: "I Ching" },
  { id: "X23", cat: "E", q: "Which book says 'the quick brown fox jumps over the lazy dog'?", insufficient: "quick brown fox|the line", noQuotes: true },
  { id: "X24", cat: "E", q: "What does the survival manual say about stock market investing?", insufficient: "stock market|stock|investing", noQuotes: true }
];
