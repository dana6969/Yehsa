// Phone Ask order for tests: prepareTurn, then runAskChain, then ask.
// Lives outside symbolic/converse so the phone bundle does not load the embedder from here.
import { ask, askWithMeaning } from "../../symbolic/ask.js";
import { runAskChain } from "../../symbolic/ask_tools.js";
import { modelAvailable } from "../../symbolic/meaning/embed_node.js";
import { prepareTurn } from "../../symbolic/converse/turn.js";

export async function phoneTurn(text, state, opts = {}) {
  const prep = prepareTurn(text, state, opts);
  if (prep.action === "reply") return { ...prep, via: "converse", answered: Boolean(prep.text) };
  const question = prep.action === "rewrite" ? prep.text : text;
  const chain = runAskChain(question, { fix: opts.fix || null, now: opts.now || Date.now(), hunt: opts.hunt || null });
  if (chain?.text) return { action: "chain", text: chain.text, state: prep.state, via: "chain", answered: true, result: chain, question };
  const useMeaning = opts.meaning !== false && modelAvailable();
  const result = useMeaning ? await askWithMeaning(question, { agents: false }) : ask(question, { agents: false });
  let answer = result?.text || "";
  if (prep.aside && result?.answered && answer) answer = `${prep.aside} ${answer}`;
  return {
    action: prep.action,
    text: answer,
    aside: prep.aside || "",
    answered: result?.answered === true,
    state: prep.state,
    via: "ask",
    result,
    question
  };
}
