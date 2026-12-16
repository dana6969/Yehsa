import assert from "node:assert/strict";
import test from "node:test";
import { createIdentityKeys } from "./symbolic/identity_keys.js";
import { createPeerVault, memoryAdapter } from "./symbolic/peer_vault.js";
import { profileOf, profileStore, updateProfile, preferredMode } from "./symbolic/converse/profile.js";
import { emptyConverseState, prepareTurn, serializeConverse } from "./symbolic/converse/turn.js";

const owner = { recognized: true, installId: "a".repeat(32) };
const enable = { type: "learning", enabled: true };
const choice = mode => ({ type: "choice", key: "work", mode });
const start = "I had a rough day at work";
const turn = (text, profile, state = emptyConverseState()) => prepareTurn(text,state,{snapshot:{profile}});
function teach(profile, message) {
  const first = turn(start,profile);
  const result = turn(message, profile, first.state);
  assert.ok(result.preferenceEvent);
  return updateProfile(profile,result.preferenceEvent);
}

test("learning is off initially and explicit requests still work",()=>{
  const p = profileOf();
  const answer = turn("Just listen",p,turn(start,p).state);
  assert.match(answer.text,/listening/i);
  assert.equal(answer.preferenceEvent,undefined);
  assert.deepEqual(updateProfile(p,choice("listen")),p);
});
test("two independent choices change only the intended topic",()=>{
  const one = teach(updateProfile(null,enable),"Just listen");
  assert.equal(preferredMode(one,"work"),"ask");
  const two = teach(one,"I need to vent");
  assert.equal(preferredMode(two,"work"),"listen");
  assert.match(turn(start,two).text,/stayed with you/);
  assert.match(turn("I feel lonely",two).text,/Would you like/);
  const changed = teach(two,"Help me plan");
  assert.equal(preferredMode(changed,"work"),"ask");
  const reversed = teach(changed,"Help me plan");
  assert.match(turn(start,reversed).text,/next shift/);
  assert.deepEqual(reversed.history.work,["listen","plan","plan"]);
});
test("one exchange never counts repeated choices twice",()=>{
  const p = updateProfile(null,enable);
  const r = turn("Just listen",p,turn(start,p).state);
  assert.equal(turn("Just listen",p,r.state).preferenceEvent,undefined);
  assert.equal(turn("Help me plan",p,r.state).preferenceEvent,undefined);
  assert.equal(turn("Listen",p).preferenceEvent,undefined);
});
test("explicit defaults, pause and selective forgetting take priority",()=>{
  const p = teach(teach(updateProfile(null,enable),"Advice"),"Advice");
  const forced = updateProfile(p,{type:"style",style:"listen"});
  assert.match(turn(start,forced).text,/stayed with you/);
  assert.match(turn("What can I do?",forced,turn(start,forced).state).text,/next shift/);
  const paused = updateProfile(p,{type:"learning",enabled:false});
  assert.equal(preferredMode(paused,"work"),"ask");
  assert.deepEqual(updateProfile(paused,choice("listen")),paused);
  assert.equal(preferredMode(updateProfile(paused,enable),"work"),"plan");
  assert.equal(preferredMode(updateProfile(p,{type:"forget",key:"work"}),"work"),"ask");
});
test("names and private profile fields stay out of turn memory",()=>{
  const profile = profileOf({name:"Cedar",user:"Alix",contacts:["secret"],history:{malformed:["plan"]}});
  assert.doesNotMatch(JSON.stringify(profile),/secret|malformed/);
  assert.doesNotMatch(serializeConverse(turn(start,profile).state),/Cedar|Alix/);
});
test("a recognized installation reopens its own profile only",async()=>{
  const disk = new Map();
  const adapter = memoryAdapter(disk,"A");
  assert.equal(profileStore(adapter,{...owner,recognized:false}),null);
  assert.equal(profileStore(adapter,{recognized:true,installId:""}),null);
  const store = profileStore(adapter,owner);
  await store.read();
  await store.apply({type:"names",name:"Cedar",user:"Alix"});
  await Promise.all([store.apply(enable),store.apply(choice("listen")),store.apply(choice("listen"))]);
  const restored = await profileStore(adapter,owner).read();
  assert.equal(restored.name,"Cedar");
  assert.equal(preferredMode(restored,"work"),"listen");
  assert.deepEqual(await profileStore(adapter,{...owner,installId:"b".repeat(32)}).read(),profileOf());
  await assert.rejects(profileStore(memoryAdapter(disk,"B"),owner).read());
});
test("failed writes do not train a preference and queued resets win",async()=>{
  const adapter=memoryAdapter();
  const store=profileStore(adapter,owner);
  await store.read();
  await store.apply(enable);
  const write = adapter.setSecret;
  adapter.setSecret = async()=>{ throw Error("full"); };
  await assert.rejects(store.apply(choice("listen")));
  adapter.setSecret = write;
  assert.equal(preferredMode(await store.apply(choice("listen")),"work"),"ask");
  await Promise.all([store.apply(choice("listen")),store.apply({type:"reset"})]);
  assert.deepEqual(await store.read(),profileOf());
});
test("two personalized phones exchange messages without sharing profiles or changing pairing keys",async()=>{
  async function phone(name,mode){
    const adapter=memoryAdapter(new Map(),name);
    const keys=createIdentityKeys(createPeerVault(adapter));
    const store=profileStore(adapter,owner);
    await store.read();
    await store.apply({type:"names",name,user:name+"User"});
    await store.apply(enable);
    await store.apply(choice(mode));
    await store.apply(choice(mode));
    return {store,keys,card:await keys.publicKey()};
  }
  const alice=await phone("Cedar","listen"), bob=await phone("Maple","plan");
  const before=await bob.store.read();
  assert.notDeepEqual(alice.card,bob.card);
  assert.doesNotMatch(JSON.stringify(alice.card),/Cedar|listen|history/);
  assert.equal(await alice.keys.safetyNumber(bob.card),await bob.keys.safetyNumber(alice.card));
  for (const [from,to] of [[alice,bob],[bob,alice]]) {
    const sealed=await from.keys.seal(to.card,"Just listen");
    assert.equal(sealed.ok,true);
    assert.equal((await to.keys.open(sealed.envelope)).text,"Just listen");
  }
  assert.deepEqual(await bob.store.read(),before);
  assert.match(turn(start,await alice.store.read()).text,/stayed with you/);
  assert.match(turn(start,before).text,/next shift/);
  await alice.store.apply({type:"reset"});
  assert.deepEqual(await alice.keys.publicKey(),alice.card);
  assert.deepEqual(await bob.store.read(),before);
});
test("names are recalled locally without entering shared or searchable memory",()=>{
  const p = profileOf({name:"Cedar",user:"Alix"});
  const r = turn("What's your name?",p);
  assert.equal(r.transient,true);
  assert.match(r.text,/Cedar/);
  const who = turn("What do you call me?",p,r.state);
  assert.match(who.text,/Alix/);
  assert.doesNotMatch(serializeConverse(who.state),/Cedar|Alix/);
});
test("a work preference does not carry over to interview practice",()=>{
  const p = teach(teach(updateProfile(null,enable),"Listen"),"Listen");
  const r = turn("I'm nervous about my interview",p,turn(start,p).state);
  assert.match(r.text,/Would you like/);
});
