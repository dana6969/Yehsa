import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {textOf} from './test_render_setup.mjs';
import MorePane from './src/phone/MorePane.js';
import CommandSheet from './src/phone/CommandSheet.js';
import FieldPane,{FIELD_GROUPS} from './src/phone/FieldPane.js';
import {SETTINGS_CATEGORIES,SETTINGS_ITEMS,DESTINATIONS} from './src/phone/nav_model.js';
import {textLayout} from './src/phone/text_layout.js';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
async function render(Component,props,check){
 let tree;
 await act(async()=>{tree=create(React.createElement(Component,props))});
 const buttons=()=>tree.root.findAllByType('Pressable');
 const press=async label=>{
  const row=buttons().find(n=>n.props.accessibilityLabel===label);
  assert.ok(row,'Missing '+label);
  assert.ok(!row.props.disabled,label);
  await act(async()=>row.props.onPress());
 };
 try {await check({buttons,press,text:()=>textOf(tree.toJSON()),tree})}
 finally {await act(async()=>tree.unmount())}
}
test("All Settings rows open the correct item and match their own search labels",async()=>{
 let opened;
 await render(MorePane,{onOpen:item=>{opened=item.id},onBack:()=>{}},async({press,text,tree})=>{
  for(const cat of SETTINGS_CATEGORIES){
   await press(cat.label);
   for(const item of cat.items){
    assert.ok(text().includes(item.hint),item.label);
    await press(item.label);assert.equal(opened,item.id);
   }
   await press(cat.label);
  }
  const input=tree.root.findByType('TextInput');
  for(const item of SETTINGS_ITEMS){
   await act(async()=>input.props.onChangeText(item.label));
   assert.ok(text().includes(item.label),item.label);
  }
  console.log("Settings",SETTINGS_CATEGORIES.length,SETTINGS_ITEMS.length);
 });
});
test("Command sheet opens all registered destinations in order", async()=>{
 let opened;
 await render(CommandSheet,{onGo:item=>{opened=item.id},onClose:()=>{},onAsk:()=>{}},async({buttons,press})=>{
  await press('Browse all tools and settings');
  const rows=buttons().slice(-DESTINATIONS.length);
  assert.equal(rows.length,DESTINATIONS.length);
  for(const [i,row] of rows.entries()){
   const item=DESTINATIONS[i];
   assert.equal(row.props.accessibilityLabel,item.label);
   await act(async()=>row.props.onPress());
   assert.equal(opened,item.id);
  }
  console.log('Commands',rows.length);
 });
});
test('All Field category pages include each tool name and hint',async()=>{
 for(const group of FIELD_GROUPS){
  await render(FieldPane,{waypoints:[],mapPacks:[]},async({press,text})=>{
   await press(group.label);
   for(const item of group.tiles){
    assert.ok(text().includes(item.label),item.label);
    assert.ok(text().includes(item.sub),item.sub);
   }
  });
 }
 console.log("Field",FIELD_GROUPS.length,FIELD_GROUPS.flatMap(g=>g.tiles).length);
});
test('Field columns and map rail across 168,000 viewport and text-size combinations',()=>{
 let count=0;
 for(let w=280;w<980;w++){
  for(const app of [1,1.2]){
   let prev=0,stacked=false;
   for(let i=0;i<120;i++){
    const font=(81+i)/100,scale=Math.max(1,font*app);
    const {tileBasis,railWidth}=textLayout(w,font,app);
    assert.ok(railWidth>=64 && railWidth>=prev && railWidth<=104);
    prev=railWidth;
    if(tileBasis==='47%'){
     assert.ok(!stacked);
     assert.ok((w-44-10)/2 >= 132*scale);
     assert.ok((w-44)*.94+10<=w-44);
    } else {assert.equal(tileBasis,'100%');stacked=true;}
    count++;
   }
  }
 }
 assert.equal(count,168000);
});

import {documentIntent,findDocuments,docSearchNotice} from './symbolic/docs/doc_find.js';
for(const term of ['Hermetic manuscripts','Hermes Trismegistus','Executive Order 12333']){
 test('Library of Congress only, including numbered records: '+term,async()=>{
  const intent=documentIntent('download Library of Congress: '+term);
  const calls=[];
  const result=await findDocuments({intent,fetchImpl:async(url,init={})=>{
   calls.push(new URL(url));
   const api=url.startsWith("https://www.loc.gov/search/");
   const title=term==='Executive Order 12333'?term:'The Book of Hermes the Wise';
   const results=[{id:"https://www.loc.gov/item/2021667350/",title},{id:"https://lccn.loc.gov/2021667350",title}];
   return new Response(init.method==="HEAD"?null:api?JSON.stringify({results}):"",{status:api?200:404,headers:{"content-type":api?"application/json":"text/html"}});
  }});
  assert.ok(calls.length && calls.every(u=>u.hostname==='www.loc.gov'));
  assert.equal(calls[0].searchParams.get("q"),term);
  assert.equal(result.sent,term);
  assert.equal(result.candidates.length,1);
  assert.equal(result.candidates[0].downloadable,false);
  assert.ok(docSearchNotice(intent).includes(term));
  assert.ok(!result.disclosure.includes('to a web search'));
 });
}
test('An empty named catalog stays empty, including on PubMed',async()=>{
 for(const [name,host] of [['Library of Congress','www.loc.gov'],['PubMed','www.ebi.ac.uk']]){
  const hosts=[];
  const result=await findDocuments({intent:documentIntent('download '+name+': historic manuscripts'),fetchImpl:async url=>{
   hosts.push(new URL(url).hostname);
   return new Response(JSON.stringify({results:[],resultList:{result:[]}}),{headers:{'content-type':'application/json'}});
  }});
  assert.deepEqual(hosts,[host]);assert.equal(result.ok,false);assert.match(result.reason,/No matching records/);
 }
});
