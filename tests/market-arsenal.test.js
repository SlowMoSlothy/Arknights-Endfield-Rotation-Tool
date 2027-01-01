import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createMarketApi, validateArsenalRotations } from '../endfield/js/data/marketData.js';
import { arsenalSectionMarkup, dailyOfferEnd, formatCountdown, weeklyRotations, mountArsenal } from '../endfield/js/ui/marketArsenal.js';

const prior = {
  offer_id:'offer-old', name:'Old Weapon', price:400,
  opens_at:'2026-11-05T17:00:00Z', closes_at:'2026-11-12T17:00:00Z',
};
const active = {
  offer_id:'offer-now', name:'Clannibal', price:2480,
  opens_at:'2026-11-12T17:00:00Z', closes_at:'2026-11-19T17:00:00Z',
};
const next = {
  offer_id:'offer-next', name:'<Sundered Prince>', price:2480,
  opens_at:'2026-11-19T17:00:00Z', closes_at:'2026-11-24T22:00:00Z',
};
const later = {
  offer_id:'offer-later', name:'Later Weapon', price:400,
  opens_at:'2026-11-24T22:00:00Z', closes_at:'2026-12-02T17:00:00Z',
};
const at = '2026-11-17T10:52:05.332Z';
const weekly = { period:'weekly', observed_at:at, source_id:'a'.repeat(64), offers:[prior, later, active, next] };
const daily = { period:'daily', observed_at:at, source_id:'b'.repeat(64), offers:[{ offer_id:'one', name:'Long Road', price:20 }] };

test('Arsenal snapshot refresh accepts repeated data and rejects a missing insertion target', (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'arsenal-snapshot-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const page = path.join(directory, 'endfield', 'arsenal', 'index.html');
  fs.mkdirSync(path.dirname(page), { recursive: true });
  const config = '<script id="arsenal-config" type="application/json">' + JSON.stringify({
    url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture',
  }) + '</script>';
  fs.writeFileSync(page, config + '<div id="arsenal-content" class="arsenal-sections"></div>');

  const script = fileURLToPath(new URL('../scripts/build-arsenal-snapshot.mjs', import.meta.url));
  const preload = 'data:text/javascript,' + encodeURIComponent(`
    Date.now = () => ${Date.parse(at)};
    globalThis.fetch = async () => Response.json(${JSON.stringify([daily, weekly])});
  `);
  const refresh = () => spawnSync(process.execPath, ['--import', preload, script], {
    cwd: directory,
    encoding: 'utf8',
  });

  const first = refresh();
  assert.equal(first.status, 0, first.stderr);
  const snapshot = fs.readFileSync(page, 'utf8');
  assert.match(snapshot, /id="arsenal-static-snapshot"/);
  assert.match(snapshot, /Long Road/);

  const repeated = refresh();
  assert.equal(repeated.status, 0, repeated.stderr);
  assert.equal(fs.readFileSync(page, 'utf8'), snapshot);

  const missingTarget = config + '<main>Missing snapshot target</main>';
  fs.writeFileSync(page, missingTarget);
  const failed = refresh();
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /Could not insert snapshot/);
  assert.equal(fs.readFileSync(page, 'utf8'), missingTarget);
});

test('reads Arsenal Exchange through the public market API', async ()=>{
  const api = createMarketApi({ url:'https://fixture.supabase.co', key:'sb_publishable_fixture' },async(url,options)=>{
    assert.equal(new URL(url).pathname, '/rest/v1/ef_arsenal_rotations');
    assert.equal(options.method, undefined);
    assert.equal(options.headers.apikey, 'sb_publishable_fixture');
    return Response.json([daily, weekly]);
  });
  assert.deepEqual(await api.arsenal(), [daily, weekly]);
  assert.throws(()=>validateArsenalRotations([weekly,weekly]));
  assert.throws(()=>validateArsenalRotations([{...weekly,offers:[{...next,closes_at:next.opens_at}]}]));
});

