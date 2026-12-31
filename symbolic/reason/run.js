// The reasoning run shared by the phone (src/phone/reason_provider.js), the box CLI and the speed
// test: plan -> candidates -> one batch of sentence vectors -> compose -> reader pages. The caller
// supplies the I/O (library, embedder, vector cache, reader books, clock); nothing here loads a file
// or touches the network. Every ms value is a reading of the caller's clock.
import { contentStems } from "./claims.js";
import { evidenceVectors, reasonCandidates, reasonCompose } from "./reason.js";
import { locatePage } from "./locate.js";

/**
 * io: {
 *   lib: { verses, plain, scripture },
 *   queryVector(question) -> Promise<Float32Array|null>     (null: words only)
 *   passageVectors(texts) -> Promise<void>                    (fills the cache read by passageVector)
 *   passageVector(text) -> Float32Array|null
 *   book(readerId) -> Promise<book|null>                       (reader pages for verse quotes)
 *   now() -> ms
 * }
 */
// v6: "what does Wells write about Rome" with two saved Wells documents: the one whose text is about
// the asked subject, when only one clearly is; otherwise neither is quoted and the answer says so.
export function pickOneOf(plan, lib) {
  if (!plan?.intents?.some((it) => it.oneOf)) return plan;
  const out = { ...plan, intents: plan.intents.map((it) => ({ ...it })), sources: [...plan.sources], described: [...(plan.described || [])] };
  for (const it of out.intents) {
    if (!it.oneOf) continue;
    const focus = new Set(it.focus || []);
    const scored = it.oneOf.cands.map((c) => {
      const src = (lib?.plain || []).find((p) => p.id === c.id);
      let score = 0;
      for (const ch of src?.chunks || []) {
        const n = new Set(contentStems(ch.text).filter((w) => focus.has(w))).size;
        score += n * n;
      }
      return { c, score };
    }).sort((a, b) => b.score - a.score);
    const [best, next] = scored;
    if (best && ((best.score >= 2 && !next?.score) || (best.score >= 4 && best.score >= 3 * next.score))) {
      it.sources = [...new Set([best.c.id, ...it.sources])];
      if (!out.sources.some((s) => s.id === best.c.id)) out.sources.push(best.c);
      out.described = out.described.filter((d) => d !== it.oneOf.name);
    }
    delete it.oneOf;
  }
  return out;
}

// Vector work is capped by how many calls the plan asks for, not by the clock.
// A slow phone therefore reads the same passages as an idle one.
const MAX_VECTOR_CALLS = 256;

