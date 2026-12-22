import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { upcomingOperatorPreviews, selectUpcomingPreviews, createUpcomingOperatorPage, previewPortraitStyle } from '../tools/upcoming-operator-previews.js';
import { createIndexPage, writeGeneratedOutput, baseStyles, siteHeader } from '../tools/build-operator-pages.js';

test('the official nine cards cover ten figures without inventing combat classifications', () => {
  assert.equal(upcomingOperatorPreviews.length, 10);
  assert.equal(new Set(upcomingOperatorPreviews.map(row => row.icon_path)).size, 10);
  assert.equal(new Set(upcomingOperatorPreviews.map(row => row.raw_data.teaserPath)).size, 9);
  assert.equal(upcomingOperatorPreviews.filter(row => row.name.startsWith('Unrevealed Operator')).length, 7);
  for (const row of upcomingOperatorPreviews) {
    assert.equal(row.star, null);
    assert.equal(row.weapon_type, null);
    assert.equal(row.operator_class, 'unannounced');
    assert.equal(row.element_type, 'unannounced');
    const avatar = fs.readFileSync(path.join('endfield', row.icon_path));
    assert.equal(avatar.subarray(1, 4).toString(), 'PNG');
    assert.equal(avatar[25], 6, 'Avatar must retain its RGBA alpha channel');
    assert.ok(fs.statSync(path.join('endfield', row.raw_data.teaserPath)).size > 100);
    const [x, y, size] = row.raw_data.crop;
    assert.ok(x >= 0 && y >= 0 && x + size <= 1400 && y + size <= 596);
    assert.doesNotMatch(previewPortraitStyle(row), /NaN|Infinity/);
  }
});

test('a real profile supersedes its teaser, including aliases and hidden profiles', () => {
  const result = selectUpcomingPreviews([
    { slug: 'warfarin', name: 'Warfarin', is_visible: false },
    { slug: 'released-m3', name: 'M3' },
    { slug: 'new-name', name: 'Official Name', raw_data: { previewSlug: 'signal-prelink-02' } }
  ]);
  assert.equal(result.length, 7);
  assert.ok(!result.some(row => ['warfarin', 'm3', 'signal-prelink-02'].includes(row.slug)));
});

test('preview pages show unknown fields and sources without made-up stars or a planner entry', () => {
  for (const row of upcomingOperatorPreviews) {
    const html = createUpcomingOperatorPage(row, { styles: baseStyles(), header: siteHeader() });
    assert.match(html, /Upcoming · Preview/);
    assert.match(html, /<dd>Not announced<\/dd>/);
    assert.match(html, /5-m2XEedNlU/);
    assert.ok(html.includes(`data-content-id="${row.id}"`));
    assert.match(html, /data-profile-reaction="like"/);
    assert.match(html, /data-profile-reaction="dislike"/);
    assert.match(html, /supabaseClient\.js\?v=14/);
    assert.match(html, /profileEngagement\.js\?v=2/);
    assert.ok(html.includes(`/endfield/${row.icon_path}`));
    assert.ok(html.includes(`<img src="/endfield/${row.raw_data.teaserPath}" alt="Official SIGNAL PRELINK`));
    assert.doesNotMatch(html, /[★☆]|leader=|0-star|null-star/);
    for (const match of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) assert.doesNotThrow(() => JSON.parse(match[1]));
  }
  const index = createIndexPage(upcomingOperatorPreviews);
  assert.equal((index.match(/data-engagement-mode="summary"/g) || []).length, 10);
  assert.doesNotMatch(index, /data-profile-reaction/);
  assert.match(index, /value="0">Not announced<\/option>/);
  assert.doesNotMatch(index, />0 stars<\/option>/);
  assert.equal((index.match(/class="operator-tile upcoming-tile"/g) || []).length, 10);
});

