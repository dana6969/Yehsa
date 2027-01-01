import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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

import storage from '@react-native-async-storage/async-storage';
import {ACTIVITY_KEY,ACTIVITY_PROFILES,arrangeField} from './symbolic/activity_profile.js';
import {initialGpsMap,grantGpsConsent,revokeGpsConsent,applyGpsSample} from './symbolic/gps_map.js';
const tools=FIELD_GROUPS.flatMap(group=>group.tiles);

test('Enter opens exact command and Field names, while questions stay in Ask',async()=>{
 let action;
 await render(CommandSheet,{onGo:item=>{action=item.id},onAsk:()=>{action='question'},onClose:()=>{}},async({tree})=>{
  const input=tree.root.findByType('TextInput');
  async function submit(value,expected){
   action=null;
   await act(async()=>input.props.onChangeText(value));
   await act(async()=>input.props.onSubmitEditing());
   assert.equal(action,expected,value);
  }
  for(const item of DESTINATIONS) await submit(' '+item.label.toUpperCase().replaceAll(' ','   ')+' ',item.id);
  const sharedRoutes={connect:'people',packs:'mappacks'};
  for(const item of tools) await submit(item.label,sharedRoutes[item.id] || item.id);
  for(const q of ['Where is the map','First aid?','Map？','Map؟','¿Cómo estás?','天気は？','هل أنت هنا؟']) await submit(q,'question');
 });
});

test('Every tool can be selected without launching it, cleared, and restored after reopening',async()=>{
 await storage.clear();
 await storage.setItem(ACTIVITY_KEY,'custom');
 const props={waypoints:[],mapPacks:[],onEmergency:()=>assert.fail('Emergency opened')};
 const visit=check=>render(FieldPane,props,check);
 await visit(async({press,buttons,text})=>{
  assert.match(text(),/Tap Edit favorites/);
  await press('Edit favorites');
  const boxes=()=>buttons().filter(row=>row.props.accessibilityRole==='checkbox');
  assert.equal(boxes().length,tools.length);
  for(const tile of tools) await press(tile.label);
  assert.ok(boxes().every(row=>row.props.accessibilityState.checked));
  await press('Done');
  for(const tile of tools) assert.ok(buttons().some(row=>row.props.accessibilityLabel===tile.label),tile.label);
 });
 await storage.setItem(ACTIVITY_KEY,'everyday');
 await visit(async({press,buttons})=>{
  await press('Edit favorites');
  assert.equal(buttons().filter(row=>row.props.accessibilityState?.checked).length,tools.length);
  for(const tile of tools) await press(tile.label);
  await press('Done');
 });
 await visit(async({press,text})=>{
  assert.match(text(),/Tap Edit favorites/);
  await press('Edit favorites');
  await press('Use profile suggestions');
  await press('Done');
  assert.doesNotMatch(text(),/Tap Edit favorites/);
 });
 await storage.clear();
});

test('All profiles preserve every category and tool across shortcut pairs and collapsed states',()=>{
 let count=0;
 const groups=FIELD_GROUPS;
 const original=new Map(groups.map(group=>[group.id,group.tiles]));
 for(const profile of ACTIVITY_PROFILES){
  for(let mask=0;mask<2**groups.length;mask++){
   const collapsed=Object.fromEntries(groups.map((g,i)=>[g.id,Boolean(mask & (1<<i))]));
   for(const first of tools) for(const second of [null,...tools]){
    const favorites=second?[first.id,second.id]:[first.id];
    const home=arrangeField({groups,profileId:profile.id,collapsed,favorites});
    assert.equal(home.profile.id,profile.id);
    assert.equal(home.toolCount,tools.length);
    assert.equal(new Set(home.sections.map(s=>s.id)).size,groups.length);
    for(const group of home.sections){
     assert.equal(group.tiles,original.get(group.id));
     assert.equal(group.collapsed,collapsed[group.id]);
    }
    assert.equal(home.favorites[0],first);
    assert.equal(home.favorites.length,second && first!==second?2:1);
    if(second && first!==second) assert.equal(home.favorites[1],second);
    count++;
   }
  }
 }
 console.log('Field arrangements',count);
 assert.ok(count>=430848);
});

