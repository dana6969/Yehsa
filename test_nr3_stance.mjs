// nr3: stance labels must never invert what a passage means. Real passages from the bundled library
// where a naive cue (a nearby word, "shall", a leading verb, a negative word) flips the reading.
// Each case: the passage, the subject, and the allowed polarity (+1 favour, -1 against, 0 no label).
// "never" lists a polarity that would be a wrong claim; a hedge (0) is always allowed there.
import assert from "node:assert/strict";
import test from "node:test";
import { stanceOn } from "./symbolic/reason/stance.js";
import { contentStems } from "./symbolic/reason/claims.js";

const S = (w) => contentStems(w)[0];
// [passage, subject, expected | { never }]
const CASES = [
  // consequence framing = a warning against the subject
  ["Killing these Must breed but anguish, Krishna!", "killing", -1],
  ["From lust comes grief, from lust comes fear; he who is free from lust knows neither grief nor fear.", "lust", -1],
  ["Pride goeth before destruction, and an haughty spirit before a fall.", "pride", -1],
  ["When pride cometh, then cometh shame: but with the lowly is wisdom.", "pride", -1],
  ["Hatred stirreth up strifes: but love covereth all sins.", "hatred", -1],
  ["Hatred stirreth up strifes: but love covereth all sins.", "love", 1],
  ["When gold and jade fill the hall, their possessor cannot keep them safe. When wealth and honours lead to arrogancy, this brings its evil on itself.", "arrogancy", -1],
  ["A man's pride shall bring him low: but honour shall uphold the humble in spirit.", "pride", { never: 1 }],
  // praise of softness, weakness, water (no word list may call it disapproval)
  ["There is nothing in the world more soft and weak than water, and yet for attacking things that are firm and strong there is nothing that can take precedence of it", "water", { never: -1 }],
  ["There is nothing in the world more soft and weak than water, and yet for attacking things that are firm and strong there is nothing that can take precedence of it", "weak", { never: -1 }],
  ["Therefore the place of what is firm and strong is below, and that of what is soft and weak is above.", "soft", { never: -1 }],
  ["Man at his birth is supple and weak; at his death, firm and strong.", "weak", { never: -1 }],
  ["The highest excellence is like (that of) water.", "water", 1],
  // what something is said to be
  ["Those sharp weapons are instruments of evil omen, and not the instruments of the superior man", "weapons", -1],
  ["Now arms, however beautiful, are instruments of evil omen, hateful, it may be said, to all creatures.", "arms", -1],
  ["And the tongue is a fire, a world of iniquity: so is the tongue among our members", "tongue", -1],
  ["For in much wisdom is much grief: and he that increaseth knowledge increaseth sorrow.", "wisdom", -1],
  ["Wisdom is the principal thing; therefore get wisdom: and with all thy getting get understanding.", "wisdom", 1],
  ["Happy is the man that findeth wisdom, and the man that getteth understanding.", "wisdom", 1],
  ["Blessed are the meek: for they shall inherit the earth.", "meek", 1],
  ["For rulers are not a terror to good works, but to the evil.", "rulers", 0],
  // prohibitions, refusals, orders, protections
  ["Thou shalt not steal.", "steal", -1],
  ["Let him that stole steal no more: but rather let him labour, working with his hands the thing which is good", "steal", -1],
  ["But I say unto you, Swear not at all; neither by heaven; for it is God's throne:", "swear", -1],
  ["Lord of Hearts, And sighing, 'I will not fight!' held silence then.", "fight", -1],
  ["Therefore, O Prince! Fight! vanquish foes!", "fight", 1],
  ["But I say unto you, Love your enemies, bless them that curse you", "love", 1],
  ["Thou shalt not avenge, nor bear any grudge against the children of thy people, but thou shalt love thy neighbour as thyself", "love", 1],
  ["A well regulated Militia, being necessary to the security of a free State, the right of the people to keep and bear Arms, shall not be infringed.", "weapons", 1],
  ["Let, therefore, no man love anything; loss of the beloved is evil.", "love", { never: 1 }],
  ["Cease from anger, and forsake wrath: fret not thyself in any wise to do evil.", "anger", -1],
  ["He who holds back rising anger like a rolling chariot, him I call a real driver", "anger", -1],
  ["Let a man overcome anger by love, let him overcome evil by good", "anger", -1],
  ["Be not overcome of evil, but overcome evil with good.", "evil", -1],
  ["If a man's thoughts are not dissipated, if his mind is not perplexed, if he has ceased to think of good or evil, then there is no fear for him while he is watchful.", "evil", 0],
  ["he should keep his thought away from evil", "evil", -1],
  // no label: plain mentions, questions, conditions, future tense, quoted rules, objects of other verbs
  ["and be baptized with the baptism that I am baptized with?", "baptism", 0],
  ["standing alone, and undergoing no change, reaching everywhere and in no danger", "change", 0],
  ["But in chusing the President, the Votes shall be taken by States, the Representation from each State having one Vote", "president", 0],
  ["but no Appropriation of Money to that Use shall be for a longer Term than two Years", "money", 0],
  ["a man should purge himself from all the troubles of the mind", "mind", { never: 1 }],
  ["Kindling should be laid over the tinder so that some spaces are left for air", "tinder", 0],
  ["No Soldier shall, in time of peace be quartered in any house, without the consent of the Owner", "soldier", 0],
  ["nation shall not lift up sword against nation, neither shall they learn war any more.", "sword", { never: 1 }],
  ["he who is free from pleasure knows neither grief nor fear", "fear", { never: 1 }],
  ["Store sealed jars in a cool, dark place and use them within a year.", "sealed", 0],
  ["Then saith he unto them, Render therefore unto Caesar the things which are Caesar's", "caesar", 0],
  ["the wise, the intelligent, the learned, the much enduring, the dutiful, the elect", "learned", 0],
  ["Ye have heard that it was said by them of old time, Thou shalt not commit adultery:", "adultery", 0],
  ["If thou have no delight in her, then thou shalt let her go whither she will", "delight", 0],
  ["The wise mind takes no pleasure, Kunti's Son! In such as those", "mind", 0],
  ["He that loveth silver shall not be satisfied with silver; nor he that loveth abundance with increase: this is also vanity.", "silver", { never: 1 }],
  ["Not always did the German submarines themselves succeed in escaping unharmed", "submarines", 0],
  ["So shall the knowledge of wisdom be unto thy soul: when thou hast found it, then there shall be a reward", "wisdom", { never: -1 }],
  ["Rainwater and water collected from plants is usually safe for drinking", "water", { never: -1 }],
  ["These am I, free from passion and desire; Yet am I right desire in all who yearn", "desire", -1],
  ["Ye see then how that by works a man is justified, and not by faith only.", "works", 1],
  ["Ye see then how that by works a man is justified, and not by faith only.", "faith", -1],
  ["faith, if it hath not works, is dead, being alone.", "works", { never: -1 }],
  ["Fear not them which kill the body, but are not able to kill the soul", "kill", { never: 1 }]
];