test('the atomic generator includes previews in search and sitemap while keeping real profiles intact', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'upcoming-operators-'));
  try {
    const real = { id: 1, slug: 'test-operator', name: 'Test Operator', star: 5, operator_class: 'Guard', element_type: 'physical' };
    const outputDir = path.join(temp, 'operators'), sitemapPath = path.join(temp, 'sitemap.xml');
    writeGeneratedOutput({ operators: [real], previewOperators: upcomingOperatorPreviews, skillsByOperator: new Map(), outputDir, sitemapPath });
    assert.equal(fs.readdirSync(outputDir).length, 12);
    const index = fs.readFileSync(path.join(outputDir, 'index.html'), 'utf8');
    assert.match(index, /11 Operators/);
    for (const row of upcomingOperatorPreviews) {
      assert.ok(fs.existsSync(path.join(outputDir, row.slug, 'index.html')));
      assert.ok(fs.readFileSync(sitemapPath, 'utf8').includes(`/operators/${row.slug}/`));
    }
    assert.match(fs.readFileSync(path.join(outputDir, real.slug, 'index.html'), 'utf8'), /leader=test-operator/);
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});

test('Namtch retains the card 2 URL and engagement identity', () => {
  const row = upcomingOperatorPreviews.find(row => row.slug === 'signal-prelink-02');
  assert.equal(row.name, 'Namtch');
  assert.equal(row.display_name, 'Namtch');
  assert.equal(row.id, 'preview:signal-prelink-02');
  assert.match(createIndexPage([row]), /data-name="namtch"/);
  assert.match(createUpcomingOperatorPage(row, { styles: baseStyles(), header: siteHeader() }), /<h1>Namtch<\/h1>/);
  assert.ok(!selectUpcomingPreviews([{ slug: 'namtch', name: 'Namtch' }]).some(row => row.slug === 'signal-prelink-02'));
});


test('early gameplay previews link the correct creator chapters without promoting reported skills to playable data', () => {
  const expected = { warfarin: [435, 'Striker', 'Heat', 'Sword'], 'signal-prelink-02': [373, 'Vanguard', 'Electric', 'Handcannon'] };
  for (const row of upcomingOperatorPreviews) {
    const html = createUpcomingOperatorPage(row, { styles: baseStyles(), header: siteHeader() });
    const data = expected[row.slug];
    if (!data) { assert.doesNotMatch(html, /9ljXw-42OzA|Community skill analysis/); continue; }
    assert.ok(html.includes('9ljXw-42OzA&amp;t=' + data[0] + 's'));
    for (const value of data.slice(1)) assert.ok(html.includes(value + ' (reported, unverified)'));
    assert.match(html, /Work in progress/);
    assert.match(html, /Community skill analysis/);
    assert.match(html, /no values are used in simulations/);
    assert.equal(row.star, null);
    assert.equal(row.operator_class, 'unannounced');
    assert.equal(row.element_type, 'unannounced');
    assert.equal(row.weapon_type, null);
    assert.doesNotMatch(html, /leader=/);
  }
  const index = createIndexPage(upcomingOperatorPreviews);
  for (const [slug, className, element] of [['warfarin', 'striker', 'heat'], ['signal-prelink-02', 'vanguard', 'electric']]) {
    const card = index.match(new RegExp('<a class="operator-tile upcoming-tile" href="/endfield/operators/' + slug + '/"[\\s\\S]*?</a>'))?.[0];
    assert.ok(card);
    assert.ok(card.includes('tile-class-chip"><img src="/endfield/assets/ui/classes/' + className + '.webp"'));
    assert.ok(card.includes('tile-element-chip element-' + element + '"><img src="/endfield/assets/ui/elements/' + element + '.webp"'));
    assert.ok(card.includes('Class/element unconfirmed · Release date TBA'));
    assert.ok(card.includes('data-class="unannounced" data-element="unannounced"'));
    assert.doesNotMatch(card, />Gameplay preview<\/span>/);
  }
  assert.match(index, /\.upcoming-tile \.tile-chips\{flex-wrap:wrap\}/);
});
