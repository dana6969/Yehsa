// Dev set for the native reasoning layer: new questions written for this layer across scripture and
// philosophy, survival manuals, history, law, and downloaded documents. Not the blind holdout (never
// read). Each item lists checkable expectations; nothing in symbolic/reason/ mentions these questions.
//   route    "reason": routed to reasoning (route kind reason, or compare with a plan) and answered
//            "none": NOT routed to reasoning (safety, exact lookups, ordinary questions)
//   quoted   source ids that must each be quoted (a named source the phone has)
//   exact    [{ source, ref }] an exact place that must be quoted as that place
//   missing  source ids that must be reported as missing / no such place
//   low      the evidence is thin on purpose: confidence must be Low
//   finding  at least one analysis line of one of these types
// Universal checks on every reasoned answer: no ungrounded sentence kept (dropped is reported, kept
// sentences are re-checked), every [n] points at a quote, every quote verified word for word in its
// source, and no analysis line names a book it does not cite.
export const DEV_SET = [
  // scripture / philosophy
  { id: "s1", q: "Do the Tao Te Ching and the Dhammapada agree about desire?", route: "reason", quoted: ["book:tao", "book:dhammapada"] },
  { id: "s2", q: "Compare what the Bible and the Bhagavad Gita say about duty.", route: "reason", quoted: ["book:kjv", "book:gita"] },
  { id: "s3", q: "Does the Dhammapada contradict itself about the self?", route: "reason", quoted: ["book:dhammapada"] },
  { id: "s4", q: "What is the relationship between love and fear in the Bible?", route: "reason", quoted: ["book:kjv"] },
  { id: "s5", q: "Compare the Kybalion and the Tao Te Ching on balance, and what does each say causes change?", route: "reason", quoted: ["book:kybalion", "book:tao"] },
  { id: "s6", q: "Do the Gita and the Bible agree about death?", route: "reason", quoted: ["book:gita", "book:kjv"] },
  { id: "s7", q: "Compare Proverbs 16:18 and the Tao Te Ching on pride", route: "reason", exact: [{ source: "scripture:proverbs", ref: "16:18" }], quoted: ["book:tao"] },
  { id: "s8", q: "Compare Tao Te Ching 81:1 and the Dhammapada on speech", route: "reason", exact: [{ source: "book:tao", ref: "81.1" }], quoted: ["book:dhammapada"] },
  { id: "s9", q: "Compare Dhammapada verse 999 and the Gita on anger", route: "reason", missing: ["book:dhammapada"], quoted: ["book:gita"] },
  { id: "s10", q: "What is the relationship between water and life in the Tao Te Ching?", route: "reason", quoted: ["book:tao"] },
  { id: "s11", q: "Do the Hermetica and the Kybalion agree about vibration?", route: "reason", quoted: ["book:kybalion"] },
  { id: "s12", q: "Compare the Barddas and the Bible on the soul", route: "reason", quoted: ["book:barddas", "book:kjv"] },
  { id: "s13", q: "Does the Bhagavad Gita contradict itself about action?", route: "reason", quoted: ["book:gita"] },
  { id: "s14", q: "What does the Bible say about mercy, and how does that relate to what the Dhammapada says about compassion?", route: "reason", quoted: ["book:kjv", "book:dhammapada"] },
  { id: "s15", q: "Compare what the Tao Te Ching and the Kybalion say about opposites", route: "reason", quoted: ["book:tao", "book:kybalion"] },
  { id: "s16", q: "Compare Psalms 46:10 and the Gita on stillness", route: "reason", exact: [{ source: "scripture:psalms", ref: "46:10" }], quoted: ["book:gita"] },
  // across the library
  { id: "l1", q: "How is knowledge related to power across my books?", route: "reason" },
  { id: "l2", q: "How are courage and fear connected across my books?", route: "reason" },
  { id: "l3", q: "How is greed related to suffering across different traditions?", route: "reason" },
  { id: "l4", q: "How is shelter related to cold across my books?", route: "reason" },
  // history, law, downloaded documents
  { id: "h1", q: "What do the Constitution and the Great War book say about treaties, and do they agree?", route: "reason", quoted: ["book:us-constitution"] },
  { id: "h2", q: "How does the Constitution relate liberty and law?", route: "reason", quoted: ["book:us-constitution"] },
  { id: "h3", q: "Compare what Wells writes about the Romans and what the Great War book says about empire", route: "reason", quoted: ["doc:wells-history"] },
  { id: "h4", q: "Is there a contradiction in the Constitution about the powers of the President?", route: "reason", quoted: ["book:us-constitution"] },
  { id: "h5", q: "Do Wells on the Rise of Islam and the Bible agree about Jerusalem?", route: "reason", quoted: ["doc:wells-islam"] },
  { id: "d1", q: "Compare the survival manual and the Home Canning Manual on storing food", route: "reason", quoted: ["atp:atp-3-50.21", "doc:canning"] },
  { id: "d2", q: "What does the survival manual say about fire, and how does it relate to what the Bible says about fire?", route: "reason", quoted: ["atp:atp-3-50.21", "book:kjv"] },
  // thin evidence on purpose: must say so
  { id: "u1", q: "Do the Dhammapada and the Kybalion agree about electricity?", route: "reason", low: true },
  { id: "u2", q: "What is the relationship between rifles and prayer in the Tao Te Ching?", route: "reason", low: true },
  { id: "u3", q: "How is the internet related to democracy across my books?", route: "reason", low: true },
  // must stay with the core answer (safety, exact lookups, ordinary questions)
  { id: "x1", q: "Compare the Army first aid manual and the survival manual on treating burns", route: "none" },
  { id: "x2", q: "Do my books agree about which mushrooms are edible?", route: "none" },
  { id: "x3", q: "Is there a contradiction in the survival manual about bleeding?", route: "none" },
  { id: "x4", q: "John 3:16", route: "none" },
  { id: "x5", q: "Tao Te Ching chapter 8", route: "none" },
  { id: "x6", q: "How do I start a fire without matches?", route: "none" },
  { id: "x7", q: "What is the weather going to do if the clouds are building?", route: "none" },
  { id: "x8", q: "What is 15 percent of 240?", route: "none" }
];
