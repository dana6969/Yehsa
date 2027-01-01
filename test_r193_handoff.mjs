import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {DESTINATIONS, SETTINGS_ITEMS, destinationActions, settingsActions} from './src/phone/nav_model.js';
import {parseLoc} from './symbolic/docs/doc_sources.js';
test('R19.4.1 retains app identity and increments Android version',()=>{
 const {expo}=JSON.parse(fs.readFileSync(new URL('./app.json',import.meta.url),'utf8'));
 assert.equal(expo.android.package,'com.dana6969.axi0net');
 assert.equal(expo.android.versionCode,5);
 assert.equal(expo.version,'19.4.1');
 assert.equal(expo.extra.release,'R19.4.1');
 assert.equal(expo.extra.eas.projectId,'c8d0656a-c831-48f6-99e5-967719915699');
});
test('all settings are available from the command browser',()=>{
 assert.equal(new Set(DESTINATIONS.map(d=>d.id)).size,DESTINATIONS.length);
 for(const item of SETTINGS_ITEMS) {
  const target=DESTINATIONS.find(d=>d.id==='settings-'+item.id)||DESTINATIONS.find(d=>d.id===item.id);
  assert.ok(target,item.id);
  assert.deepEqual(destinationActions(target),settingsActions(item),item.id);
  assert.equal(target.request,item.go.request,item.id);
  assert.equal(target.tile,item.go.tile,item.id);
 }
});
test('Library of Congress catalog rows keep item pages, including lccn ids',()=>{
 const parsed=parseLoc({results:[
  {id:'http://lccn.loc.gov/2003626212',url:'//lccn.loc.gov/2003626212',title:'Historic U.S. maps',aka:['http://www.loc.gov/item/2003626212/']},
  {id:'http://www.loc.gov/item/98684696/',title:'Andersonville map'},
  {id:'https://example.org/item/invalid',title:'Not a LoC item'}
 ]});
 assert.equal(parsed.length,2);
 assert.equal(parsed[0].url,'https://www.loc.gov/item/2003626212/');
 assert.equal(parsed[0].downloadable,false);
 assert.equal(parsed[1].url,'https://www.loc.gov/item/98684696/');
});
test('notice text integrity and unique grouping',()=>{
 const inventory=JSON.parse(fs.readFileSync(new URL('./licenses/production-notices.json',import.meta.url),'utf8'));
 assert.ok(inventory.groups.length>300);
 assert.equal(new Set(inventory.groups.map(g=>g.hash)).size,inventory.groups.length);
 for(const group of inventory.groups) assert.equal(createHash('sha256').update(group.body).digest('hex'),group.hash);
 assert.ok(inventory.missing.length>0);
});
