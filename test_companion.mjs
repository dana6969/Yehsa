import test from "node:test";
import assert from "node:assert/strict";
import { prepareTurn, emptyConverseState } from "./symbolic/converse/turn.js";

function chat(lines, snapshot = {}) {
  let state = emptyConverseState(), result;
  for (const text of lines) {
    result = prepareTurn(text, state, { snapshot });
    state = result.state;
  }
  return result;
}
function reply(lines, match, snapshot) {
  const r = chat(lines, snapshot);
  assert.equal(r.action, "reply");
  assert.match(r.text, match);
  assert.doesNotMatch(r.text, /undefined|\bNaN\b|only friend|I know exactly/i);
  return r;
}

const situations = [
  ["I'm feeling lonely tonight", /lonel|company|connection/i, /reach out|text|message/i],
  ["I feel overwhelmed", /lot to carry|too much/i, /one thing|one task/i],
  ["I'm exhausted", /tired|rest|worn/i, /rest|break/i],
  ["I'm nervous about my interview", /interview/i, /practice|rehearse/i],
  ["I had a rough day at work", /work/i, /work|shift/i],
  ["I miss my dad", /dad/i, /memory|story/i],
  ["I can't fall asleep", /sleep|awake/i, /light|screen/i],
  ["I had an argument with my friend", /friend/i, /conversation|say|message/i],
  ["I feel stuck", /stuck|moving/i, /small|minute/i],
  ["I'm homesick", /home/i, /familiar|home/i],
  ["I'm worried about tomorrow", /tomorrow/i, /tonight|morning/i],
  ["I'm frustrated", /frustrat|patience/i, /pause|break/i]
];
for (const [start, topic, action] of situations) {
  test("acknowledge and let me choose — " + start, () => {
    const {text} = reply([start],topic);
    assert.match(text,/\?/);
  });
  test("listen without instructions — " + start, () => {
    const {text} = reply([start,"Just listen, please."],topic);
    assert.doesNotMatch(text,/you should|try |first step|make a list/i);
  });
  test("practical help after listening — " + start, () => {
    reply([start,"I need to vent","What can I do?"],action);
  });
}
const here = {latitude:0, longitude:0};
const near = (fix,waypoints,consent=true)=>({nearby:{fix,waypoints,consent}});
const place = (latitude,longitude,name="camp")=>({latitude,longitude,name});
for(const [label,y,x] of [["N",1,0],["NE",1,1],["E",0,1],["SE",-1,1],["S",-1,0],["SW",-1,-1],["W",0,-1],["NW",1,-1]]) {
  test("nearest saved place " + label,()=>{
    const {text}=reply(["Which waypoint is closest?"],/camp/i,near(here,[place(3,2,"ridge"),place(y,x)]));
    assert.ok(text.includes(" "+label+" "));
    assert.match(text,/111\.2|157\.2/);
    assert.match(text,/straight.line/i);
  });
}
for (const [name,snapshot,expected] of [
  ["permission off",near(here,[place(1,0)],false),/off|consent/i],
  ["no fix",near(null,[place(1,0)]),/lock|position/i],
  ["bad coordinate",near(place(91,0),[place(1,0)]),/lock|position/i],
  ["empty",near(here,[]),/no saved|save a/i],
  ["same point",near(here,[place(0,0)]),/same|under|less than/i],
  ["date line",near(place(0,179.99),[place(0,-179.99),place(0,170,"ridge")]),/2\.2 km/]
]) test(name,()=> {
  const r=reply(["What's around me?"],expected,snapshot);
  if(!snapshot.nearby.consent) assert.doesNotMatch(JSON.stringify(r.state),/camp/i);
});
for (const [query,pattern] of [
  ["Can you see me?",/can't see|cannot see/i],
  ["What am I wearing?",/can't see|cannot see/i],
  ["What is in front of me?",/can't see|cannot see/i],
  ["Can you hear what's around me?",/can't hear|cannot hear/i],
  ["Who is behind me?",/can't see|cannot see/i],
  ["Are you my only friend?",/someone|people|person/i],
  ["Do you know everything?",/don't know|can't know|limits/i],
  ["Can I talk to you?",/listening|mind/i]
]) test(query,()=>reply([query],pattern));
for (const [lines,check] of [
  [["I feel lonely","No advice please","I just want to talk"],/listen|tell me|share/i],
  [["I'm frustrated","Actually I'm homesick","Help me plan"],/familiar|home/i],
  [["I miss my sister","Just listen"],/sister/i],
  [["I feel stuck","I don't want advice"],/listen|stuck/i],
  [["I had a rough day at work","Can we change the subject?"],/talk about|switch/i],
  [["I feel lonely","I need a plan","Can you help me write that message?"],/hey|hi /i],
  [["I have an interview tomorrow","Can we practice?"],/tell me about|role/i],
  [["I'm so tired","Just listen","Thanks for listening"],/welcome|glad/i]
]) test(lines.join(" → "),()=>reply(lines,check));

test("a listener follows the details instead of returning a search result", () => {
  reply(["I feel lonely","Just listen","My friends canceled our plans."], /looking forward/i);
  reply(["I need to vent","They talked over me."], /heard/i);
  reply(["I miss my sister","No advice","We used to go camping."], /memory/i);
});
test("normal tasks and urgent questions still reach the existing router", () => {
  for (const query of ["What is 7 times 4?", "I need help with heavy bleeding", "I can't breathe", "Show the map"]) {
    const r = chat(["Just listen",query]);
    assert.ok(!r.state.session.support, query);
    assert.doesNotMatch(r.text, /staying with you|take your time/i);
  }
});
test("changing subjects ends listening mode", () => {
  const r = chat(["I'm lonely","Just listen","Change the subject","What can I do?"]);
  assert.doesNotMatch(r.text,/reach out|company/i);
  assert.equal(r.state.session.support,undefined);
});
test("a location result does not enter conversational history", () => {
  const r = chat(["What is nearby?"],near(here,[place(0,1,"hidden_cabin")]));
  assert.match(r.text,/hidden_cabin/);
  assert.ok(r.transient);
  assert.doesNotMatch(JSON.stringify(r.state),/hidden_cabin/);
});
test("location revocation takes effect immediately", () => {
  const before = chat(["Which waypoint is closest?"],near(here,[place(1,2)]));
  const after = prepareTurn("What's around me?",before.state,{snapshot:near(here,[place(1,2)],false)});
  assert.doesNotMatch(after.text,/camp/);
  assert.match(after.text,/off/);
});
test("session-only mode expires without deleting other memory", async () => {
  const {serializeConverse} = await import("./symbolic/converse/turn.js");
  const {state} = chat(["I feel lonely","Just listen"]);
  state.memory.support = "keep";
  const saved = JSON.parse(serializeConverse(state));
  assert.equal(saved.session.support,undefined);
  assert.equal(saved.memory.support,"keep");
  state.session.support.at -= 31*60*1000;
  assert.equal(prepareTurn("Help me plan",state).state.session.support,undefined);
});
test("phone runtimes without structuredClone retain the original state", () => {
  const original = globalThis.structuredClone;
  try {
    globalThis.structuredClone = undefined;
    const state = emptyConverseState();
    const r = prepareTurn("I feel lonely",state);
    assert.equal(r.action,"reply");
    assert.equal(state.session.turns.length,0);
  } finally { globalThis.structuredClone = original; }
});
