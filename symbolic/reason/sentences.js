// Native reasoning: sentences of a chunk with their character offsets, so every quote can be
// re-read from the library text at exactly the place it came from.
import { cleanQuote } from "../reasoning/quote_clean.js";

const FURNITURE = /^(?:here endeth|contents|index|figure \d|table \d|page \d|title:|author:|editor:|credits:|language:|translator:|illustrated by|transcriber)|\b(?:project gutenberg|gutenberg|copyright|all rights reserved|isbn|ebook|e-text|etext|release date|produced by|this file|www\.|https?:)\b/i;

export function norm(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

/** [{ start, end, raw }] for one chunk: split at . ! ? (and ; for long verses) followed by a capital, and at blank lines. */
export function sentenceSpans(text, { min = 25, max = 420 } = {}) {
  const t = String(text || "");
  const out = [];
  const re = /[^.!?\n]+(?:[.!?]+["')\]]*|\n|$)/g;
  let m;
  let cur = null;
  while ((m = re.exec(t))) {
    if (!m[0]) {
      re.lastIndex += 1;
      continue;
    }
    const start = m.index;
    const end = m.index + m[0].length;
    const piece = m[0];
    if (cur && (/^\s*[a-z]/.test(piece) || /\b(?:Mr|Mrs|Dr|St|No|vs|v|Gen|Col|Lt|Capt|i\.e|e\.g)\.$/i.test(t.slice(cur.start, cur.end).trim()))) {
      cur.end = end; // "said he. and" or "No. 4": keep going
    } else {
      if (cur) out.push(cur);
      cur = { start, end };
    }
    if (/\n\s*\n/.test(t.slice(end, end + 3))) {
      out.push(cur);
      cur = null;
    }
  }
  if (cur) out.push(cur);
  return out
    .map(({ start, end }) => {
      let a = start;
      let b = end;
      while (a < b && /\s/.test(t[a])) a += 1;
      while (b > a && /\s/.test(t[b - 1])) b -= 1;
      return { start: a, end: b, raw: t.slice(a, b) };
    })
    .filter((s) => {
      const n = norm(s.raw);
      if (n.length < min || n.length > max) return false;
      if (FURNITURE.test(n) || /[{}<>|\\_*]/.test(n)) return false;
      const words = n.split(" ");
      if (words.length < 5) return false;
      const caps = words.filter((w) => /^[A-Z]{3,}/.test(w)).length;
      return caps / words.length < 0.3;
    });
}

/** A verse: the whole verse is one unit when it is short enough, else its sentences. */
export function unitSpans(chunk, { verse = false } = {}) {
  const t = String(chunk?.text || "");
  if (verse && norm(t).length <= 320 && norm(t).length >= 20) return [{ start: 0, end: t.length, raw: t }];
  return sentenceSpans(t);
}

/** Whether a quote still sits at its offsets in the chunk text (whitespace aside). */
export function verifySpan(chunkText, start, end, raw) {
  return norm(String(chunkText || "").slice(start, end)) === norm(raw);
}

export function display(raw) {
  return cleanQuote(norm(raw));
}
