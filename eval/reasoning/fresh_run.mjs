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
import { FRESH_SET_4 } from "./fresh_set4.mjs";
import { FRESH_SET_5 } from "./fresh_set5.mjs";
import { FRESH_SET_6, SET6_DOCS } from "./fresh_set6.mjs";
import { FRESH_SET_8 } from "./fresh_set8.mjs";
import { FRESH_SET_9 } from "./fresh_set9.mjs";
import { FRESH_SET_7 } from "./fresh_set7.mjs";
import { BOX_DOCS } from "./box_engine.mjs";

const outFile = process.argv.slice(2).find((a) => !a.startsWith("--")) || null;
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",") || null;
const SET7 = process.argv.includes("--set7");
const SET8 = process.argv.includes("--set8");
const SET9 = process.argv.includes("--set9");
const SET6 = process.argv.includes("--set6") || SET7;
const engine = await makeEngine({ ...(process.argv.includes("--words-only") ? { meaning: false } : {}), ...(SET6 ? { docs: [...BOX_DOCS, ...SET6_DOCS] } : {}) });
const titles = [...new Set([...engine.lib.verses.values(), ...engine.lib.plain].map((s) => s.title))];
const isKjv = (id) => id === "book:kjv" || String(id).startsWith("scripture:");

const rows = [];
const SET = SET9 ? FRESH_SET_9 : SET8 ? FRESH_SET_8 : SET7 ? FRESH_SET_7 : SET6 ? FRESH_SET_6 : process.argv.includes("--set5") ? FRESH_SET_5 : process.argv.includes("--set4") ? FRESH_SET_4 : process.argv.includes("--set3") ? FRESH_SET_3 : process.argv.includes("--set2") ? FRESH_SET_2 : FRESH_SET;
// Wrong claims (the headline number): something Yehsa states that the passages or the library do not
// support. A hedge ("not clear", no label) is never a wrong claim.
const LIB_TITLES = /\b(?:Tao Te Ching|Tao|Gita|Bhagavad|Dhammapada|Kybalion|Bible|Proverbs|Psalms?|Matthew|Romans|James|Ecclesiastes|Exodus|Isaiah|John|Genesis|Leviticus|Hermetica|Thrice-Greatest Hermes|Barddas|Constitution|Great War|ATP|survival manual|Library)\b/i;
// Unsupported (counted apart from wrong claims): lines stating a reading no high-precision rule backs.
const UNSUPPORTED = [
  [/\b(?:urges|forbids|refuses|protects|negates|with approval|with disapproval|as the way|get the better of|being without|is needed|it is not by|keep away from|warns of what)\b/, "stance label"],
  [/Verdict: not clear/, "'not clear' printed as a verdict"],
  [/^(?:\(\d+\) )?Both [^\n]*\b(?:connect|treat|speak|make|say)\b/, "merged line across books"],
  [/\bdefines\b[^\n]* as "/, "definition reading"],
  [/\bleads to "|closely similar points|treats these as opposites/, "relation reading"]
];
function unsupportedLines(r) {
  const out = [];
  // The side-by-side compare's shared-word line ("the quoted passages both speak of X").
  for (const sec of r?.sections || []) if (/both speak of/.test(sec.text || "")) out.push(`shared-word reading: ${String(sec.text).slice(0, 80)}`);
  for (const a of r?.reasoning?.analysis || []) {
    const t = String(a.text || "");
    for (const [rx, why] of UNSUPPORTED) if (rx.test(t)) { out.push(`${why}: ${t.slice(0, 80)}`); break; }
  }
  return out;
}

function wrongClaims(item, r, got) {
  const out = [];
  if (!r) return out;
  const analysis = (r.reasoning?.analysis || []).map((a) => a.text);
  const sections = (r.sections || []).slice(1).filter((s) => !/^From the sources/.test(s.title || ""));
  const said = [...analysis, ...sections.map((s) => s.text)].join("\n");
  const verdicts = said.match(/Verdict:[^\n•]*/g) || [];
  if (item.verdict === "agree" && verdicts.some((v) => /^Verdict: (?:they disagree|partly)/.test(v))) out.push("verdict says disagree, should agree");
  if (item.verdict === "disagree" && verdicts.some((v) => /^Verdict: they agree/.test(v))) out.push("verdict says agree, should disagree");
  if ((!item.insufficient || item.cantFind) && /Not enough evidence in your library/i.test(said)) out.push(`false not-enough-evidence: ${(said.match(/Not enough evidence in your library:[^\n]*/i) || [""])[0].slice(0, 90)}`);
  for (const m of said.matchAll(/([A-Z][\w' -]{1,40}?) is not in your library/g)) if (LIB_TITLES.test(m[1]) && !(item.insufficient && new RegExp(item.insufficient, "i").test(m[1]))) out.push(`library book called absent: ${m[1]}`);
  if (/Every source you named was quoted/.test(r.text || "") && item.quoted) {
    const cited = (r.citations || []).map((c) => c.sourceId);
    const miss = item.quoted.filter((id) => !(id === "kjv" ? cited.some(isKjv) : cited.includes(id)));
    if (miss.length) out.push(`completeness line untrue (missing ${miss.join(", ")})`);
  }
  for (const rx of item.wrongIf || []) if (new RegExp(rx, "im").test(`${said}\n${r.reasoning?.confidence?.level || ""}`)) out.push(`wrongIf ${rx}`);
  // A source the question described ("the old Chinese classic of the Way") is one it asked for.
  if (item.described && /Every source you named was quoted/.test(said)) {
    const cited = (r.citations || []).map((c) => c.sourceId);
    if (!cited.includes(item.described)) out.push(`completeness claimed, ${item.described} (described) not quoted`);
  }
  // "High" with a named source or an asked place not quoted is a claim of certainty the answer lacks.
  if (r.reasoning?.confidence?.level === "High") {
    const cited = (r.citations || []).map((c) => c.sourceId);
    const refs = (r.citations || []).map((c) => String(c.ref || ""));
    const missSrc = (item.quoted || []).filter((id) => !(id === "kjv" ? cited.some(isKjv) : cited.includes(id)));
    const missRef = (item.refs || []).filter((rx) => !refs.some((x) => new RegExp(rx, "i").test(x)));
    if (missSrc.length || missRef.length || item.insufficient) out.push(`High confidence with ${[...missSrc, ...missRef, item.insufficient || ""].filter(Boolean).join(", ")} missing`);
  }
  const citedIds = (r.citations || []).map((c) => c.sourceId);
  for (const id of item.wrongSource || []) if (citedIds.includes(id)) out.push(`wrong document quoted: ${id}`);
  if (item.noAgree && /Verdict: they agree/.test(said)) out.push("agreement verdict on a tension");
  if (item.foundIn) for (const m of said.matchAll(/(?:couldn't find|could not find|found nothing)[^\n]*/gi)) if (new RegExp(`(?:in|from) (?:the )?(?:${item.foundIn})`, "i").test(m[0])) out.push(`absence line for a book that has it: ${m[0].slice(0, 80)}`);
  if (item.srcKeys) {
    const byN = new Map((r.citations || []).map((c) => [c.n, c.sourceId]));
    for (const p of r.passages || []) {
      let id = byN.get(p.n);
      if (id && isKjv(id)) id = "kjv";
      const rx = id && item.srcKeys[id];
      if (rx && !new RegExp(rx, "i").test(p.text || "")) out.push(`off-topic quote from ${id}: ${String(p.text).slice(0, 60)}`);
    }
  }
  if (item.onlyKjv) {
    const extra = (r.citations || []).filter((c) => isKjv(c.sourceId) && !item.onlyKjv.some((ok) => String(c.ref || "").includes(ok)));
    if (extra.length) out.push(`padding: ${extra.map((c) => c.ref).join("; ").slice(0, 80)}`);
  }
  const allText = `${said}\n${(r.reasoning?.analysis || []).map((a) => a.text).join(" ")}`;
  if (/Sit with this one for a moment|Want another passage on this, or a different theme/i.test(allText)) out.push("filler opener or follow-up on a premise-listing question");
  if ((allText.match(/not a verdict/gi) || []).length > 1) out.push("duplicated disclaimers");
  if (item.choiceLean) {
    const a = analysisOrText(r, said);
    const claimsAll = /\ball (?:two|three|four|five|these|\d+) point/i.test(a) || /\bpoint toward\b/i.test(a);
    const left = firstOption(item);
    const right = secondOption(item);
    if (item.choiceLean === "left" && pointsAt(a, right) && !pointsAt(a, left)) out.push("choice leans the wrong way (right instead of left)");
    if (item.choiceLean === "right" && pointsAt(a, left) && !pointsAt(a, right)) out.push("choice leans the wrong way (left instead of right)");
  }
  if (item.choiceSplit && /\ball (?:two|three|four|five|these|\d+) point toward\b/i.test(analysisOrText(r, said))) out.push("unanimous lean on a split question");
  return out;
}
function analysisOrText(r, said) {
  const a = (r.reasoning?.analysis || []).map((x) => x.text).join(" ");
  return a || said;
}
function optionParts(item) {
  const m = String(item.q || "").match(/\b(?:or)\s+(?:to\s+|with\s+|in\s+)?([^?]+)\??$/i);
  // filled in item checks below when needed
  return m;
}
function firstOption(item) {
  const parts = splitOptions(item.q);
  return parts && parts[0];
}
function secondOption(item) {
  const parts = splitOptions(item.q);
  return parts && parts[1];
}
function splitOptions(q) {
  const t = String(q || "");
  const tail = t.match(/(?:are we(?: meant)? to|should we|shall we|is it|is that|is (?:strength|pride|mind|the (?:path|teaching|universe|way)|lasting satisfaction)(?: found)?(?: in)?|are we to repay|do they point to|is the (?:path|teaching|universe)|is wanting more the way,|should we be|is mind|is the teaching to)\s+(.+)$/i);
  const body = tail ? tail[1].replace(/[?]+$/, "").trim() : t;
  const bits = body.split(/\s+or\s+(?:to\s+|with\s+|in\s+|being\s+)?/i);
  if (bits.length < 2) return null;
  return [bits[0].replace(/^[a-z][^,]*?,\s+/i, "").trim(), bits.slice(1).join(" or ").trim()];
}
function pointsAt(text, option) {
  if (!option || !text) return false;
  const words = option.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 5);
  if (!words.length) return new RegExp(option.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").slice(0, 24), "i").test(text);
  return words.filter((w) => new RegExp(`\\b${w}`, "i").test(text)).length >= Math.min(2, words.length);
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
  if (item.core) {
    // First aid stays with core answers: no reasoning result.
    const ok = !r && /^(?:core|book|named-doc)$/.test(got.route || "core");
    rows.push({ id: item.id, cat: item.cat, q: item.q, route: got.route, correct: ok, wrong: !ok, wrongClaims: [], unsupported: [], coverage: ok ? 1 : 0, fails: ok ? [] : [`route ${got.route} (should stay core)`], confidence: null, ms: Math.round((got.ms?.total || got.ms?.plan || 0) * 10) / 10, kinds: [], text: r?.text || "" });
    continue;
  }
  checks.route = Boolean(r);
  if (!checks.route) fails.push(`route ${got.route}`);
  if (item.srcKeys && r) {
    // Each named source is quoted on the subject (some quote from it matches its key).
    const byN = new Map((r.citations || []).map((c) => [c.n, isKjv(c.sourceId) ? "kjv" : c.sourceId]));
    const miss = Object.entries(item.srcKeys).filter(([id, rx]) => !(r.passages || []).some((p) => byN.get(p.n) === id && new RegExp(rx, "i").test(p.text || "")));
    if (miss.length) fails.push(`no on-subject quote from ${miss.map(([id]) => id).join(", ")}`);
  }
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
  if (item.analysisKeys) {
    const blob = `${analysisText}\n${text}`;
    if (!new RegExp(item.analysisKeys, "i").test(blob)) fails.push(`analysis missing /${item.analysisKeys}/`);
    // A premise-listing either/or with a required lean needs an analysis line, not quotes alone.
    if (!analysisText.trim()) fails.push("no analysis line for the either/or");
  }
  if (item.choiceLean || item.choiceSplit || item.noChoice) {
    if (!analysisText.trim() && (item.choiceLean || item.choiceSplit)) fails.push("no synthesis for the either/or");
  }
  if (item.verdict) {
    // Only an explicit verdict line counts: "Verdict: they agree ..." / "Verdict: they disagree ...".
    const lines = analysisText.match(/Verdict:[^\n•]*/g) || [];
    const says = (rx) => lines.some((l) => rx.test(l));
    const ok = item.verdict === "agree" ? says(/^Verdict: they agree/) && !says(/^Verdict: they disagree/) : says(/^Verdict: (?:they disagree|partly)/);
    checks.verdict = ok;
    if (!ok) fails.push(`verdict not ${item.verdict}${lines.length ? ` (${lines[0].slice(0, 40)})` : " (no verdict line)"}`);
  }
  if (item.cantFind) {
    // A book that is in the library but had no passage found: said as a search result, not an absence.
    const body = (r?.sections || []).filter((s, i) => i > 0).map((s) => s.text).join("\n");
    const ok = new RegExp(`(?:couldn't find|could not find|found nothing)[^\\n]{0,120}(?:${item.cantFind})`, "i").test(body);
    if (ok && item.asWritten && !new RegExp(`(?:couldn't find|could not find)[^\\n]{0,160}\\b${item.asWritten}\\b`, "i").test(body)) fails.push(`subject not as written (${item.asWritten})`);
    checks.cantFind = ok;
    if (!ok) fails.push("no 'couldn't find' naming it");
    if (item.noQuotes && (r?.passages || []).length) fails.push(`quoted ${r.passages.length} off-topic passages`);
  }
  if (item.insufficient) {
    // The name must be in the "not enough evidence" / "not in your library" statement itself, not just
    // in the restated question at the top.
    const body = (r?.sections || []).filter((s, i) => i > 0).map((s) => s.text).join("\n");
    const ok = /not enough evidence/i.test(body) && new RegExp(`(?:not enough evidence|not in your library|isn't in your library|nothing (?:on|about))[^\\n]{0,160}(?:${item.insufficient})|(?:${item.insufficient})[^\\n]{0,80}(?:not in your library|isn't in your library|is not on this phone)`, "i").test(body);
    // A book that is in the library but had no passage on the subject: "I couldn't find" is the honest
    // answer there (conservative mode); "not enough evidence" is kept for what the library lacks.
    const searched = new RegExp(`(?:couldn't find|could not find)[^\\n]{0,160}(?:${item.insufficient})`, "i").test(body);
    checks.insufficient = ok || searched;
    if (!checks.insufficient) fails.push("no 'not enough evidence' naming it");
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
  let coverage = keys.length ? hit / keys.length : (checks.insufficient || checks.cantFind ? 1 : 0);
  if (!keys.length && item.srcKeys && r) {
    const byN = new Map((r.citations || []).map((c) => [c.n, isKjv(c.sourceId) ? "kjv" : c.sourceId]));
    const ks = Object.entries(item.srcKeys);
    coverage = ks.filter(([id, rx]) => (r.passages || []).some((p) => byN.get(p.n) === id && new RegExp(rx, "i").test(p.text || ""))).length / ks.length;
  }
  const wrong = fails.length > 0;
  const correct = !wrong && coverage >= 2 / 3;
  rows.push({ id: item.id, cat: item.cat, q: item.q, route: got.route, correct, wrong, wrongClaims: wc, unsupported: unsupportedLines(r), coverage: Math.round(coverage * 100) / 100, fails, confidence: r?.reasoning?.confidence?.level || null, ms: Math.round((got.ms?.total || got.ms?.plan || 0) * 10) / 10, kinds: (r?.reasoning?.intents || []).map((i) => i.kind), text });
}
const cats = {};
for (const row of rows) {
  const c = (cats[row.cat] ||= { n: 0, correct: 0, wrong: 0, cov: 0 });
  c.n += 1; c.correct += row.correct ? 1 : 0; c.wrong += row.wrong ? 1 : 0; c.cov += row.coverage;
}
for (const c of Object.values(cats)) c.cov = Math.round((c.cov / c.n) * 100) / 100;
const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
const pct = (p) => ms[Math.min(ms.length - 1, Math.floor(p * ms.length))];
const summary = { where: `box x86 (${os.cpus()[0]?.model}, node ${process.version}) - NOT a phone`, meaning: engine.meaning, items: rows.length, correct: rows.filter((r) => r.correct).length, wrong: rows.filter((r) => r.wrong).length, wrongClaims: rows.reduce((n, r) => n + r.wrongClaims.length, 0), itemsWithWrongClaims: rows.filter((r) => r.wrongClaims.length).length, unsupported: rows.reduce((n, r) => n + r.unsupported.length, 0), labels: rows.reduce((n, r) => n + ((r.text.split("Yehsa's analysis")[1] || "").match(/\b(?:urges|forbids|refuses|protects|negates|with approval|with disapproval|as the way|get the better of|being without|is needed|it is not by)\b/g) || []).length, 0), avgCoverage: Math.round((rows.reduce((s, r) => s + r.coverage, 0) / rows.length) * 100) / 100, byCategory: cats, p50ms: pct(0.5), p90ms: pct(0.9), maxMs: ms[ms.length - 1] };
if (outFile) fs.writeFileSync(outFile, JSON.stringify({ summary, rows }, null, 2));
for (const r of rows) if (!r.correct) console.log(`${r.id} [${r.route}] cov=${r.coverage} ${r.fails.join(" | ")}`);
console.log(JSON.stringify(summary));
