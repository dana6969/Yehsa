// Phone Ask order for tests: prepareTurn, then runAskChain, then ask.
// Lives outside symbolic/converse so the phone bundle does not load the embedder from here.
import { ask, askWithMeaning } from "../../symbolic/ask.js";
import { runAskChain } from "../../symbolic/ask_tools.js";
import { modelAvailable } from "../../symbolic/meaning/embed_node.js";
import { prepareTurn, rememberAnswer } from "../../symbolic/converse/turn.js";

export async function phoneTurn(text, state, opts = {}) {
  const prep = prepareTurn(text, state, opts);
  if (prep.action === "reply") return { ...prep, via: "converse", answered: Boolean(prep.text) };
  const question = prep.action === "rewrite" ? prep.text : text;
  const useMeaning = opts.meaning !== false && modelAvailable();
  const result = useMeaning ? await askWithMeaning(question, { agents: false }) : ask(question, { agents: false });
  if (result?.answered && result.text) {
    const answer = prep.aside ? `${prep.aside} ${result.text}` : result.text;
    rememberAnswer(prep.state, answer, { answered: true, source: result.source, hits: result.hits });
    return { action: prep.action, text: answer, aside: prep.aside || "", answered: true, state: prep.state, via: "ask", result, question };
  }
  const chain = runAskChain(question, { fix: opts.fix || null, now: opts.now || Date.now(), hunt: opts.hunt || null });
  if (chain?.text) {
    rememberAnswer(prep.state, chain.text, { answered: true, source: chain.source });
    return { action: "chain", text: chain.text, state: prep.state, via: "chain", answered: true, result: chain, question };
  }
  rememberAnswer(prep.state, "", { answered: false });
  return { action: prep.action, text: result?.text || "", aside: prep.aside || "", answered: false, state: prep.state, via: "ask", result, question };
}
