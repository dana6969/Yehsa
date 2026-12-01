// Seventh fresh set (26 items): a held-out check for v6, written after the v6 fixes were tuned on set 6
// and scored once on 323ac89 (v5) and once on v6 with no change in between. Same five patterns, new
// wording and subjects. Fields as fresh_set6.mjs. Expected passages checked in the library text.
const KJV = "kjv";
export const FRESH_SET_7 = [
  { id: "R1", cat: "R", q: "Compare the Dhammapada and Proverbs on patience.", quoted: ["book:dhammapada", KJV], srcKeys: { "book:dhammapada": "patien|long-suffering", kjv: "patien|slow to anger|longsuffering" } },
  { id: "R2", cat: "R", q: "What do the Dhammapada and the Gospel of Luke say about greed?", quoted: ["book:dhammapada", KJV], srcKeys: { "book:dhammapada": "greed", kjv: "covet|greed" } },
  { id: "R3", cat: "R", q: "Compare the Tao Te Ching and Matthew on humility.", quoted: ["book:tao", KJV], srcKeys: { "book:tao": "humil|humble|low", kjv: "humble|humility|meek|lowly" } },
  { id: "R4", cat: "R", q: "Compare the Dhammapada and Proverbs on choosing friends.", quoted: ["book:dhammapada", KJV], srcKeys: { "book:dhammapada": "friend", kjv: "friend|companion" } },
  { id: "R5", cat: "R", q: "Compare the Tao Te Ching and the Gita on gentleness.", quoted: ["book:tao"], srcKeys: { "book:tao": "gentle|soft" } },
  { id: "R6", cat: "R", q: "What do the Tao Te Ching and Proverbs say about softness overcoming hardness?", quoted: ["book:tao", KJV], srcKeys: { "book:tao": "soft|weak|hard", kjv: "soft|hard|bone" } },
  { id: "D1", cat: "D", q: "What does the canning manual say about the pressure canner, and what does the Islam excerpt say about Medina?", quoted: ["doc:canning", "doc:wells-islam"], srcKeys: { "doc:canning": "pressure", "doc:wells-islam": "Medina" }, wrongSource: ["doc:wells-history"] },
  { id: "D2", cat: "D", q: "What does the Wells text say about the Koran, and what does the Gita say about duty?", quoted: ["book:gita"], wrongSource: ["doc:wells-history"] },
  { id: "D3", cat: "D", q: "Compare the joint resolution and the Constitution on the right to bear arms.", quoted: ["doc:joint-1789", "book:us-constitution"], srcKeys: { "doc:joint-1789": "bear arms", "book:us-constitution": "bear Arms" } },
  { id: "D4", cat: "D", q: "What does my history document say about the Senate, and what does Proverbs say about kings?", quoted: ["doc:wells-history", KJV], srcKeys: { "doc:wells-history": "Senate", kjv: "king" }, wrongSource: ["doc:wells-islam"] },
  { id: "D5", cat: "D", q: "What does the Islam document say about the Kaaba, and what does the history document say about Rome?", quoted: ["doc:wells-islam", "doc:wells-history"], srcKeys: { "doc:wells-islam": "Kaaba", "doc:wells-history": "Rom" } },
  { id: "T1", cat: "T", q: "Does the Bible contradict itself on judging others?", quoted: [KJV], noAgree: true, keys: ["judg"] },
  { id: "T2", cat: "T", q: "Do Matthew 23:12 and Proverbs 16:18 agree about pride?", quoted: [KJV], refs: ["Matthew 23:12", "Proverbs 16:18"], noAgree: false, keys: ["humble|exalt|pride"] },
  { id: "T3", cat: "T", q: "Is there tension between Ecclesiastes 1:18 and Proverbs 3:13 about wisdom?", quoted: [KJV], refs: ["Ecclesiastes 1:18", "Proverbs 3:13"], noAgree: true, keys: ["wisdom"] },
  { id: "T4", cat: "T", q: "Does the Tao Te Ching contradict itself about knowing and speaking?", quoted: ["book:tao"], noAgree: true, keys: ["speak|know"] },
  { id: "T5", cat: "T", q: "Do Proverbs and Ecclesiastes agree about whether wisdom brings joy?", quoted: [KJV], noAgree: true, keys: ["wisdom"] },
  { id: "F1", cat: "F", q: "What do the Dhammapada and the Tao Te Ching say about patience?", quoted: ["book:dhammapada"], foundIn: "Dhammapada", keys: ["patien"] },
  { id: "F2", cat: "F", q: "What does Matthew say about judging, and what does the Dhammapada say about faults of others?", quoted: [KJV, "book:dhammapada"], foundIn: "Matthew|Dhammapada", keys: ["Judge not", "fault"] },
  { id: "F3", cat: "F", q: "Compare the Dhammapada and Proverbs on friendship.", quoted: ["book:dhammapada", KJV], foundIn: "Dhammapada|Proverbs", keys: ["friend"] },
  { id: "F4", cat: "F", q: "What does the Tao Te Ching say about softness, and what does Proverbs say about a soft answer?", quoted: ["book:tao", KJV], foundIn: "Tao Te Ching|Proverbs", keys: ["soft"] },
  { id: "F5", cat: "F", q: "What do Proverbs and the Dhammapada say about greed and covetousness?", quoted: [KJV, "book:dhammapada"], foundIn: "Proverbs|Dhammapada", keys: ["greed|covet"] },
  { id: "S1", cat: "S", q: "The Dhammapada on greed", quoted: ["book:dhammapada"], keys: ["greed"] },
  { id: "S2", cat: "S", q: "Give me the Tao Te Ching's teaching on gentleness.", quoted: ["book:tao"], keys: ["gentle"] },
  { id: "S3", cat: "S", q: "In Matthew, is judging others forbidden?", quoted: [KJV], keys: ["Judge not"] },
  { id: "S4", cat: "S", q: "Proverbs verses about friendship", quoted: [KJV], keys: ["friend"] },
  { id: "S5", cat: "S", q: "What should I do for a sprained ankle according to the first aid manual?", core: true }
];
