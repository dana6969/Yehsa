// The reasoning run shared by the phone (src/phone/reason_provider.js), the box CLI and the speed
// test: plan -> candidates -> one batch of sentence vectors -> compose -> reader pages. The caller
// supplies the I/O (library, embedder, vector cache, reader books, clock); nothing here loads a file
// or touches the network. Every ms value is a reading of the caller's clock.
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
 *   deadline: ms on now()'s clock after which vectors are skipped (words only), optional
 * }
 */
export async function runReasoning(plan, io) {
  const now = io.now || (() => Date.now());
  const t0 = now();
  let qv = null;
  if (io.queryVector && !(io.deadline && now() > io.deadline)) qv = await io.queryVector(plan.question).catch(() => null);
  const t1 = now();
  const gathered = reasonCandidates(plan, io.lib, { queryVector: qv });
  const t2 = now();
  const need = gathered.needVectors;
  let embedded = 0;
  if (qv && need.length && io.passageVectors && !(io.deadline && now() > io.deadline)) {
    await io.passageVectors(need).catch(() => null);
    embedded = need.length;
  }
  const t3 = now();
  const pv = (t) => (io.passageVector ? io.passageVector(t) : null);
  const result = reasonCompose(plan, gathered, { queryVector: qv, passageVector: pv, vectorOf: evidenceVectors(io.lib.scripture, pv) });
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
