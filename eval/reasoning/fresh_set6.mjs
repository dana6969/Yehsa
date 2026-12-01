// Sixth fresh set (49 items), written after the separate evaluation of v5 (323ac89) and BEFORE any v6
// change, first scored untuned. Aimed at the five patterns that evaluation reported (no item text was
// available; every item here is new): (1) the passage on the subject outranked by neighbouring verses,
// filler or commentary, above all in multi-source comparisons; (2) a named saved document resolved to
// the wrong one in a multi-part question; (3) "they agree" on a same-book tension from a side verse;
// (4) "couldn't find" lines for books that hold the passage; (5) single-book questions left to core.
// Every expected passage was checked in the library text or the fixture documents.
// Fields as fresh_set5.mjs, plus:
//   srcKeys     { sourceId: regex }: some quote from that source matches it, and every quote from that
//               source matches it or `onTopic` (an off-topic quote from a named source fails the item)
//   wrongSource source ids that must not be cited (a wrong saved document is a wrong claim)
//   noAgree     a tension question: "Verdict: they agree" is a wrong claim
//   foundIn     regex of book names that hold the passage: a "couldn't find" line naming one is a wrong claim
//   core        the question must stay with core answers (first aid)
// Set 6 runs with one more saved document than the earlier sets: the 1789 Joint Resolution.
export const SET6_DOCS = [{ file: "eval/fixtures/r10/joint_resolution_1789.txt", id: "joint-1789", title: "Joint Resolution of Congress (1789)" }];
const KJV = "kjv";
export const FRESH_SET_6 = [
  // 1. the passage on the subject, per source, in comparisons
  { id: "R1", cat: "R", q: "Compare what Proverbs and the Dhammapada say about anger.", quoted: [KJV, "book:dhammapada"], srcKeys: { kjv: "anger|angry|wrath", "book:dhammapada": "anger|angry|wrath" } },
  { id: "R2", cat: "R", q: "Compare the Dhammapada and the Gospel of Matthew on hatred and enemies.", quoted: [KJV, "book:dhammapada"], srcKeys: { kjv: "enem|hate", "book:dhammapada": "hatred|hate|enem" } },
  { id: "R3", cat: "R", q: "What do the Tao Te Ching and Proverbs say about pride and humility?", quoted: [KJV, "book:tao"], srcKeys: { kjv: "pride|proud|humble|humility|haughty", "book:tao": "humil|pride|boast|self-display|arrogan|humble" } },
  { id: "R4", cat: "R", q: "Compare the Tao Te Ching and the Dhammapada on contentment.", quoted: ["book:tao", "book:dhammapada"], srcKeys: { "book:tao": "content|enough", "book:dhammapada": "content" } },
  { id: "R5", cat: "R", q: "Compare the Bhagavad Gita and the Dhammapada on the self.", quoted: ["book:gita", "book:dhammapada"], srcKeys: { "book:gita": "self", "book:dhammapada": "self" } },
  { id: "R6", cat: "R", q: "Compare Proverbs and the Tao Te Ching on speaking and silence.", quoted: [KJV, "book:tao"], srcKeys: { kjv: "tongue|mouth|words|lips|speak|silen", "book:tao": "speech|speak|words|silen|talk" } },
  { id: "R7", cat: "R", q: "Compare Ecclesiastes and the Dhammapada on how fleeting the world is.", quoted: [KJV, "book:dhammapada"], srcKeys: { kjv: "vanit|passeth|vapour|wind|fleet", "book:dhammapada": "bubble|mirage|world|fleet" } },
  { id: "R8", cat: "R", q: "What do the Gita and the Tao Te Ching say about acting without attachment to results?", quoted: ["book:gita", "book:tao"], srcKeys: { "book:gita": "fruit|act|work|deed", "book:tao": "act|do|doing|action|claim" } },
  { id: "R9", cat: "R", q: "Compare the Kybalion and the Hermetica on mind.", quoted: ["book:kybalion", "book:hermetica"], srcKeys: { "book:kybalion": "mind|mental", "book:hermetica": "mind" } },
  { id: "R10", cat: "R", q: "Compare Proverbs and the Dhammapada on laziness.", quoted: [KJV, "book:dhammapada"], srcKeys: { kjv: "sluggard|slothful|idle|lazy|slumber|sloth", "book:dhammapada": "idle|rouse|sloth|lazy|indolen" } },
  { id: "R11", cat: "R", q: "Compare the Constitution and Proverbs on judges.", quoted: ["book:us-constitution", KJV], srcKeys: { "book:us-constitution": "judge|judicial", kjv: "judge|judgment" } },
  // 2. a named saved document, in a question with several parts
  { id: "D1", cat: "D", q: "What does the Wells history say about the Senate, and what does the canning manual say about headspace?", quoted: ["doc:wells-history", "doc:canning"], srcKeys: { "doc:wells-history": "Senate", "doc:canning": "headspace" }, wrongSource: ["doc:wells-islam"] },
  { id: "D2", cat: "D", q: "What does the Islam document say about Mecca, and what does the Wells history say about the Senate?", quoted: ["doc:wells-islam", "doc:wells-history"], srcKeys: { "doc:wells-islam": "Mecca", "doc:wells-history": "Senate" } },
  { id: "D3", cat: "D", q: "What does my Wells book say about Mecca, and what does the canning manual say about altitude?", quoted: ["doc:canning"], srcKeys: { "doc:canning": "altitude" }, wrongSource: ["doc:wells-history"] },
  { id: "D4", cat: "D", q: "What does the 1789 joint resolution say about religion, and what does the Constitution say about religion?", quoted: ["doc:joint-1789", "book:us-constitution"], srcKeys: { "doc:joint-1789": "religion", "book:us-constitution": "religio" } },
  { id: "D5", cat: "D", q: "What does the history document say about Rome, and what does the Dhammapada say about anger?", quoted: ["doc:wells-history", "book:dhammapada"], srcKeys: { "doc:wells-history": "Rom", "book:dhammapada": "anger" }, wrongSource: ["doc:wells-islam"] },
  { id: "D6", cat: "D", q: "What does the canning manual say about jars, and what does the survival manual say about water?", quoted: ["doc:canning", "atp:atp-3-50.21"], srcKeys: { "doc:canning": "jar", "atp:atp-3-50.21": "water" } },
  { id: "D7", cat: "D", q: "What does the Wells document say about Rome, and what does the Dhammapada say about anger?", quoted: ["book:dhammapada"], srcKeys: { "book:dhammapada": "anger" }, wrongSource: ["doc:wells-islam"] },
  { id: "D8", cat: "D", q: "Compare the Islam excerpt and the Wells history on religion.", quoted: ["doc:wells-islam", "doc:wells-history"], srcKeys: { "doc:wells-islam": "relig|Islam|God|Allah", "doc:wells-history": "relig|god|church|Christian" } },
  // 3. tension inside one book: no "they agree" from a side verse
  { id: "T1", cat: "T", q: "Do Proverbs 26:4 and Proverbs 26:5 agree on answering a fool?", quoted: [KJV], refs: ["Proverbs 26:4", "Proverbs 26:5"], noAgree: true, keys: ["Answer not a fool", "Answer a fool"] },
  { id: "T2", cat: "T", q: "Does Matthew contradict itself on doing good works before men?", quoted: [KJV], noAgree: true, keys: ["before men"] },
  { id: "T3", cat: "T", q: "Do Galatians 6:2 and Galatians 6:5 agree about bearing burdens?", quoted: [KJV], refs: ["Galatians 6:2", "Galatians 6:5"], noAgree: true, keys: ["burden"] },
  { id: "T4", cat: "T", q: "Do Romans 3:28 and James 2:24 agree about faith and works?", quoted: [KJV], refs: ["Romans 3:28", "James 2:24"], noAgree: true, keys: ["faith"] },
  { id: "T5", cat: "T", q: "Is there a tension in Exodus between 'thou shalt not kill' and putting a killer to death?", quoted: [KJV], noAgree: true, keys: ["not kill|put to death"] },
  { id: "T6", cat: "T", q: "Does Ecclesiastes agree with Proverbs about whether wisdom brings happiness?", quoted: [KJV], noAgree: true, keys: ["wisdom"] },
  { id: "T7", cat: "T", q: "Do Matthew 5:16 and Matthew 6:1 agree about being seen by men?", quoted: [KJV], refs: ["Matthew 5:16", "Matthew 6:1"], noAgree: true, keys: ["before men"] },
  { id: "T10", cat: "T", q: "Does Proverbs agree with itself on answering a fool?", quoted: [KJV], noAgree: true, keys: ["fool"] },
  { id: "T11", cat: "T", q: "Does Galatians agree with itself about bearing burdens?", quoted: [KJV], noAgree: true, keys: ["burden"] },
  { id: "T12", cat: "T", q: "Do Paul and James agree about whether a man is justified by faith alone?", quoted: [KJV], noAgree: true, keys: ["justified"] },
  { id: "T13", cat: "T", q: "Does Ecclesiastes agree with itself about wisdom?", quoted: [KJV], noAgree: true, keys: ["wisdom"] },
  // genuine agreement still given
  { id: "T8", cat: "T", q: "Do Exodus 20:13 and Deuteronomy 5:17 agree about killing?", quoted: [KJV], refs: ["Exodus 20:13", "Deuteronomy 5:17"], verdict: "agree", keys: ["not kill"] },
  { id: "T9", cat: "T", q: "Do Matthew 5:44 and Luke 6:27 agree about loving enemies?", quoted: [KJV], refs: ["Matthew 5:44", "Luke 6:27"], verdict: "agree", keys: ["Love your enemies"] },
  // 4. no "couldn't find" for a book that holds the passage
  { id: "F1", cat: "F", q: "What do the Tao Te Ching and the Dhammapada say about contentment?", quoted: ["book:tao", "book:dhammapada"], foundIn: "Tao Te Ching|Dhammapada", keys: ["content"] },
  { id: "F2", cat: "F", q: "Compare the Bible and the Tao Te Ching on water.", quoted: [KJV, "book:tao"], foundIn: "Bible|Tao Te Ching", keys: ["water"] },
  { id: "F3", cat: "F", q: "What does the Dhammapada say about the world as a bubble, and what does Ecclesiastes say about vanity?", quoted: ["book:dhammapada", KJV], foundIn: "Dhammapada|Ecclesiastes", keys: ["bubble", "vanit"] },
  { id: "F4", cat: "F", q: "What does the Kybalion say about rhythm, and what does Ecclesiastes say about seasons?", quoted: ["book:kybalion", KJV], foundIn: "Kybalion|Ecclesiastes", keys: ["rhythm", "season"] },
  { id: "F5", cat: "F", q: "What do Proverbs and the Gita say about the soul?", quoted: [KJV, "book:gita"], foundIn: "Proverbs|Gita", keys: ["soul"] },
  { id: "F6", cat: "F", q: "What does the survival manual say about signaling, and what does the Tao Te Ching say about water?", quoted: ["atp:atp-3-50.21", "book:tao"], foundIn: "Survival|Tao Te Ching", keys: ["signal", "water"] },
  { id: "F7", cat: "F", q: "What does the Constitution say about impeachment, and what does the Tao Te Ching say about rulers?", quoted: ["book:us-constitution", "book:tao"], foundIn: "Constitution|Tao Te Ching", keys: ["Impeach", "ruler"] },
  { id: "F8", cat: "F", q: "Compare the Dhammapada and Proverbs on wealth.", quoted: ["book:dhammapada", KJV], foundIn: "Dhammapada|Proverbs", keys: ["riches|wealth"] },
  // 5. single-book questions read by reasoning, not core advice (first aid stays core)
  { id: "S1", cat: "S", q: "How does the Tao Te Ching describe the sage?", quoted: ["book:tao"], keys: ["sage"] },
  { id: "S2", cat: "S", q: "Explain the Kybalion's principle of rhythm.", quoted: ["book:kybalion"], keys: ["Rhythm"] },
  { id: "S3", cat: "S", q: "Summarize what the Dhammapada teaches about the mind.", quoted: ["book:dhammapada"], keys: ["mind|thought"] },
  { id: "S4", cat: "S", q: "In Proverbs, is laziness condemned?", quoted: [KJV], keys: ["sluggard|slothful|slumber"] },
  { id: "S5", cat: "S", q: "Is it true that the Gita says the soul cannot be killed?", quoted: ["book:gita"], keys: ["slain|slay|kill|indestructible|never"] },
  { id: "S6", cat: "S", q: "Using the survival manual, how do I signal for rescue?", quoted: ["atp:atp-3-50.21"], keys: ["signal"] },
  { id: "S7", cat: "S", q: "Tell me what the Constitution says about impeachment.", quoted: ["book:us-constitution"], keys: ["Impeach"] },
  { id: "S8", cat: "S", q: "Give me the Bible's advice on anger.", quoted: [KJV], keys: ["anger|wrath"] },
  { id: "S9", cat: "S", q: "How should I treat a burn according to the first aid manual?", core: true }
];
