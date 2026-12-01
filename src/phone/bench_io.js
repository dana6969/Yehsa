// The phone side of the integrated-answer benchmark: the same offline Ask core the Ask tab runs
// (askField with the meaning matcher, then downloaded documents), the integrated library passages,
// memory read from /proc, and a fetch counter so any network use shows (it must stay 0).
// Opened only from About > Developer > AI speed test. Never at launch.
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system";
import books from "../../symbolic_memory/books_index.json";
import { askField } from "../../symbolic/phone_field.js";
import { expandParaphrase } from "../../symbolic/paraphrase.js";
import { parseQuestion } from "../../symbolic/question_parse.js";
import { routesToSpiritual } from "../../symbolic/spiritual_route.js";
import { quoteSpiritual } from "../../symbolic/spiritual_quote.js";
import { loadScriptureIndex } from "./scripture_index";
import { prepareMeaning } from "./meaning_provider";
import { documents, questionVector } from "./documents.js";
import { libraryPassages } from "./grounded_provider.js";
import { loadBook } from "./library_source.js";
import { plainBookAnswer, plainBookRoute } from "../../symbolic/library/plain_book.js";
import { routeAsk } from "../../symbolic/reasoning/ask_route.js";
import { libraryEntriesNow } from "./library_source.js";
import { savedDocs } from "./reasoning_sources.js";
import { reasonOnPhone } from "./reason_provider.js";

function kb(text, key) {
  const m = String(text || "").match(new RegExp(`${key}:\\s+(\\d+)\\s*kB`));
  return m ? Number(m[1]) * 1024 : null;
}

let lastMem = null;
/** Reads /proc (Android). Async, so the bench refreshes it between questions; memory() returns the last reading. */
export async function readMemory() {
  if (Platform.OS !== "android") return null;
  try {
    const [status, info] = await Promise.all([
      FileSystem.readAsStringAsync("file:///proc/self/status"),
      FileSystem.readAsStringAsync("file:///proc/meminfo")
    ]);
    lastMem = { rssBytes: kb(status, "VmRSS"), availBytes: kb(info, "MemAvailable"), totalBytes: kb(info, "MemTotal") };
  } catch {
    lastMem = null;
  }
  return lastMem;
}

export async function storageReport() {
  const out = { freeBytes: null };
  try {
    out.freeBytes = await FileSystem.getFreeDiskStorageAsync();
  } catch {
    out.freeBytes = null;
  }
  return out;
}

/** The Ask tab's offline core for one question (no session memory, no learned notes, no web). */
export async function coreAnswer(text) {
  // Same order as the Ask tab: a topic in a plain bundled book is answered from that book (routeAsk).
  const plain = plainBookRoute(text);
  if (plain) {
    const got = plainBookAnswer(plain, await loadBook(plain.entry.id).catch(() => null));
    if (got) return got;
  }
  const spiritual = routesToSpiritual(text, parseQuestion(expandParaphrase(text)));
  let spiritualIndex = spiritual ? await loadScriptureIndex() : null;
  const lexical = askField(text, books.passages, { spiritualIndex });
  let found = lexical;
  if (!(lexical?.settled && lexical.answered && !documents.names(text))) {
    let meaning = null;
    try {
      meaning = await prepareMeaning(text, {
        replies: [lexical?.text, spiritualIndex ? quoteSpiritual(text, spiritualIndex.passages || spiritualIndex)?.hits?.[0]?.text : null].filter(Boolean),
        spiritual,
        loadScripturePassages: loadScriptureIndex
      });
    } catch {
      meaning = null;
    }
    if (meaning) {
      if (meaning.scripture && !spiritualIndex) spiritualIndex = await loadScriptureIndex();
      found = askField(text, books.passages, { spiritualIndex, meaning });
    }
  }
  try {
    const fromDoc = await documents.answer(text, { queryVector: questionVector(text), notesAnswered: found?.answered === true });
    if (fromDoc) return fromDoc;
  } catch {
    // the notes' answer stands
  }
  return found;
}

/** Wraps fetch for the run: every request is counted and refused. Returns { count(), restore() }. */
export function blockNetwork() {
  const real = globalThis.fetch;
  let n = 0;
  globalThis.fetch = async (url) => {
    n += 1;
    throw new Error(`Blocked during the speed test: ${String(url).slice(0, 60)}`);
  };
  return { count: () => n, restore: () => { globalThis.fetch = real; } };
}

/** The reasoning cases (symbolic/reason/bench_reason.js): the Ask tab's route, then the reasoner. */
export function reasonBenchIo() {
  const now = () => (globalThis.performance?.now ? globalThis.performance.now() : Date.now());
  const route = (q) => routeAsk(q, { entries: libraryEntriesNow(), docs: savedDocs() });
  return {
    now,
    routeKind: (q) => route(q)?.kind || null,
    core: (q) => coreAnswer(q),
    async reason(q) {
      const r = route(q);
      if (!r?.plan) return { route: r?.kind || null, result: null, meaning: false };
      // No budget here: the bench measures the full time; Ask itself stops at 2.5 s.
      const got = await reasonOnPhone(q, r.plan, { budgetMs: 60000, now });
      await readMemory();
      return { route: r.kind, result: got?.result || null, meaning: Boolean(got?.meaning) };
    }
  };
}

export function benchIo({ fuse = null } = {}) {
  const now = () => (globalThis.performance?.now ? globalThis.performance.now() : Date.now());
  return {
    now,
    memory: () => lastMem,
    async core(q) {
      const r = await coreAnswer(q);
      await readMemory();
      return r;
    },
    async ground(q, core) {
      // No budget here: the bench measures the full time; Ask itself stops at 1.5 s.
      const got = await libraryPassages(q, core, { budgetMs: 60000, now });
      await readMemory();
      return got?.composed || { quotes: [], lead: core?.text || null, text: core?.text || null, reason: "none" };
    },
    fuse
  };
}
