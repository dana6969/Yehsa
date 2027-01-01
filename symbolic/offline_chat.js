// The optional model is separate from network providers. Never retry a private question online.
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";
import { answerClock, structureReply } from "./production_ask.js";
import { calculate } from "./calculator.js";
import { base64ToBytes } from "./meaning/int8_index.js";
import { isEmergency } from "./emergency_cue.js";

// Safety questions stay on Ask / SOS. The optional model never answers them.
const SAFETY_HOLD = /\b(lost|bleeding|bleed|hypotherm\w*|frostbite|frostbitten|snake ?bite|purify|cloudy|through the ice|dehydrated|drown|tourniquet|cpr|not breathing|in the rain)\b/i;

export function safetyHold(question) {
  const text = String(question || "");
  return isEmergency(text) || SAFETY_HOLD.test(text);
}

export const MODEL_URL = "https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/09816acd5d99df7be770d85ea30822623dab342c/SmolLM2-135M-Instruct-Q4_K_M.gguf";
export const MODEL_BYTES = 105454432;
const digest = "2e8040ceae7815abe0dcb3540b9995eaa1fa0d2ca9e797d0a635ae4433c68c2d";

export async function verifyPack(size, read) {
  if (size !== MODEL_BYTES) return false;
  const hash = sha256.create();
  for (let start = 0; start < size; start += 524288) {
    const length = Math.min(524288, size - start);
    const bytes = base64ToBytes(await read(start, length));
    if (bytes.length !== length) return false;
    hash.update(bytes);
  }
  return bytesToHex(hash.digest()) === digest;
}

export function localMessages(question, note) {
  return [
    { role: "system", content: "Answer briefly in the language of the question. Use the supplied note when present. If unsure, say so." },
    { role: "user", content: note ? `Note: ${note}\nQuestion: ${question}` : question }
  ];
}

export async function offlineAnswer(question, note, generate) {
  const text = String(question || "").trim();
  if (!text) throw new Error("Enter a question first.");
  if (text.length > 2000) throw new Error("Shorten the question or note.");
  const time = answerClock(text);
  if (time) return { source: "Device clock", text: time };
  if (note) {
    if (/^(?:read|show)(?: my| the| this)? note[.!?]*$/i.test(text)) return { source: "Saved note", text: note };
    // Quote an explicit location statement verbatim. Do not infer a location.
    const subject = /^where is (.{1,120}?)\??$/i.exec(text)?.[1]?.toLowerCase();
    if (subject) {
      const matches = note.replace(/([.!?])\s+/g, "$1\n").split(/\n+/).map(line => line.trim()).filter(line => line.toLowerCase().startsWith(subject + " is "));
      if (matches.length) return { source: "Saved note", text: matches.join("\n") };
    }
  }
  const math = calculate(text);
  if (math?.text) return { source: "Calculator", text: math.text };
  const reasoning = structureReply(text);
  if (reasoning) return { source: "From your assumptions", text: reasoning.text };
  if (safetyHold(text)) {
    return { source: "Ask Yehsa", text: "Ask Yehsa or use SOS for this. The optional offline model does not answer safety questions. Nothing was sent." };
  }
  if ((note || "").length > 3000) throw new Error("length");
  const answer = await generate(localMessages(text, note));
  if (!answer?.trim()) throw new Error("The model returned no answer.");
  return { source: "Offline model · unverified", text: answer.trim() };
}
