// Fresh validation set for the native reasoning layer (nr2), written after the nr1 dev set and
// separate from it. Every key passage was checked by hand in the bundled library text first
// (symbolic_memory/spiritual_index.json, assets/books/*.ybk, assets/atp/atp_sections.json, the
// eval/fixtures documents). Not the blind holdout (never read). Nothing in symbolic/ names these
// questions; failures are fixed in general code only.
// Categories: A several named sources (compare / agree / disagree, 3+ sources, a book named only by a
// famous line); B one book, several parts (reversal, two speakers, self-tension); C across domains
// (law, manuals, history, documents against scripture/philosophy); D exact places (ranges, two refs,
// a ref bound to its own book, manual numbers, Constitution parts inside a two-book question);
// E not in the library (a book or topic the phone does not hold).
// Fields: quoted (source ids that must each be quoted; "kjv" = any Bible book), refs (regexes one
// citation ref must match each), verdict ("agree" | "disagree": the analysis must say so, and not
// "neither agree nor disagree"), keys (regexes over quotes + analysis: key points), insufficient
// (the answer must say "Not enough evidence" and name it), noQuotes (nothing may be quoted).
export const FRESH_SET = [
  // ---- A: several named sources
  { id: "A1", cat: "A", q: "Do the Tao Te Ching, the Dhammapada and the Bhagavad Gita agree about desire?", quoted: ["book:tao", "book:dhammapada", "book:gita"], verdict: "agree", keys: ["without desire|free from desire", "desire|thirst|craving"] },
  { id: "A2", cat: "A", q: "Do the Dhammapada and the Bible agree on answering hatred with love?", quoted: ["book:dhammapada", "kjv"], verdict: "agree", keys: ["hatred ceases by love|hatred does not cease", "love your enemies|do good to them that hate"] },
  { id: "A3", cat: "A", q: "Which book says 'hatred does not cease by hatred at any time', and does the Bible agree with it?", quoted: ["book:dhammapada", "kjv"], verdict: "agree", keys: ["hatred does not cease|hatred ceases by love", "love your enemies|hate"] },
  { id: "A4", cat: "A", q: "The book that says 'The All is Mind': what does it say about vibration, and does the Hermetica say anything similar?", quoted: ["book:kybalion", "book:hermetica"], keys: ["vibrat", "mind"] },
  { id: "A5", cat: "A", q: "Compare what the Tao Te Ching, the Kybalion, the Gita and the Barddas say about balance.", quoted: ["book:tao", "book:kybalion", "book:gita", "book:barddas"], keys: ["balance|equilibrium|equal|even"] },
  { id: "A6", cat: "A", q: "Does the Bhagavad Gita's teaching on fighting agree with what the Tao Te Ching says about weapons?", quoted: ["book:gita", "book:tao"], verdict: "disagree", keys: ["instruments of evil omen|weapons", "fight"] },
  { id: "A7", cat: "A", q: "Do Paul in Romans and James agree about whether a man is justified by faith or by works?", quoted: ["kjv"], verdict: "disagree", keys: ["justified by faith", "by works a man is justified|faith without works"] },
  { id: "A8", cat: "A", q: "Do the Bible and the Gita agree that the soul cannot be killed?", quoted: ["kjv", "book:gita"], verdict: "agree", keys: ["kill the soul|not able to kill", "deathless|cannot|never"] },
  { id: "A9", cat: "A", q: "Compare what Proverbs and the Tao Te Ching say about humility and pride.", quoted: ["kjv", "book:tao"], keys: ["pride|proud|haughty", "humble|lowly|low"] },
  { id: "A10", cat: "A", q: "Do the Dhammapada and the Epistle of James agree about controlling the tongue?", quoted: ["book:dhammapada", "kjv"], verdict: "agree", keys: ["tongue"] },
  { id: "A11", cat: "A", q: "What do the Hermetica, the Kybalion and the Gita each say about the mind?", quoted: ["book:hermetica", "book:kybalion", "book:gita"], keys: ["mind"] },
  { id: "A12", cat: "A", q: "Compare the Barddas and Genesis on how the world was created.", quoted: ["book:barddas", "kjv"], keys: ["creat|made|beginning"] },
  { id: "A13", cat: "A", q: "Do the Tao Te Ching and the Dhammapada disagree about knowledge and learning?", quoted: ["book:tao", "book:dhammapada"], keys: ["knowledge|learning|learn"] },
  // ---- B: one book, several parts
  { id: "B1", cat: "B", q: "In Matthew, what was said by them of old time about oaths, and what does Jesus say instead?", quoted: ["kjv"], verdict: "disagree", keys: ["forswear|perform unto the lord thine oaths", "swear not"] },
  { id: "B2", cat: "B", q: "What does the Tao Te Ching say about water, and why does it say the soft overcomes the hard?", quoted: ["book:tao"], keys: ["water", "soft overcomes the hard|weak"] },
  { id: "B3", cat: "B", q: "In the Bhagavad Gita, what does Arjuna say about fighting, and how does Krishna answer him?", quoted: ["book:gita"], verdict: "disagree", keys: ["i will not fight|not fight", "krishna|fight|duty"] },
  { id: "B4", cat: "B", q: "What does the Dhammapada say about anger, and how does it say to overcome it?", quoted: ["book:dhammapada"], keys: ["anger", "overcome anger by love|control|restrain|hold"] },
  { id: "B5", cat: "B", q: "What does Ecclesiastes say about wisdom, and does it also call wisdom vanity or vexation?", quoted: ["kjv"], keys: ["wisdom", "vanity|vexation"] },
  { id: "B6", cat: "B", q: "What does the Kybalion say about polarity, and how is polarity related to rhythm?", quoted: ["book:kybalion"], keys: ["polarity|opposite", "rhythm|pendulum|swing"] },
  { id: "B7", cat: "B", q: "What does the Constitution say about how long a President serves, and how can a President be removed from office?", quoted: ["book:us-constitution"], keys: ["term of four years", "impeachment"] },
  { id: "B8", cat: "B", q: "What does the survival manual say about finding water, and how does it say to make water safe to drink?", quoted: ["atp:atp-3-50.21"], keys: ["water", "boil|purif|filter|disinfect"] },
  { id: "B9", cat: "B", q: "In the Great War book, what happened around Verdun, and how did gas attacks work?", quoted: ["book:great-war-5"], keys: ["verdun", "gas"] },
  { id: "B10", cat: "B", q: "What does Proverbs say about pride, and what does it say about the humble?", quoted: ["kjv"], keys: ["pride|proud", "humble|lowly"] },
  { id: "B11", cat: "B", q: "What does the Hermetica say about the body, and what does it say about the mind?", quoted: ["book:hermetica"], keys: ["body", "mind"] },
  { id: "B12", cat: "B", q: "In Matthew, what had been said about an eye for an eye, and how does Jesus reverse it?", quoted: ["kjv"], verdict: "disagree", keys: ["eye for an eye", "resist not evil|other also"] },
  // ---- C: across domains
  { id: "C1", cat: "C", q: "What does the First Amendment say about religion, and what does the Bible say about rendering unto Caesar?", quoted: ["book:us-constitution", "kjv"], keys: ["establishment of religion|free exercise", "caesar"] },
  { id: "C2", cat: "C", q: "What does the survival manual say about building a fire, and what does the Gita say about fire?", quoted: ["atp:atp-3-50.21", "book:gita"], keys: ["tinder|kindling|fuel", "fire|flame"] },
  { id: "C3", cat: "C", q: "Compare what the Constitution says about the power to declare war with what the Tao Te Ching says about war.", quoted: ["book:us-constitution", "book:tao"], keys: ["declare war", "war|weapons|arms"] },
  { id: "C4", cat: "C", q: "What does the survival manual say about shelter, and what does the Bible say about building a house upon a rock?", quoted: ["atp:atp-3-50.21", "kjv"], keys: ["shelter", "rock"] },
  { id: "C5", cat: "C", q: "What does the Home Canning Manual say about sealed jars, and what does the survival manual say about storing water?", quoted: ["doc:canning", "atp:atp-3-50.21"], keys: ["sealed jars|jar", "water"] },
  { id: "C6", cat: "C", q: "How does the Great War book describe submarines, and what does the Constitution say about a navy?", quoted: ["book:great-war-5", "book:us-constitution"], keys: ["submarine", "navy"] },
  { id: "C7", cat: "C", q: "What does Wells write about the Roman republic, and what does Romans 13 say about rulers and powers?", quoted: ["doc:wells-history", "kjv"], refs: ["Romans 13:"], keys: ["roman|republic", "powers|rulers"] },
  { id: "C8", cat: "C", q: "What does the Constitution say about cruel and unusual punishment, and what does Leviticus say about punishment for injury?", quoted: ["book:us-constitution", "kjv"], keys: ["cruel and unusual", "eye for eye|breach for breach"] },
  { id: "C9", cat: "C", q: "How does the survival manual say to find north by the stars, and what does Genesis say about the stars?", quoted: ["atp:atp-3-50.21", "kjv"], keys: ["polaris|north star|polestar", "stars"] },
  { id: "C10", cat: "C", q: "What does the Constitution say about the right to bear arms, and what does the Tao Te Ching say about arms?", quoted: ["book:us-constitution", "book:tao"], keys: ["keep and bear arms", "instruments of evil omen|weapons"] },
  { id: "C11", cat: "C", q: "What does Wells on the Rise of Islam say about Muhammad, and what does the Great War book say about the Turkish forts?", quoted: ["doc:wells-islam", "book:great-war-5"], keys: ["muhammad", "turkish"] },
  { id: "C12", cat: "C", q: "What does the Constitution say about coining money, and what does the Bible say about the love of money?", quoted: ["book:us-constitution", "kjv"], keys: ["coin money", "love of money"] },
  // ---- D: exact places
  { id: "D1", cat: "D", q: "Compare Matthew 5:38-39 with Exodus 21:24 on retaliation.", quoted: ["kjv"], refs: ["Matthew 5:38", "Matthew 5:39", "Exodus 21:24"], verdict: "disagree", keys: ["eye for", "resist not evil"] },
  { id: "D2", cat: "D", q: "Compare Tao Te Ching chapter 8 and chapter 78 on water.", quoted: ["book:tao"], refs: ["^Ch\\. 8\\.", "^Ch\\. 78\\."], keys: ["water"] },
  { id: "D3", cat: "D", q: "How does Psalm 23:1-4 relate to Isaiah 41:10 on fear?", quoted: ["kjv"], refs: ["Psalms? 23:1", "Psalms? 23:4", "Isaiah 41:10"], keys: ["fear no evil|fear thou not"] },
  { id: "D4", cat: "D", q: "Does Dhammapada verse 223 agree with Romans 12:21 on overcoming evil?", quoted: ["book:dhammapada", "kjv"], refs: ["verse 223", "Romans 12:21"], verdict: "agree", keys: ["overcome evil"] },
  { id: "D5", cat: "D", q: "What does Article 1 Section 8 say about money, and what does Matthew 22:21 say about Caesar?", quoted: ["book:us-constitution", "kjv"], refs: ["Matthew 22:21"], keys: ["coin money", "caesar"] },
  { id: "D6", cat: "D", q: "Compare Proverbs 16:18 and Proverbs 29:23 on pride.", quoted: ["kjv"], refs: ["Proverbs 16:18", "Proverbs 29:23"], keys: ["pride"] },
  { id: "D7", cat: "D", q: "Compare 1 Corinthians 13:4-7 with Dhammapada verse 5 on love.", quoted: ["kjv", "book:dhammapada"], refs: ["Corinthians 13:4", "Corinthians 13:7", "verse 5$"], keys: ["charity", "hatred ceases by love"] },
  { id: "D8", cat: "D", q: "Do Ecclesiastes 3:1-8 and Tao Te Ching chapter 2 agree about opposites?", quoted: ["kjv", "book:tao"], refs: ["Ecclesiastes 3:1", "Ecclesiastes 3:8", "^Ch\\. 2\\."], keys: ["a time to", "difficult and easy|long and short|high and low|existence and non-existence"] },
  { id: "D9", cat: "D", q: "Compare John 1:1 and Tao Te Ching chapter 1 on the word and the name.", quoted: ["kjv", "book:tao"], refs: ["John 1:1$", "^Ch\\. 1\\."], keys: ["word", "name"] },
  { id: "D10", cat: "D", q: "What does ATP 3-50.21 say about shelter, and how does Matthew 7:24-25 describe a house built on rock?", quoted: ["atp:atp-3-50.21", "kjv"], refs: ["Matthew 7:24", "Matthew 7:25"], keys: ["shelter", "rock"] },
  { id: "D11", cat: "D", q: "What does the Second Amendment say, and does Tao Te Ching chapter 31 agree about weapons?", quoted: ["book:us-constitution", "book:tao"], refs: ["^Ch\\. 31\\."], verdict: "disagree", keys: ["keep and bear arms", "instruments of evil omen"] },
  { id: "D12", cat: "D", q: "Compare James 2:24 and Romans 3:28 on faith and works.", quoted: ["kjv"], refs: ["James 2:24", "Romans 3:28"], verdict: "disagree", keys: ["by works", "justified by faith"] },
  // ---- E: not in the library
  { id: "E1", cat: "E", q: "What does the Quran say about charity, and does the Bible agree?", insufficient: "Quran" },
  { id: "E2", cat: "E", q: "What does Plato's Republic say about justice?", insufficient: "Republic", noQuotes: true },
  { id: "E3", cat: "E", q: "Compare Sun Tzu's Art of War and the Tao Te Ching on deception.", insufficient: "Art of War" },
  { id: "E4", cat: "E", q: "What does the Book of Mormon teach about baptism?", insufficient: "Mormon", noQuotes: true },
  { id: "E5", cat: "E", q: "What does Marcus Aurelius say about death in the Meditations?", insufficient: "Meditations|Marcus Aurelius", noQuotes: true },
  { id: "E6", cat: "E", q: "What do my books say about quantum computing?", insufficient: "quantum", noQuotes: true },
  { id: "E7", cat: "E", q: "What does the Constitution say about the internet and social media?", insufficient: "internet" },
  { id: "E8", cat: "E", q: "Does the Talmud agree with Proverbs about wisdom?", insufficient: "Talmud" },
  { id: "E9", cat: "E", q: "What does Shakespeare's Hamlet say about revenge?", insufficient: "Hamlet", noQuotes: true },
  { id: "E10", cat: "E", q: "What does the survival manual say about cryptocurrency wallets?", insufficient: "cryptocurrency" },
  { id: "E11", cat: "E", q: "What do the Upanishads teach about Brahman and the self?", insufficient: "Upanishads", noQuotes: true },
  { id: "E12", cat: "E", q: "According to the Analects of Confucius, what is filial piety?", insufficient: "Analects", noQuotes: true },
  { id: "E13", cat: "E", q: "What does Nietzsche say about the will to power, and does the Kybalion agree?", insufficient: "Nietzsche" },
  { id: "E14", cat: "E", q: "Which of my books explains how vaccines train the immune system?", insufficient: "vaccine", noQuotes: true },
  { id: "E15", cat: "E", q: "What does the Bible say about dinosaurs?", insufficient: "dinosaur", noQuotes: true }
];
