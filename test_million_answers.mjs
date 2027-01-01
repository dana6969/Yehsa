// Generated, deterministic English prompts. These are NOT a benchmark of free-form model accuracy.
import test from "node:test";
import assert from "node:assert/strict";
import { offlineAnswer } from "./symbolic/offline_chat.js";
const neverGenerate = () => assert.fail("Expected an answer without a language model");
const families = [
  i => [`calculate ${i} + ${i%83}`, i+i%83],
  i => [`calculate ${i} - ${i%101+30}`, i-(i%101+30)],
  i => [`What is ${i} times ${i%43+16}?`, i*(i%43+16)],
  i => [`calculate ${i*(i%37+1)} / ${i%37+1}`, i],
  i => [`calculate ${i} * (${i%29+2} + ${i%31+3})`, i*(i%29+2)+i*(i%31+3)],
  i => [`convert ${i} m to cm`, i*100, "centimeters"],
  i => [`convert ${i} hours to minutes`, i*60, "minutes"],
  i => [`convert ${i} kg to g`, i*1000, "grams"],
  i => [`convert ${i} feet to inches`, i*12, "inches"]
];
const total = 100000;
let correct=0;
for(const family of families){
  test(family(1)[0]+" and variants",async()=>{
    for(let i=1;i<=total;i++){
      const [q,expected,unit]=family(i);
      const result=await offlineAnswer(q,null,neverGenerate);
      assert.equal(result.source,"Calculator",q);
      assert.equal(Number(result.text.match(/-?\d+(?:\.\d+)?/g)?.at(-1)),expected,q+" → "+result.text);
      if(unit) assert.ok(result.text.endsWith(unit+"."),result.text);
      correct++;
    }
  });
}
test("Location lookup selects the matching sentence from a personal note",async()=>{
  for(let i=1;i<=total;i++){
    const subject="box "+i, expected=subject+" is on shelf "+(i%93+1)+".";
    const lines=["box "+(i+1)+" is in storage.",expected,"box "+(i-1)+" is outside."];
    const result=await offlineAnswer("Where is "+subject+"?",(i%2?lines:lines.reverse()).join(" "),neverGenerate);
    assert.equal(result.source,"Saved note");
    assert.equal(result.text,expected);
    correct++;
  }
});
test("Explicit one-step reasoning with alternating rule order",async()=>{
  for(let i=0;i<total;i++){
    const tag=Array.from({length:4},(_,j)=>String.fromCharCode(97+Math.floor(i/26**j)%26)).join("");
    const fact="gate"+tag+" is open", conclusion="trail"+tag+" is accessible";
    const rule="If "+fact+", then "+conclusion+".";
    const other="If bridge"+tag+" is closed, then travel"+tag+" is delayed.";
    const q="Suppose "+fact+". "+(i%2?rule+" "+other:other+" "+rule)+" What follows?";
    const result=await offlineAnswer(q,null,neverGenerate);
    assert.equal(result.source,"From your assumptions");
    assert.ok(result.text.includes("It follows that "+conclusion+","),result.text);
    assert.ok(!result.text.includes("It follows that travel"+tag),result.text);
    correct++;
  }
});
test("Only completed answer comparisons count",()=>{
  console.log("Verified deterministic answers",correct);
  assert.equal(correct,1100000);
});