test('weekly schedule moves at the exact server boundary and lists future dates in order', ()=>{
  const {active:current,upcoming} = weeklyRotations(weekly.offers, Date.parse(at));
  assert.deepEqual(current,[active]);
  assert.deepEqual(upcoming.map(group=>group.opens_at),[next.opens_at,later.opens_at]);
  const change = weeklyRotations(weekly.offers,Date.parse(next.opens_at));
  assert.deepEqual(change.active,[next]);
  assert.deepEqual(change.upcoming.flatMap(group=>group.offers),[later]);
  const html = arsenalSectionMarkup([daily,weekly], Date.parse(at))['arsenal-upcoming-offers'];
  assert.match(html,/19 Nov 2026(?:,| at)? 18:00/);
  assert.match(html,/24 Nov 2026(?:,| at)? 23:00/);
  assert.match(html,/Starts in<\/span>\s*<strong data-countdown-until="2026-11-19T17:00:00Z"/);
  assert.match(html,/&lt;Sundered Prince&gt;/);
  assert.doesNotMatch(html,/Old Weapon/);
});

test('weapon cards link to their catalog pages across rotations and unlisted weapons stay readable', () => {
  const portraits = [
    { name:'Clannibal', image:'/endfield/assets/weapons/clannibal.png', rarity:6, href:'/endfield/weapons/clannibal/' },
    { name:'Long Road', image:'/endfield/assets/weapons/long_road.png', rarity:4, href:'/endfield/weapons/long_road/' },
    { name:'Sundered Prince', image:'/endfield/assets/weapons/sundered_prince.png', rarity:6, href:'/endfield/weapons/sundered_prince/' },
  ];
  const html = Object.values(arsenalSectionMarkup([daily, weekly], Date.parse(at), portraits)).join('');
  assert.deepEqual([...html.matchAll(/<img src="([^"]+)"/g)].map(match => match[1]),
    portraits.map(portrait => portrait.image));
  assert.deepEqual([...html.matchAll(/<a class="weapon-tile arsenal-offer"[^>]+href="([^"]+)" target="_blank" rel="noopener"/g)].map(match => match[1]),
    portraits.map(portrait => portrait.href));
  assert.match(html, /aria-label="&lt;Sundered Prince&gt; \(opens in a new tab\)"/);
  assert.match(html, /data-rarity="4"/);
  assert.match(html, /class="portrait-card weapon-art"/);
  assert.match(html, /aria-label="4 stars">★★★★/);
  assert.match(html, /<h3 class="arsenal-weapon-name">Later Weapon<\/h3>/);
});

test('daily offers are sorted by rarity', () => {
  const offers = [
    { offer_id:'unknown', name:'Unlisted Weapon', price:900 },
    daily.offers[0],
    { offer_id:'five-first', name:'Twelve Questions', price:200 },
    { offer_id:'five-second', name:'Chimeric Justice', price:400 },
  ];
  const weapons = [
    { name:'Long Road', rarity:4 },
    { name:'Twelve Questions', rarity:5 },
    { name:'Chimeric Justice', rarity:5 },
  ];
  const html = arsenalSectionMarkup([{ ...daily, offers }, weekly], Date.parse(at), weapons)['arsenal-daily-offers'];
  const headings = [...html.matchAll(/<h3[^>]*>([^<]+)<\/h3>/g)].map(([, heading]) => heading);
  assert.deepEqual(headings, ['Twelve Questions', 'Chimeric Justice', 'Long Road', 'Unlisted Weapon']);
  assert.equal(offers[0].name, 'Unlisted Weapon');
});

test('daily offers end at the server reset, including on a Berlin daylight saving change', () => {
  assert.equal(dailyOfferEnd('2026-03-29T08:59:58.999Z'), '2026-03-29T09:00:00.000Z');
  assert.equal(dailyOfferEnd('2026-03-29T08:59:59.999Z'), '2026-03-30T09:00:00.000Z');
  assert.equal(dailyOfferEnd('2026-03-29T09:00:00.000Z'), '2026-03-30T09:00:00.000Z');
  const cutoff = Date.parse(dailyOfferEnd(at));
  assert.match(arsenalSectionMarkup([daily], cutoff - 1)['arsenal-daily-offers'], /Long Road/);
  const expired = arsenalSectionMarkup([daily], cutoff)['arsenal-daily-offers'];
  assert.match(expired, /Daily rotation ended/);
  assert.doesNotMatch(expired, /Long Road/);
  assert.equal(formatCountdown(1), '00m 01s');
  assert.equal(formatCountdown(-1000), '00m 00s');
  assert.equal(formatCountdown(90061000), '1d 01h 01m 01s');
});

