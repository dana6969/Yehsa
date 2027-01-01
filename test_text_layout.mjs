import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import {act,create} from "react-test-renderer";
import {textLayout} from "./src/phone/text_layout.js";
import {DocumentResults} from "./src/phone/DocumentCards.js";
import {textOf} from "./test_render_setup.mjs";

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test("Field tiles switch to one column as text grows and the map rail stays bounded",()=>{
 for (const width of [280,320,360,390,420,600,768]) {
  for(const font of [1,1.15,1.3,1.5,2]) for(const app of [1,1.2]) {
   const {tileBasis,railWidth}=textLayout(width,font,app);
   if(tileBasis==="47%") assert.ok((width-48-10)/2>=132*font*app);
   else assert.equal(tileBasis,"100%");
   assert.ok(railWidth>=64 && railWidth<=104);
  }
 }
 assert.equal(textLayout(390).tileBasis,"47%");
 assert.equal(textLayout(390,1.5).tileBasis,"100%");
});
test("long titles remain readable, URLs expand on demand, only the file offers Download",async()=>{
 const title="In Hermetis Trismegisti ".repeat(10)+"prolegomena";
 const url="https://tile.loc.gov/"+ "longpath".repeat(40)+".pdf";
 const found={candidates:[{id:"a",title:"Short",displayTitle:title,url,pageUrl:"https://www.loc.gov/item/1/",line:"PDF · 11 MB",downloadable:true},{id:"b",title:"Collections",url:"https://catalog.loc.gov/",line:"Record",downloadable:false}]};
 let tree;
 await act(async()=>{tree=create(React.createElement(DocumentResults,{found}))});
 try {
  const screen=()=>textOf(tree.toJSON());
  assert.ok(screen().includes(title));
  assert.ok(!screen().includes(url));
  assert.equal(screen().match(/Download/g)?.length,1);
  assert.ok(screen().includes("Open in browser"));
  const toggle=()=>tree.root.findAllByType("Pressable").find(n=>typeof n.props.accessibilityState?.expanded==="boolean");
  await act(async()=>toggle().props.onPress());
  assert.ok(screen().includes(url));
  assert.ok(screen().includes("Open catalog page"));
  assert.ok(screen().includes("Open file in browser"));
  await act(async()=>toggle().props.onPress());
  assert.ok(!screen().includes(url));
 } finally {await act(async()=>tree.unmount())}
});
