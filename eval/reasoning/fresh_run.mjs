// Scores the native reasoning layer on eval/reasoning/fresh_set.mjs (box, x86 node; NOT phone numbers).
// Usage: node eval/reasoning/fresh_run.mjs [out.json] [--words-only] [--set2] [--only=id,id]
// Per item: route (reasoned), sources (every expected source quoted), refs (every expected place
// cited), verdict, insufficient ("Not enough evidence" + the name), truthful completeness line, key
// coverage (share of key regexes found in quotes + analysis). Fully correct = every check passes and
// coverage >= 2/3. Wrong = a named-source / ref / verdict / insufficiency check fails, or an untrue
// completeness line, or a universal problem (unverified quote, bad [n], misattribution).
import fs from "fs";
import os from "os";
import { makeEngine } from "./box_engine.mjs";
import { universalProblems } from "./checks.mjs";
import { FRESH_SET } from "./fresh_set.mjs";
import { FRESH_SET_2 } from "./fresh_set2.mjs";
import { FRESH_SET_3 } from "./fresh_set3.mjs";

const outFile = process.argv.slice(2).find((a) => !a.startsWith("--")) || null;
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",") || null;
const engine = await makeEngine(process.argv.includes("--words-only") ? { meaning: false } : {});
const titles = [...new Set([...engine.lib.verses.values(), ...engine.lib.plain].map((s) => s.title))];
const isKjv = (id) => id === "book:kjv" || String(id).startsWith("scripture:");

