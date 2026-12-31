import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {DESTINATIONS, SETTINGS_ITEMS, destinationActions, settingsActions} from './src/phone/nav_model.js';
test('R19.3 retains app identity and increments Android version',()=>{
 const {expo}=JSON.parse(fs.readFileSync(new URL('./app.json',import.meta.url),'utf8'));
 assert.equal(expo.android.package,'com.dana6969.axi0net');
 assert.equal(expo.android.versionCode,3);
 assert.equal(expo.version,'19.3.0');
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
test('notice text integrity and unique grouping',()=>{
 const inventory=JSON.parse(fs.readFileSync(new URL('./licenses/production-notices.json',import.meta.url),'utf8'));
 assert.ok(inventory.groups.length>300);
 assert.equal(new Set(inventory.groups.map(g=>g.hash)).size,inventory.groups.length);
 for(const group of inventory.groups) assert.equal(createHash('sha256').update(group.body).digest('hex'),group.hash);
 assert.ok(inventory.missing.length>0);
});