test('GPS consent and freshness every hour of a leap year across hemispheres',()=>{
 let count=0;
 for(let hour=0;hour<366*24;hour++){
  const now=Date.UTC(2028,0,1,hour);
  const sample={latitude:hour%181-90,longitude:hour%361-180,accuracy:8,timestamp:now};
  const off=initialGpsMap(),on=grantGpsConsent(off);
  const fresh=applyGpsSample(on,sample,now);
  for(const [session,status] of [[applyGpsSample(off,sample,now),'off'],[fresh,'locked'],
    [applyGpsSample(on,sample,now+15000),'searching'],[applyGpsSample(revokeGpsConsent(fresh),sample,now),'off']]){
   assert.equal(session.status,status);
   assert.equal(session.shared,false);
   if(status==='locked'){
    assert.equal(session.fix.latitude,sample.latitude);
    assert.equal(session.fix.longitude,sample.longitude);
   }else assert.equal(session.fix,null);
   count++;
  }
 }
 assert.equal(count,35136);
});

test('Offline catalog searches send nothing and identify the connection problem',async()=>{
 for(const source of ['Library of Congress','PubMed']){
  const result=await findDocuments({intent:documentIntent('download '+source+': public records'),fetchImpl:null});
  assert.equal(result.offline,true);
  assert.equal(result.sent,'');
  assert.deepEqual(result.candidates,[]);
 }
});

import {profileOf,preferredMode} from './symbolic/converse/profile.js';
import {searchSettings} from './src/phone/nav_model.js';

test('Names in different scripts preserve spelling and do not select a support style',()=>{
 for(const user of ["O’Connor","Ana-María","Zoë","李","あき","نور","Иван","निशा","שי","은지","A\u0301ine",""]){
  const profile=profileOf({user});
  assert.equal(profile.user,user);
  assert.equal(preferredMode(profile,"work"),'ask');
  assert.equal(profile.learning,false);
 }
 assert.deepEqual(searchSettings('líbrary'),searchSettings('library'));
 for(const query of ['地','地图','موقع','карта']) assert.deepEqual(searchSettings(query),[]);
});

test('Each activity exposes Library and every Field category even with invalid saved preferences',async()=>{
 try {
  for(const profile of ACTIVITY_PROFILES){
   await storage.setItem(ACTIVITY_KEY,profile.id);
   await storage.setItem('yehsa.field.favorites.v1','{"invalid":true}');
   await storage.setItem('yehsa.field.collapsed.v1','null');
   for(const group of FIELD_GROUPS){
    await render(FieldPane,{waypoints:[],mapPacks:[]},async({buttons,press})=>{
     const labels=()=>buttons().map(row=>row.props.accessibilityLabel);
     assert.ok(labels().includes('Activity, '+profile.label));
     assert.ok(labels().includes('Library'));
     await press(group.label);
     for(const tile of group.tiles) assert.ok(labels().includes(tile.label),profile.id+' '+tile.id);
    });
   }
  }
 } finally {await storage.clear();}
});

import OfflineChat from './src/phone/OfflineChat.js';
import {offlineAnswer,verifyPack,MODEL_BYTES} from './symbolic/offline_chat.js';

test('Private questions use only selected visible notes, with explicit install and removal',async()=>{
 let ready=false,downloads=0,removed=0,cancelled=0;
 const prompts=[];
 const runtime={supported:true,installed:async()=>ready,
   install:async()=>{downloads++;ready=true},remove:async()=>{removed++;ready=false},
   generate:async messages=>{prompts.push(messages);throw new Error("unavailable")},
   cancel:()=>{cancelled++}};
 const store={notes:[{id:'a',title:'Key',text:'The key is in drawer 2.'},
   {id:'b',title:'Spare',text:'Unselected private information.'},
   {id:'c',title:'Hidden',hidden:true,text:'Hidden private information.'}]};
 await render(OfflineChat,{runtime,store},async({press,text,tree})=>{
   const ask=async q=>{
     const input=tree.root.findAllByType('TextInput').find(n=>n.props.accessibilityLabel==='Offline question');
     await act(async()=>input.props.onChangeText(q));
     await press('Ask offline');
   };
   assert.equal(downloads,0);
   assert.ok(!text().includes('Hidden'));
   await press('Use note — Key');
   await ask('Where is the key?');
   assert.match(text(),/Saved note/);
   await ask('What is 27 times 43?');
   assert.match(text(),/1161/);
   assert.equal(prompts.length,0);
   await press('Download offline model');
   assert.equal(downloads,1);
   await ask('Describe the drawer.');
   assert.equal(prompts.length,1);
   assert.match(prompts[0][1].content,/drawer 2/);
   assert.doesNotMatch(JSON.stringify(prompts),/private information/);
   assert.match(text(),/Nothing was sent/);
   await press('Remove offline model');
   assert.equal(removed,0);
   await press('Confirm removal of model only');
   assert.equal(removed,1);
   assert.match(text(),/drawer 2/);
 });
 assert.equal(cancelled,1);
});

