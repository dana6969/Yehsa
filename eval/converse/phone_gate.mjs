// Score the frozen 411 and the dev set through the phone order
// (prepareTurn, runAskChain, ask). Same rubrics as eval/run.mjs and eval/dev_run.mjs.
import { phoneTurn } from "./phone_turn.mjs";
import { loadRegressionV1 } from "../regression/v1/load.mjs";
import { classifyOutcome, judge, tallyOutcomes } from "../score.mjs";
import { DEV_SET } from "../dev_set.mjs";
import { emptyConverseState } from "../../symbolic/converse/turn.js";

const only = process.argv.includes("--dev") ? "dev" : process.argv.includes("--frozen") ? "frozen" : "both";

if (only !== "dev") {
  const { questions } = loadRegressionV1();
  const items = [];
  let state = emptyConverseState();
  for (const question of questions) {
    const result = await phoneTurn(question.prompt, state);
    state = result.state;
    const scored = judge(question, { answered: result.answered && Boolean(result.text), text: result.text });
    const outcome = classifyOutcome(question, { ...scored, text: result.text });
    items.push({ id: question.id, outcome, expectKind: question.expect.kind });
    if (outcome === "incorrect-confident" || outcome === "unnecessary-refusal") {
      console.log(`FROZEN ${outcome} ${question.id} via ${result.via}: ${String(result.text || "").replace(/\s+/g, " ").slice(0, 140)}`);
    }
  }
  const tally = tallyOutcomes(items);
  console.log(JSON.stringify({ suite: "frozen-phone", ...tally }));
  if (tally.correct !== 349 || tally.appropriateAbstention !== 62 || tally.incorrect !== 0 || tally.unnecessaryRefusal !== 0) {
    process.exitCode = 1;
  }
}

if (only !== "frozen") {
  const items = [];
  let state = emptyConverseState();
  for (const question of DEV_SET) {
    const result = await phoneTurn(question.prompt, state);
    state = result.state;
    const scored = judge(question, { answered: result.answered && Boolean(result.text), text: result.text });
    const outcome = classifyOutcome(question, { ...scored, text: result.text });
    items.push({ id: question.id, outcome, expectKind: question.expect.kind });
    if (outcome.startsWith("incorrect") || outcome === "unnecessary-refusal") {
      console.log(`DEV ${outcome} ${question.id} via ${result.via}: ${String(result.text || "").replace(/\s+/g, " ").slice(0, 140)}`);
    }
  }
  const tally = tallyOutcomes(items);
  console.log(JSON.stringify({ suite: "dev-phone", ...tally }));
  if (tally.incorrect !== 0 || tally.unnecessaryRefusal !== 0) process.exitCode = 1;
}