test('a new rotation received just before reset stays visible throughout the new day', () => {
  const resetRotation = { ...daily, observed_at:'2026-11-21T08:59:59.554Z' };
  assert.equal(dailyOfferEnd(resetRotation.observed_at), '2026-11-22T09:00:00.000Z');
  const current = arsenalSectionMarkup([resetRotation], Date.parse('2026-11-21T09:02:00Z'));
  assert.match(current['arsenal-daily-offers'], /Long Road/);
  assert.match(current['arsenal-daily-offers'], /data-countdown-until="2026-11-22T09:00:00.000Z"/);

  const expired = arsenalSectionMarkup([resetRotation], Date.parse('2026-11-22T09:00:00Z'));
  assert.doesNotMatch(expired['arsenal-daily-offers'], /Long Road/);
  assert.match(expired['arsenal-daily-offers'], /Daily rotation ended/);
});

test('the live countdown advances and past daily offers expire while offline', async (t) => {
  const nodes=new Map();
  let clock = Date.parse(at);
  t.mock.method(Date, 'now', () => clock);
  let secondTick;
  const doc = {
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, {
        addEventListener() {},
        set innerHTML(html) {
          this.html = html;
          this.timers = Array.from(html.matchAll(/data-countdown-until="([^"]+)"/g), ([, countdownUntil]) => ({
            dataset: { countdownUntil },
          }));
        },
        get innerHTML() { return this.html; },
        querySelectorAll() { return [...nodes.values()].flatMap(node => node.timers ?? []); },
      });
      return nodes.get(id);
    },
    addEventListener() {},
    defaultView: { setInterval(callback) { secondTick = callback; } },
  };
  const newDaily={...daily,observed_at:'2026-11-18T09:00:00Z',source_id:'c'.repeat(64),offers:[{offer_id:'two',name:'New Weapon',price:400}]};
  let result=[daily,weekly];
  const refresh=mountArsenal(doc,{async arsenal(){if(!result)throw Error('offline');return result;}});
  await Promise.resolve();
  const dailyContent = nodes.get('arsenal-daily-offers');
  const weeklyContent = nodes.get('arsenal-weekly-offers');
  const dailyTimer = () => dailyContent.timers.find(timer => timer.dataset.countdownUntil === dailyOfferEnd(at));
  assert.match(dailyContent.innerHTML,/Long Road/);
  assert.equal(dailyTimer().textContent, '22h 07m 55s');
  clock += 1000;
  secondTick();
  assert.equal(dailyTimer().textContent, '22h 07m 54s');
  clock = Date.parse(dailyOfferEnd(at));
  secondTick();
  assert.doesNotMatch(dailyContent.innerHTML, /Long Road/);

  result=[newDaily];
  await refresh();
  assert.match(dailyContent.innerHTML,/New Weapon/);
  assert.doesNotMatch(dailyContent.innerHTML,/Long Road/);
  result=null;
  await refresh();
  assert.match(dailyContent.innerHTML,/New Weapon/);
  assert.match(nodes.get('arsenal-status').textContent,/Connection unavailable/);
  clock = Date.parse(next.opens_at);
  secondTick();
  assert.doesNotMatch(dailyContent.innerHTML, /New Weapon/);
  assert.doesNotMatch(weeklyContent.innerHTML, /Clannibal/);
  assert.match(weeklyContent.innerHTML, /&lt;Sundered Prince&gt;<\/h3>[\s\S]*?Available for<\/span>\s*<strong data-countdown-until="2026-11-24T22:00:00Z"/);
});
