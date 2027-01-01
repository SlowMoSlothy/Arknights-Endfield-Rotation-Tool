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
    if (!row.raw_data.announced) {
      assert.equal(row.star, null);
      assert.equal(row.weapon_type, null);
      assert.equal(row.operator_class, 'unannounced');
      assert.equal(row.element_type, 'unannounced');
    }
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
    if (!row.raw_data.announced) assert.match(html, /<dd>Not announced<\/dd>/);
    else assert.match(html, /<div class="stars" aria-label="6 star operator">★★★★★★<\/div>/);
    assert.match(html, /5-m2XEedNlU/);
    assert.ok(html.includes(`data-content-id="${row.id}"`));
    assert.match(html, /data-profile-reaction="like"/);
    assert.match(html, /data-profile-reaction="dislike"/);
    assert.match(html, /supabaseClient\.js\?v=14/);
    assert.match(html, /profileEngagement\.js\?v=2/);
    assert.ok(html.includes(`/endfield/${row.icon_path}`));
    assert.ok(html.includes(`<img src="/endfield/${row.raw_data.teaserPath}" alt="Official SIGNAL PRELINK`));
    assert.doesNotMatch(html, /leader=|0-star|null-star/);
    if (!row.raw_data.announced) assert.doesNotMatch(html, /[★☆]/);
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
      const profile = fs.readFileSync(path.join(outputDir, row.slug, 'index.html'), 'utf8');
      assert.equal((profile.match(/<link[^>]+href="\/endfield\/css\/mobileLandingNav\.css\?v=4"/g) || []).length, 1);
      assert.equal((profile.match(/<script[^>]+src="\/endfield\/js\/ui\/mobileLandingNav\.js\?v=4"[^>]* defer/g) || []).length, 1);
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



test('official 2.0 skill previews retain upcoming identities and match classification filters', () => {
  const expected = {
    warfarin: ['Striker', 'Heat', 'Sword', 'January 7, 2027', 'Blood of Rhodes Island', ['Fluid Vivisection', 'Targeted Dissociation', 'Pursuit of Passion', 'Spontaneous Origo-Manifest', 'Crimson Rupture', 'Trauma Denial']],
    'signal-prelink-02': ['Vanguard', 'Electric', 'Handcannon', 'January 28, 2027', 'Sing the Goldtassels', ['Linked Starband', 'Gold Sparkleflint', 'Burst of Sand', 'Light of Goldtassel', 'Richly Crowned Goldtassel']]
  };
  const index = createIndexPage(upcomingOperatorPreviews);
  for (const row of upcomingOperatorPreviews) {
    const html = createUpcomingOperatorPage(row, { styles: baseStyles(), header: siteHeader() });
    const data = expected[row.slug];
    if (!data) {
      assert.doesNotMatch(html, /Official Version 2.0 skill preview|class="ef-skill-glyph preview-skill-icon"/);
      assert.match(html, /No individual release date or banner has been announced/);
      continue;
    }
    const [klass, element, weapon, date, banner, skills] = data;
    assert.equal(row.star, 6);
    assert.equal(row.operator_class, klass);
    assert.equal(row.element_type, element);
    assert.equal(row.weapon_type, weapon);
    assert.equal(row.raw_data.dataStatus, 'teaser_preview');
    assert.ok(html.includes('src="/endfield/assets/ui/classes/' + klass.toLowerCase() + '.webp"'));
    assert.ok(html.includes('src="/endfield/assets/ui/elements/' + element.toLowerCase() + '.webp"'));
    assert.match(html, /<span class="info-icon text-icon">⚔<\/span>/);
    assert.match(html, /<span class="info-icon text-icon">✣<\/span>/);
    assert.match(html, /<span class="info-icon text-icon">✦<\/span>/);
    assert.match(html, /class="info-label">Main Attribute<\/span><strong>Not announced<\/strong>/);
    assert.match(html, /class="info-label">Secondary Attribute<\/span><strong>Not announced<\/strong>/);
    assert.match(html, /Official Version 2.0 skill preview/);
    assert.match(html, /no values are used in simulations/);
    for (const value of [date, banner, ...skills]) assert.ok(html.includes(value), value);
    assert.ok(html.includes('youtube.com/watch?v=-VuvS4nX5qs'));
    assert.doesNotMatch(html, /leader=|reported, unverified|No individual release date/);
    const images = [...html.matchAll(/class="ef-skill-glyph preview-skill-icon" src="([^"]+)"/g)];
    assert.equal(images.length, 3);
    const fills = [...html.matchAll(/class="ef-skill-icon ef-element-([a-z]+) ef-fill-(half|full)"/g)].map(match => [match[1], match[2]]);
    assert.deepEqual(fills, [[element.toLowerCase(), 'half'], [element.toLowerCase(), 'half'], [element.toLowerCase(), 'full']]);
    for (const [, url] of images) {
      assert.match(url, /\.svg$/);
      const file = fs.readFileSync(url.replace(/^\//, ''), 'utf8');
      assert.match(file, /^<svg[^>]*viewBox=/);
      assert.match(file, /<path fill="#fff" fill-rule="evenodd" d="/);
      assert.doesNotMatch(file, /<image|<rect|base64|<script/);
      assert.ok(file.length > 1000 && file.length < 10000);
    }
    const card = index.match(new RegExp('<a class="operator-tile upcoming-tile" href="/endfield/operators/' + row.slug + '/"[\\s\\S]*?</a>'))?.[0];
    assert.ok(card);
    assert.ok(card.includes('tile-class-chip"><img src="/endfield/assets/ui/classes/' + klass.toLowerCase() + '.webp"'));
    assert.ok(card.includes('tile-element-chip element-' + element.toLowerCase() + '"><img src="/endfield/assets/ui/elements/' + element.toLowerCase() + '.webp"'));
    assert.ok(card.includes('data-class="' + klass.toLowerCase() + '" data-element="' + element.toLowerCase() + '" data-rarity="6"'));
    assert.ok(card.includes(row.id));
    assert.match(card, /Upcoming · Preview/);
  }
  assert.match(index, /value="6">6 stars<\/option>/);
  assert.match(index, /\.upcoming-tile \.tile-chips\{flex-wrap:wrap\}/);
});