test('Offline answers preserve decimal coordinates, avoid invented answers and reject incomplete packs',async()=>{
 const no=()=>assert.fail('Unexpected model invocation');
 const note='Camp is at 44.501, -69.247. Gate is locked.';
 assert.equal((await offlineAnswer('Where is Camp?',note,no)).text,'Camp is at 44.501, -69.247.');
 assert.equal((await offlineAnswer('What time is it?',null,no)).source,'Device clock');
 assert.equal((await offlineAnswer('Read my note',note,no)).text,note);
 assert.equal(await verifyPack(MODEL_BYTES-1,no),false);
 assert.equal(await verifyPack(MODEL_BYTES,async()=>''),false);
 await assert.rejects(offlineAnswer('Describe the night sky',null,async()=>' '),/no answer/);
});

test('Safety questions never reach the optional offline model',async()=>{
 const no=()=>assert.fail('Safety question reached the model');
 for (const q of [
  'What if I get lost in the woods at dusk?',
  'Suppose my buddy is bleeding badly, what do I do?',
  'If I am hypothermic what should I do?',
  'Suppose I fall through the ice, what should I do?',
  'Imagine the water is cloudy, can I drink it?',
  'Anyway, how do I purify water?',
  'How do I treat a snakebite?',
  'How do I treat frostbite?',
  'My child is dehydrated, what should I do?',
  'Should I keep walking the trail in the rain?'
 ]) {
  const result=await offlineAnswer(q,null,no);
  assert.equal(result.source,'Ask Yehsa',q);
  assert.match(result.text,/SOS/);
 }
});

test('catalog Ask wording keeps the R19.3 download sentence',()=>{
 const app=fs.readFileSync('src/phone/YehsaApp.js','utf8');
 assert.match(app,/Catalog records open in the browser\. A file is saved only if you tap Download\./);
 assert.doesNotMatch(app,/Open records in your browser or tap Download to save a file/);
});

import {PinPicker} from "./src/phone/hunt_map.js";
import {PIN_ICONS} from "./symbolic/hunt/pin_styles.js";
test("Hunt pin picker reaches every icon with the chosen color",async()=>{
 let selected;
 await render(PinPicker,{onPick:(icon,color)=>{selected=[icon.id,color]}},async({press})=>{
  await press("Color · Default");
  await press("Blaze orange");
  let category="Essentials";
  for(const icon of PIN_ICONS){
   if(category!==icon.group){await press(icon.group); category=icon.group;}
   await press("Add "+icon.label);
   assert.deepEqual(selected,[icon.id,"orange"]);
  }
 });
});

import {MarkPin} from "./src/phone/hunt_map_ui.js";
import {partyPins as hunterPositions} from "./symbolic/hunt/party_map.js";
test("Numbered Hunt markers show a name and update age and open the matching member",async()=>{
 const member={id:"m2",name:"Rowan",boxPublic:"A",signPublic:"B",verified:true};
 const contact={...member,location:{latitude:45,longitude:-69,at:100000,exp:220000}};
 for(const age of [12000,82000]){
  const [mark]=hunterPositions({members:[member]},[contact],100000+age);
  let tapped=null;
  await render(MarkPin,{mark,onPress:()=>{tapped=mark.id}},async({press,text})=>{
   assert.match(text(),/Rowan/);
   assert.ok(text().includes((age/1000)+"s"));
   assert.equal(text().includes("Old"),age===82000);
   await press("Hunter 1, Rowan, "+mark.word);
   assert.equal(tapped,"hunter-m2");
  });
 }
});