export async function runReasoning(planIn, io) {
  const plan = pickOneOf(planIn, io.lib);
  const now = io.now || (() => Date.now());
  const t0 = now();
  let calls = 0;
  const allowVector = () => {
    if (calls >= MAX_VECTOR_CALLS) return false;
    calls += 1;
    return true;
  };
  let qv = null;
  if (io.queryVector && allowVector()) qv = await io.queryVector(plan.question).catch(() => null);
  // Each part of a several-part question gets its own meaning vector, so one part's subject (and the
  // sense of a shared word, "arms" as weapons or as limbs) does not steer the passages read for another.
  let iv = null;
  // v5: every part (one-part questions too) is read by its own subject as the user wrote it ("how to
  // turn away wrath"), without the source names and question frame, so the passage that answers it
  // ranks above passages that only share a word.
  if (qv && io.queryVector) {
    iv = [];
    for (const it of plan.intents) {
      if (!allowVector()) { iv.push(null); continue; }
      // A part that only points back ("does the Bible agree with it?") is read with what it points to:
      // its quoted line, or the part before.
      const own = new Set(contentStems(it.text));
      const ii = plan.intents.indexOf(it);
      const prev = plan.intents[ii - 1];
      const aboutStems = new Set(contentStems(it.about || ""));
      const text = it.about && !it.focusBy && !it.lines?.length && it.focus.some((f) => aboutStems.has(f)) ? it.about
        : it.focus.some((f) => own.has(f)) ? it.text
        : it.lines?.length ? it.lines.join(" ")
          : prev ? `${prev.lines?.length ? prev.lines.join(" ") : prev.text} ${it.text}` : it.text;
      // eslint-disable-next-line no-await-in-loop
      iv.push(text === plan.question ? qv : await io.queryVector(text).catch(() => null));
    }
  }
  // v7: each named book in a premise-listing question is retrieved by its stated theme, not the mixed either/or.
  let themeVectors = null;
  if (qv && io.queryVector && plan.intents.some((it) => it.themeOf)) {
    themeVectors = [];
    for (const it of plan.intents) {
      const map = {};
      for (const [id, theme] of Object.entries(it.themeOf || {})) {
        if (!allowVector()) break;
        // eslint-disable-next-line no-await-in-loop
        map[id] = await io.queryVector(theme).catch(() => null);
      }
      themeVectors.push(map);
    }
  }
  const t1 = now();
  const gathered = reasonCandidates(plan, io.lib, { queryVector: qv, intentVectors: iv, themeVectors });
  const t2 = now();
  const need = gathered.needVectors;
  let embedded = 0;
  if (qv && need.length && io.passageVectors && allowVector()) {
    await io.passageVectors(need).catch(() => null);
    embedded = need.length;
  }
  // Subject words of a comparison asked in different words ("pride" and "haughty"): one vector each
  // (a few words, inside the step cap) so the verdict compares the same subject on both sides.
  let termSim = null;
  const subjects = new Map();
  if (qv && plan.intents.length) {
    const qwords = String(plan.question || "").split(/[^A-Za-z']+/).filter(Boolean);
    for (const it of plan.intents) {
      for (const t of [...(it.focus || []), ...Object.values(it.focusBy || {}).flat()]) {
        if (subjects.has(t) || subjects.size >= 6) continue;
        const w = qwords.find((x) => contentStems(x.toLowerCase())[0] === t);
        if (w) subjects.set(t, w.toLowerCase());
      }
    }
  }
  if (subjects.size >= 2 && io.queryVector && calls < MAX_VECTOR_CALLS) {
    const vec = new Map();
    for (const [t, w] of subjects) {
      if (!allowVector()) break;
      // eslint-disable-next-line no-await-in-loop
      const v = await io.queryVector(w).catch(() => null);
      if (v) vec.set(t, v);
    }
    termSim = (a, b) => {
      const x = vec.get(a);
      const y = vec.get(b);
      if (!x || !y) return null;
      let d = 0;
      let nx = 0;
      let ny = 0;
      for (let i = 0; i < x.length; i += 1) { d += x[i] * y[i]; nx += x[i] * x[i]; ny += y[i] * y[i]; }
      return nx && ny ? d / Math.sqrt(nx * ny) : null;
    };
  }
  const t3 = now();
  const pv = (t) => (io.passageVector ? io.passageVector(t) : null);
  const result = reasonCompose(plan, gathered, { queryVector: qv, passageVector: pv, vectorOf: evidenceVectors(io.lib.scripture, pv), termSim, mode: io.mode });
  const t4 = now();
  if (io.book) {
    for (const p of result.passages) {
      if (p.page || !p.readerId) continue;
      // eslint-disable-next-line no-await-in-loop
      const book = await io.book(p.readerId).catch(() => null);
      const page = book ? locatePage(book, p.text) : null;
      if (page) p.page = page;
    }
    for (const c of result.citations) c.page = c.page || result.passages[c.n - 1]?.page || null;
    const first = result.passages.find((p) => p.readerId);
    if (first && result.reader) result.reader = { ...result.reader, bookId: first.readerId, page: first.page || 1 };
  }
  const t5 = now();
  return {
    result,
    meaning: Boolean(qv),
    embedded,
    ms: { queryVector: t1 - t0, gather: t2 - t1, embed: t3 - t2, compose: t4 - t3, locate: t5 - t4, total: t5 - t0, firstUseful: t4 - t0 }
  };
}