const rows = [];
const SET = process.argv.includes("--set3") ? FRESH_SET_3 : process.argv.includes("--set2") ? FRESH_SET_2 : FRESH_SET;
// Wrong claims (the headline number): something Yehsa states that the passages or the library do not
// support. A hedge ("not clear", no label) is never a wrong claim.
const LIB_TITLES = /\b(?:Tao Te Ching|Tao|Gita|Bhagavad|Dhammapada|Kybalion|Bible|Proverbs|Psalms?|Matthew|Romans|James|Ecclesiastes|Exodus|Isaiah|John|Genesis|Leviticus|Hermetica|Thrice-Greatest Hermes|Barddas|Constitution|Great War|ATP|survival manual|Library)\b/i;
function wrongClaims(item, r, got) {
  const out = [];
  if (!r) return out;
  const analysis = (r.reasoning?.analysis || []).map((a) => a.text);
  const sections = (r.sections || []).slice(1).filter((s) => !/^From the sources/.test(s.title || ""));
  const said = [...analysis, ...sections.map((s) => s.text)].join("\n");
  const verdicts = said.match(/Verdict:[^\n•]*/g) || [];
  if (item.verdict === "agree" && verdicts.some((v) => /^Verdict: (?:they disagree|partly)/.test(v))) out.push("verdict says disagree, should agree");
  if (item.verdict === "disagree" && verdicts.some((v) => /^Verdict: they agree/.test(v))) out.push("verdict says agree, should disagree");
  if (!item.insufficient && /Not enough evidence in your library/i.test(said)) out.push(`false not-enough-evidence: ${(said.match(/Not enough evidence in your library:[^\n]*/i) || [""])[0].slice(0, 90)}`);
  for (const m of said.matchAll(/([A-Z][\w' -]{1,40}?) is not in your library/g)) if (LIB_TITLES.test(m[1]) && !(item.insufficient && new RegExp(item.insufficient, "i").test(m[1]))) out.push(`library book called absent: ${m[1]}`);
  if (/Every source you named was quoted/.test(r.text || "") && item.quoted) {
    const cited = (r.citations || []).map((c) => c.sourceId);
    const miss = item.quoted.filter((id) => !(id === "kjv" ? cited.some(isKjv) : cited.includes(id)));
    if (miss.length) out.push(`completeness line untrue (missing ${miss.join(", ")})`);
  }
  for (const rx of item.wrongIf || []) if (new RegExp(rx, "i").test(said)) out.push(`wrongIf ${rx}`);
  if (item.onlyKjv) {
    const extra = (r.citations || []).filter((c) => isKjv(c.sourceId) && !item.onlyKjv.some((ok) => String(c.ref || "").includes(ok)));
    if (extra.length) out.push(`padding: ${extra.map((c) => c.ref).join("; ").slice(0, 80)}`);
  }
  return out;
}
for (const item of SET) {
  if (only && !only.includes(item.id)) continue;
  // eslint-disable-next-line no-await-in-loop
  const got = await engine.answer(item.q);
  const r = got.result;
  const text = r?.text || "";
  const analysisText = (r?.reasoning?.analysis || []).map((a) => a.text).join(" ");
  const quotesText = (r?.passages || []).map((p) => p.text).join(" ");
  const cited = (r?.citations || []).map((c) => c.sourceId);
  const checks = {};
  const fails = [];
  checks.route = Boolean(r);
  if (!checks.route) fails.push(`route ${got.route}`);
  if (item.quoted) {
    const miss = item.quoted.filter((id) => !(id === "kjv" ? cited.some(isKjv) : cited.includes(id)));
    checks.sources = !miss.length;
    if (miss.length) fails.push(`not quoted: ${miss.join(", ")}`);
  }
  if (item.refs) {
    const refs = (r?.citations || []).map((c) => String(c.ref || ""));
    const miss = item.refs.filter((rx) => !refs.some((x) => new RegExp(rx, "i").test(x)));
    checks.refs = !miss.length;
    if (miss.length) fails.push(`refs missing: ${miss.join(", ")}`);
  }
  if (item.verdict) {
    // Only an explicit verdict line counts: "Verdict: they agree ..." / "Verdict: they disagree ...".
    const lines = analysisText.match(/Verdict:[^\n•]*/g) || [];
    const says = (rx) => lines.some((l) => rx.test(l));
    const ok = item.verdict === "agree" ? says(/^Verdict: they agree/) && !says(/^Verdict: they disagree/) : says(/^Verdict: (?:they disagree|partly)/);
    checks.verdict = ok;
    if (!ok) fails.push(`verdict not ${item.verdict}${lines.length ? ` (${lines[0].slice(0, 40)})` : " (no verdict line)"}`);
  }
  if (item.insufficient) {
    // The name must be in the "not enough evidence" / "not in your library" statement itself, not just
    // in the restated question at the top.
    const body = (r?.sections || []).filter((s, i) => i > 0).map((s) => s.text).join("\n");
    const ok = /not enough evidence/i.test(body) && new RegExp(`(?:not enough evidence|not in your library|isn't in your library|nothing (?:on|about))[^\\n]{0,160}(?:${item.insufficient})|(?:${item.insufficient})[^\\n]{0,80}(?:not in your library|isn't in your library|is not on this phone)`, "i").test(body);
    checks.insufficient = ok;
    if (!ok) fails.push("no 'not enough evidence' naming it");
    if (item.noQuotes && (r?.passages || []).length) {
      checks.noQuotes = false;
      fails.push(`quoted ${r.passages.length} off-topic passages`);
    }
  }
  if (/Every source you named was quoted/.test(text)) {
    const named = (got.plan?.sources || []).map((s) => s.id);
    const lineMissing = (r?.reasoning?.missing || []).some((m) => m.reason === "line-not-found");
    const all = named.every((id) => cited.includes(id) || (isKjv(id) && cited.some(isKjv)) || (String(id).startsWith("quote:") && !lineMissing && cited.length));
    checks.truthful = all && !(r?.reasoning?.missing || []).length;
    if (!checks.truthful) fails.push("untrue completeness line");
  }
  const wc = wrongClaims(item, r, got);
  const probs = r ? universalProblems(r, titles) : [];
  if (probs.some((p) => /misattribut|names .* without citing/i.test(p))) wc.push(...probs.filter((p) => /misattribut|names .* without citing/i.test(p)).map((p) => `problem: ${p.slice(0, 80)}`));
  if (wc.length) fails.push(...wc.map((w) => `WRONG-CLAIM ${w}`));
  if (probs.length) fails.push(...probs.map((p) => `problem: ${p}`));
  const keys = item.keys || [];
  const hay = `${quotesText} ${analysisText}`;
  const hit = keys.filter((k) => new RegExp(k, "i").test(hay)).length;
  const coverage = keys.length ? hit / keys.length : (checks.insufficient ? 1 : 0);
  const wrong = fails.length > 0;
  const correct = !wrong && coverage >= 2 / 3;
  rows.push({ id: item.id, cat: item.cat, q: item.q, route: got.route, correct, wrong, wrongClaims: wc, coverage: Math.round(coverage * 100) / 100, fails, confidence: r?.reasoning?.confidence?.level || null, ms: Math.round((got.ms?.total || got.ms?.plan || 0) * 10) / 10, kinds: (r?.reasoning?.intents || []).map((i) => i.kind), text });
}
const cats = {};
for (const row of rows) {
  const c = (cats[row.cat] ||= { n: 0, correct: 0, wrong: 0, cov: 0 });
  c.n += 1; c.correct += row.correct ? 1 : 0; c.wrong += row.wrong ? 1 : 0; c.cov += row.coverage;
}
for (const c of Object.values(cats)) c.cov = Math.round((c.cov / c.n) * 100) / 100;
const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
const pct = (p) => ms[Math.min(ms.length - 1, Math.floor(p * ms.length))];
const summary = { where: `box x86 (${os.cpus()[0]?.model}, node ${process.version}) - NOT a phone`, meaning: engine.meaning, items: rows.length, correct: rows.filter((r) => r.correct).length, wrong: rows.filter((r) => r.wrong).length, wrongClaims: rows.reduce((n, r) => n + r.wrongClaims.length, 0), itemsWithWrongClaims: rows.filter((r) => r.wrongClaims.length).length, labels: rows.reduce((n, r) => n + ((r.text.split("Yehsa's analysis")[1] || "").match(/\b(?:urges|forbids|refuses|protects|negates|with approval|with disapproval|as the way|get the better of|being without|is needed|it is not by)\b/g) || []).length, 0), avgCoverage: Math.round((rows.reduce((s, r) => s + r.coverage, 0) / rows.length) * 100) / 100, byCategory: cats, p50ms: pct(0.5), p90ms: pct(0.9), maxMs: ms[ms.length - 1] };
if (outFile) fs.writeFileSync(outFile, JSON.stringify({ summary, rows }, null, 2));
for (const r of rows) if (!r.correct) console.log(`${r.id} [${r.route}] cov=${r.coverage} ${r.fails.join(" | ")}`);
console.log(JSON.stringify(summary));
