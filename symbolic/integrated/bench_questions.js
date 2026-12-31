// The fixed question set for the integrated-answer benchmark (box and phone use the same list).
// Ordinary indexed questions: field notes + manuals, scripture, and the law/history books.
// core: a test the core answer must pass (symbol, kind or title). onTopic: words an added library
// passage must contain to count as on-topic; a passage without them counts as a wrong addition.
export const BENCH_QUESTIONS = [
  { id: "fire-nomatch", q: "how to start a fire without matches", core: /fire/i, onTopic: /\b(fire|tinder|spark|ferro|flint|friction|ignit)/i },
  { id: "debris", q: "how to build a debris shelter", core: /debris/i, onTopic: /\b(debris|shelter|ridgepole|insulat|leaves)/i },
  { id: "north", q: "how do I find north without a compass", core: /direction|north|nav/i, onTopic: /\b(north|polaris|star|sun|shadow)/i },
  { id: "signal", q: "how do I signal for rescue", core: /signal/i, onTopic: /\b(signal|mirror|whistle|smoke|rescue|aircraft)/i },
  { id: "fish", q: "how do I catch fish", core: /fish/i, onTopic: /\bfish/i },
  { id: "snare", q: "how do I make a snare", core: /snare|trap/i, onTopic: /\b(snare|trap|noose)/i },
  { id: "snow", q: "how do I stay warm in snow", core: /cold|warm|snow|hypotherm|shelter/i, onTopic: /\b(snow|warm|cold|insulat)/i },
  { id: "hypothermia", q: "how do I treat hypothermia", core: /hypotherm/i, onTopic: /\b(hypotherm|warm|cold)/i },
  { id: "fire-rain", q: "how do I build a fire in the rain", core: /fire/i, onTopic: /\b(fire|dry|tinder|wood)/i },
  { id: "desert-water", q: "how do I find water in the desert", core: /water|desert/i, onTopic: /\bwater/i },
  { id: "bowline", q: "how do I tie a bowline", core: /bowline|knot/i, onTopic: /\b(bowline|knot|loop)/i },
  { id: "debris-vs-leanto", q: "how do I build a lean-to", core: /lean|shelter/i, onTopic: /\b(lean-to|shelter|ridgepole)/i },
  { id: "tao-water", q: "what does the tao say about water", core: /tao/i, onTopic: /\bwater/i, book: /tao/i },
  { id: "dhamma-anger", q: "what does the dhammapada say about anger", core: /dhammapada/i, onTopic: /\b(anger|angry|wrath)/i, book: /dhammapada/i },
  { id: "kyb-vibration", q: "what does the kybalion say about vibration", core: /kybalion/i, onTopic: /\bvibrat/i, book: /kybalion/i },
  { id: "bible-love", q: "what does the bible say about love", core: /bible|kjv/i, onTopic: /\blov/i, book: /bible|kjv/i },
  { id: "forgive", q: "what do the scriptures say about forgiveness", core: /forgiv/i, onTopic: /\bforgiv/i },
  { id: "courage", q: "what do the sacred texts say about courage", core: /courage|fear not|be strong|valou?r/i, onTopic: /\b(courage|fear|brave|strong|valour|valor)/i },
  { id: "gita-duty", q: "what does the bhagavad gita say about duty", core: /gita/i, onTopic: /\b(duty|duties|work|action|deed)/i, book: /gita/i },
  { id: "tao-soft", q: "what does the tao say about the soft overcoming the hard", core: /tao/i, onTopic: /\b(soft|weak|hard|strong)/i, book: /tao/i },
  { id: "const-president", q: "what does the constitution say about the president", core: /constitution|president/i, onTopic: /\bpresident/i, book: /constitution/i },
  { id: "const-congress", q: "what powers does congress have in the constitution", core: /congress/i, onTopic: /\b(congress|power)/i, book: /constitution/i },
  { id: "verdun", q: "what happened at verdun in the great war", core: /verdun/i, onTopic: /\bverdun/i, book: /great war/i },
  { id: "submarine", q: "what does the story of the great war say about submarines", core: /submarine/i, onTopic: /\bsubmarine/i, book: /great war/i }
];