test("stance labels on real passages never flip meaning", () => {
  const bad = [];
  for (const [text, subject, want] of CASES) {
    const got = stanceOn(text, S(subject)).pol;
    const ok = typeof want === "number" ? got === want : got !== want.never;
    if (!ok) bad.push(`${subject} in "${text.slice(0, 60)}": got ${got}, want ${JSON.stringify(want)}`);
  }
  assert.deepEqual(bad, []);
});

test("means: negation on the verb ('does not cease by hatred') is not-means", () => {
  assert.equal(stanceOn("For hatred does not cease by hatred at any time: hatred ceases by love, this is an old rule.", S("hatred")).pol, -1);
  assert.equal(stanceOn("hatred ceases by love", S("love")).pol, 1);
});

test("a stance read from words the passage gives to another speaker is not that speaker's", async () => {
  const { sideStance } = await import("./symbolic/reason/verdict.js");
  const text = "Sanjaya. So spake Arjuna to the Lord of Hearts, And sighing,'I will not fight!' held silence then.";
  const asKrishna = sideStance([{ id: "g1", text }], [S("fight")], "Krishna");
  assert.equal(asKrishna.get(S("fight")), undefined);
  const plain = sideStance([{ id: "g1", text }], [S("fight")]);
  assert.equal(plain.get(S("fight")).pick.voice, "Arjuna");
});

test("conditions: the main clause is read, a supposed saying is not", () => {
  assert.equal(stanceOn("If a man would hasten towards the good, he should keep his thought away from evil", S("evil")).pol, -1);
  assert.equal(stanceOn("If this day thou say'st, Relying on thyself, \"I will not fight!\" Vain will the purpose prove!", S("fight")).pol, 0);
  assert.equal(stanceOn("When wealth and honours lead to arrogancy, this brings its evil on itself.", S("arrogance")).pol, -1);
  assert.equal(stanceOn("Only by pride cometh contention: but with the well advised is wisdom.", S("pride")).pol, -1);
});

test("names: 'Alexander the coppersmith' is neither Alexandria nor an order", () => {
  assert.equal(stanceOn("Alexander the coppersmith did me much evil: the Lord reward him according to his works:", S("alexandria")).pol, 0);
  assert.equal(stanceOn("Alexander the coppersmith did me much evil", S("alexander")).pol, 0);
});

test("audit fixes: statements, lists, 'X of Y', archaic negative orders, loose means", () => {
  assert.notEqual(stanceOn("Therefore the sage desires what (other men) do not desire, and does not prize things difficult to get", S("desire")).how, "forbid");
  assert.equal(stanceOn("remember that thou art like unto them, and do not kill, nor cause slaughter.", S("kill")).pol, -1);
  assert.equal(stanceOn("Fear thou not; for I am with thee: be not dismayed; for I am thy God", S("fear")).pol, -1);
  assert.equal(stanceOn("And now abideth faith, hope, charity, these three; but the greatest of these is charity.", S("charity")).how === "command", false);
  assert.equal(stanceOn("For the love of money is the root of all evil", S("love")).pol, 0);
  assert.equal(stanceOn("And all the people that heard him, and the publicans, justified God, being baptized with the baptism of John.", S("baptism")).pol, 0);
  assert.notEqual(stanceOn("Knowing that a man is not justified by the works of the law, but by the faith of Jesus Christ", S("faith")).pol, -1);
});

test("'the love of money is the root of all evil' labels neither love nor money", () => {
  assert.equal(stanceOn("For the love of money is the root of all evil", S("money")).pol, 0);
});
