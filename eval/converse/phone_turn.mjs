// Phone Ask order for tests: the same order as YehsaApp.
// Tools first, then the device clock, the notes, premise reasoning on a miss, then a document.
// Lives outside symbolic/converse so the phone bundle does not load the embedder from here.
import { ask, askWithMeaning } from "../../symbolic/ask.js";
import { runAskChain } from "../../symbolic/ask_tools.js";
import { modelAvailable } from "../../symbolic/meaning/embed_node.js";
import { prepareTurn, rememberAnswer } from "../../symbolic/converse/turn.js";
import { answerClock, docMayOverride, structureReply } from "../../symbolic/production_ask.js";

export async function phoneTurn(text, state, opts = {}) {
  const prep = prepareTurn(text, state, opts);
  if (prep.action === "reply") return { ...prep, via: "converse", answered: Boolean(prep.text) };
  const question = prep.action === "rewrite" ? prep.text : text;
  const chain = runAskChain(question, { fix: opts.fix || null, now: opts.now || Date.now(), hunt: opts.hunt || null });
  if (chain?.text) {
    rememberAnswer(prep.state, chain.text, { answered: true, source: chain.steps?.[0]?.source });
    return { action: "chain", text: chain.text, state: prep.state, via: "chain", answered: true, result: chain, question };
  }
  const clock = answerClock(question, { now: opts.clock ? new Date(opts.clock) : new Date(), timeZone: opts.timeZone });
  if (clock) {
    rememberAnswer(prep.state, clock, { answered: true, source: "This phone's clock" });
    return { action: "clock", text: clock, state: prep.state, via: "clock", answered: true, question, engine: "date-time" };
  }
  const useMeaning = opts.meaning !== false && modelAvailable();
  const result = useMeaning ? await askWithMeaning(question, { agents: false }) : ask(question, { agents: false });
  if (!result?.answered) {
    const reasoned = structureReply(question);
    if (reasoned?.text) {
      const answer = prep.aside ? `${prep.aside} ${reasoned.text}` : reasoned.text;
      rememberAnswer(prep.state, answer, { answered: true });
      return { action: "reason", text: answer, aside: prep.aside || "", answered: true, state: prep.state, via: "reason", question };
    }
  }
  if (opts.documents && typeof opts.documents.answer === "function") {
    try {
      const doc = await opts.documents.answer(question, { notesAnswered: result?.answered === true });
      if (doc && docMayOverride(question, result, doc)) {
        const answer = prep.aside ? `${prep.aside} ${doc.text}` : doc.text;
        rememberAnswer(prep.state, answer, { answered: true, source: doc.source });
        return { action: "docs", text: answer, aside: prep.aside || "", answered: true, state: prep.state, via: "docs", result: doc, question };
      }
    } catch {
      // A document that cannot be read does not replace the notes.
    }
  }
  if (result?.answered && result.text) {
    const answer = prep.aside ? `${prep.aside} ${result.text}` : result.text;
    rememberAnswer(prep.state, answer, { answered: true, source: result.source, hits: result.hits });
    return { action: prep.action, text: answer, aside: prep.aside || "", answered: true, state: prep.state, via: "ask", result, question };
  }
  rememberAnswer(prep.state, "", { answered: false });
  return { action: prep.action, text: result?.text || "", aside: prep.aside || "", answered: false, state: prep.state, via: "ask", result, question };
}
