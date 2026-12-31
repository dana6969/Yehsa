// Decide when a question is about the texts, not a field note.
// No file access, so the phone shell can use the same check.
import { isExactRef } from "./library/exact_ref.js";
import { booksIn } from "./converse/context.js";

const SCRIPTURE_IDS = new Set(["book:tao", "book:gita", "book:dhammapada", "book:kybalion", "book:hermetica", "book:barddas", "book:kjv"]);

/** The question names a scripture book as what to read, rather than a field procedure. */
export function asksNamedScripture(raw) {
  const text = String(raw || "");
  if (/\b(how do i|how to|what should i|tourniquet|splint|frostbite|bleeding|dehydration|survival manual|first aid|\batp\b)\b/i.test(text)) return false;
  // "Tell me about read the Bible" asks how reading works in Yehsa, not for a verse.
  if (/\b(reading scripture|read the bible|how (?:does|do) (?:reading|yehsa)|(?:bible|scripture|texts?) in yehsa)\b/i.test(text)
    && !/\b\d{1,3}:\d{1,3}\b/.test(text)
    && !/\bwhat does\b/i.test(text)
    && !/\bon\b/i.test(text)) return false;
  return booksIn(text).some((book) => SCRIPTURE_IDS.has(book.id));
}

export function isFieldLightQuestion(raw) {
  return /\b(daylight|sunlight|hours of light|summer light|winter dark|arctic|tundra|headlamp|camp(?:site)? light|field light|night light)\b/i.test(String(raw || ""));
}

export function isSpiritualQuestion(raw) {
  const text = String(raw || "");
  if (isFieldLightQuestion(text)) return false;
  if (/\b(life-threatening|tourniquet|splint|dehydration|frostbite|nosebleed|choking|cpr|seizure)\b/i.test(text)) return false;
  if (/\b(meaning of life|purpose of life|why are we here|why do we live|what is the soul|what is god|what is the tao|tao|afterlife|scripture|spiritual|hermetica|hermes|barddas|druid|gita|dhammapada|kybalion|kjv)\b/i.test(text)) return true;
  if (/\b\d{1,3}:\d{1,3}\b/.test(text) && /\b(genesis|exodus|psalm|matthew|mark|luke|john|isaiah|proverbs)\b/i.test(text)) return true;
  if (/\b(grief|grieving|heartbroken|why am i angry|anger at life)\b/i.test(text) && !/\b(willow|plantain|yarrow|water|wound|bleed)\b/i.test(text)) return true;
  if (/\bwhat is light\b/i.test(text)) return true;
  if (/\bwhat is (?:a |the )?(?:soul|spirit|heaven|salvation)\b/i.test(text)) return true;
  return false;
}

export function routesToSpiritual(raw, parsed) {
  if (isFieldLightQuestion(raw)) return false;
  if (/\b(life-threatening|tourniquet|splint|dehydration|frostbite)\b/i.test(String(raw || ""))) return false;
  // "Tao Te Ching 59:2", "1 Kings 3:9": an exact place in a Library book always reads the scripture index.
  return isSpiritualQuestion(raw) || parsed?.domain === "spiritual" || isExactRef(raw);
}
