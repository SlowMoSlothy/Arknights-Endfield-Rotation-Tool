// One-weapon release migration. Do not reimport or modify unrelated catalog rows.
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { checkDatabaseWriteAccess, publicConfiguration, requestJson } from './sync-endfield-equipment.js';

export const release = JSON.parse(await fs.readFile(new URL('./data/star-of-tomorrow-release.json', import.meta.url), 'utf8'));
const { weapon, profile } = release;
const key = 'star_of_tomorrow';
const literal = value => `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;
const matchesFields = (row, fields) => Object.entries(fields).every(([field,value]) => isDeepStrictEqual(row?.[field], value));
const weaponFields = Object.fromEntries(Object.entries(weapon).filter(([field]) => field !== 'raw_data'));
const complete = (row, existingProfile) => matchesFields(row, weaponFields) && matchesFields(row.raw_data, weapon.raw_data) && matchesFields(existingProfile, profile);

export function buildReleaseSql() {
  const fields = Object.keys(weaponFields).filter(field => field !== 'weapon_key');
  const profileFields = Object.keys(profile);
  return `begin;
set local standard_conforming_strings=on;
lock table public.weapons, public.weapon_essence_profiles in share row exclusive mode;
do $guard$ begin
  if not exists (select 1 from public.weapons where weapon_key = '${key}' and game = 'arknights_endfield' and name = 'Star of Tomorrow' and weapon_type = 'handcannon' and rarity = 5 and raw_data->>'dataStatus' = 'announced_preview' and base_atk is null and base_stats_level is null and passive_name = 'Assault (announced)') then
    raise exception 'Unexpected Star of Tomorrow state; no changes made';
  end if;
  if exists (select 1 from public.weapon_essence_profiles where weapon_key = '${key}') then
    raise exception 'Existing Star of Tomorrow profile; no changes made';
  end if;
end $guard$;
update public.weapons as w set
  ${fields.map(field => `${field} = r.${field}`).join(',\n  ')},
  raw_data = coalesce(w.raw_data, '{}'::jsonb) || r.raw_data,
  updated_at = now()
from jsonb_populate_record(null::public.weapons, ${literal(weapon)}) r
where w.weapon_key = '${key}';
insert into public.weapon_essence_profiles (${profileFields.join(', ')})
select ${profileFields.join(', ')} from jsonb_populate_record(null::public.weapon_essence_profiles, ${literal(profile)});
commit;\n`;
}

export async function refreshStarOfTomorrow({ env = process.env, get = requestJson } = {}) {
  const config = await publicConfiguration(env);
  const ref = new URL(config.url).hostname.match(/^([a-z0-9]+)\.supabase\.co$/)?.[1];
  const token = env.SUPABASE_ACCESS_TOKEN;
  if (!ref || !token) throw new Error('Missing Supabase management access');
  const query = (sql, readOnly) => get(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql, read_only: readOnly })
  });
  const read = async () => {
    const [rows, profiles] = await Promise.all(['weapons','weapon_essence_profiles'].map(table => query(`select * from public.${table} where weapon_key = '${key}' /* ${randomUUID()} */`, true)));
    if (rows?.length !== 1 || !Array.isArray(profiles) || profiles.length > 1 || !matchesFields(rows[0], {weapon_key:key,game:weapon.game,name:weapon.name,weapon_type:weapon.weapon_type,rarity:weapon.rarity})) throw new Error('Unexpected Star of Tomorrow identity');
    return { row:rows[0], existingProfile:profiles[0] };
  };
  const { row, existingProfile } = await read();
  if (complete(row, existingProfile)) return {changed:false, weaponKey:key, baseAtk:411};
  if (row.raw_data?.dataStatus !== 'announced_preview' || row.base_atk !== null || row.base_stats_level !== null || row.passive_name !== 'Assault (announced)' || existingProfile) throw new Error('Unexpected Star of Tomorrow state; no changes made');
  await checkDatabaseWriteAccess(ref, token, get);
  await query(buildReleaseSql(), false);
  const after = await read();
  if (!complete(after.row,after.existingProfile) || after.row.sort_order !== row.sort_order || after.row.created_at !== row.created_at || !matchesFields(after.row.raw_data,{...row.raw_data,...weapon.raw_data})) throw new Error('Star of Tomorrow read-back mismatch; inspect before retrying');
  return {changed:true,weaponKey:key,baseAtk:411};
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  refreshStarOfTomorrow().then(result => console.log(JSON.stringify(result))).catch(error => { console.error(error.message); process.exitCode = 1; });
}
