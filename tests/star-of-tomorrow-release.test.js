import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildReleaseSql, refreshStarOfTomorrow, release } from '../tools/refresh-star-of-tomorrow.js';
import { createWeaponIndex, createWeaponPage, weaponImage, applyReleasedWeaponPreview } from '../tools/build-weapon-pages.js';
const {weapon, profile, passiveRanks}=release;
const env={SUPABASE_URL:'https://testproject.supabase.co',SUPABASE_ANON_KEY:'test-public',SUPABASE_ACCESS_TOKEN:'test-token'};
const preview={weapon_key:weapon.weapon_key,game:weapon.game,name:weapon.name,weapon_type:weapon.weapon_type,rarity:weapon.rarity,base_atk:null,base_stats_level:null,passive_name:'Assault (announced)',sort_order:87,created_at:'2026-11-25',raw_data:{dataStatus:'announced_preview',sourceNote:'old',custom:'preserve'}};
function database(initial=preview,{existingProfile, readOnly=false, corrupt=false}={}) {
  let row=structuredClone(initial), p=existingProfile; const writes=[];
  const get=async(_url,options)=>{
    const body=JSON.parse(options.body);
    if(body.query.includes('current_setting'))return [{transaction_read_only:readOnly?'on':'off',default_transaction_read_only:'off',in_recovery:false,database_size_bytes:1}];
    if(body.read_only)return body.query.includes('essence_profiles')?(p?[structuredClone(p)]:[]):[structuredClone(row)];
    writes.push(body.query); row={...row,...weapon,raw_data:{...row.raw_data,...weapon.raw_data}}; p=structuredClone(profile); if(corrupt) row.base_atk=0; return [];
  };
  return {get,writes};
}
test('released catalog has all independent level and rank tables, preserves image and shows full damage buff',()=>{
  assert.equal(weapon.base_atk,411); assert.equal(weapon.base_stats_level,90);
  assert.deepEqual(weapon.raw_data.catalogImport.atkStats.map(p=>p.level),Array.from({length:90},(_,i)=>i+1));
  assert.equal(weapon.raw_data.catalogImport.atkStats[0].atk,42);assert.equal(weapon.raw_data.catalogImport.atkStats.at(-1).atk,411);
  assert.deepEqual(profile.primary_values,[16,28,41,54,67,80,92,105,124]);
  assert.deepEqual(profile.secondary_values,[4.76,8.57,12.38,16.19,20,23.81,27.62,31.43,37.14]);
  assert.deepEqual(passiveRanks.map(p=>p.teamDamagePercent),[6.5,7.8,9.1,10.4,11.7,13,14.3,15.6,18.2]);
  assert.equal(passiveRanks.every(p=>p.durationSeconds===20 && p.maxStacks===1),true);
  assert.equal(profile.skill_descriptions.length,9);assert.equal(profile.verified,false);
  const row={...weapon,profile};assert.equal(weaponImage(row),'/endfield/assets/weapons/star_of_tomorrow.png');
  assert.match(createWeaponIndex([row]),/ATK <strong>411<\/strong><small>Lv\. 90/);
  const page=createWeaponPage(row,[row]);assert.doesNotMatch(page,/Announced preview|<dd>Unknown<\/dd>/);assert.match(page,/37\.14%/);assert.match(page,/18\.2% Physical and Arts DMG Dealt/);
  assert.match(page,/Level 90<\/span><strong>411/);assert.equal((page.match(/class="weapon-skill-rank"/g)||[]).length,9);
});
test('one-weapon migration updates once and preserves unrelated raw data, refuses existing or changed state',async()=>{
  const db=database();assert.equal((await refreshStarOfTomorrow({env,get:db.get})).changed,true);assert.equal(db.writes.length,1);
  assert.equal(fs.readFileSync(new URL('../supabase/star_of_tomorrow_release.sql',import.meta.url),'utf8'),buildReleaseSql());
  assert.match(buildReleaseSql(),/where w\.weapon_key = 'star_of_tomorrow'/);
  assert.match(buildReleaseSql(),/raw_data = coalesce\(w\.raw_data/);
  assert.doesNotMatch(buildReleaseSql(),/delete from|on conflict/i);
  assert.equal((await refreshStarOfTomorrow({env,get:db.get})).changed,false);assert.equal(db.writes.length,1);
  for(const instance of [database({...preview,name:'Wrong'}),database({...preview,base_atk:412}),database(preview,{existingProfile:profile}),database(preview,{readOnly:true})]) {await assert.rejects(refreshStarOfTomorrow({env,get:instance.get}));assert.equal(instance.writes.length,0);}
  await assert.rejects(refreshStarOfTomorrow({env,get:database(preview,{corrupt:true}).get}),/read-back mismatch/);
});

test('catalog release fallback replaces only the exact old preview; complete and unexpected rows survive', () => {
  const row=applyReleasedWeaponPreview({...preview,profile:null});
  assert.equal(row.base_atk,411);assert.equal(row.profile.primary_values[8],124);
  assert.equal(row.created_at,preview.created_at);assert.equal(row.sort_order,87);
  assert.equal(row.raw_data.custom,'preserve');assert.equal(row.catalogSnapshot,true);
  assert.match(createWeaponPage(row,[row]),/Catalog snapshot checked:/);
  assert.match(createWeaponPage(row,[row]),/underlying database preview is awaiting migration/);
  const variants=[{...preview,...weapon,profile},{...preview,profile},{...preview,base_atk:412},{...preview,weapon_key:'other'},{...preview,name:'Unexpected'}];
  for(const candidate of variants) assert.equal(applyReleasedWeaponPreview(candidate),candidate);
});
