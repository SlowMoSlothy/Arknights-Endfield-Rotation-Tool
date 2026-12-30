import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createEnemyIndex, createEnemyPage, createEnemySitemap, fetchEnemies, writeEnemyOutput, enemyPath, portrait, fetchAvatarImages } from '../tools/build-enemy-pages.js';
import { baseStyles } from '../tools/build-operator-pages.js';

const enemy = { id: '10000000-0000-4000-8000-000000000001', name: 'Training Dummy', category: 'test', description: 'Synthetic target.', hp: null, defense: 0, location: '', resistances: { heat: 0.5 }, skills: [{ name: 'Hit', description: 'A test attack.' }], is_visible: true, updated_at: '2026-09-15T10:00:00Z' };

test('imported portraits use validated WebP copies and stable source routes; uploads take precedence', async () => {
    const source = 'https://endfield-assets.fffdan.com/vfs/Bundle/file/assets/beyond/dynamicassets/gameplay/ui/sprites/monstericonbig/eny_0021_agmelee.png';
    const imported = {...enemy, combat_details:{base_stats_level:90,catalog_import:{provider:'endfield-assets',source_id:'eny_0021_agmelee',slug:'ram-alpha',portrait_url:source}}};
    assert.equal(enemyPath(imported),'/endfield/enemies/ram-alpha/');
    assert.equal(portrait(imported),'/endfield/enemies/ram-alpha/avatar.webp');
    assert.match(createEnemyPage(imported,[imported]),/recorded at level 90/);
    assert.match(createEnemySitemap([imported]),/ram-alpha\/avatar.webp/);
    const bytes=Buffer.from('RIFF\x04\x00\x00\x00WEBP');
    const images=await fetchAvatarImages([imported],async url=>{assert.equal(url,source);return new Response(bytes);});
    assert.deepEqual(images.get(imported.id),bytes);
    await assert.rejects(fetchAvatarImages([imported],async()=>new Response('<html>not an image</html>')),/Invalid avatar/);
    const upload=`https://ftssllxdkqvmlxhfeqmy.supabase.co/storage/v1/object/public/enemy-avatars/${enemy.id}/${'a'.repeat(64)}.png`;
    assert.match(portrait({...imported,avatar_url:upload}),/avatar.png/);
    assert.equal(portrait({...imported,combat_details:{catalog_import:{portrait_url:'https://untrusted.example/asset.png'}}}),'/favicon-flat.png');
});

const importedEnemy = (sourceId, name = 'Bonekrusher Ballista', id = enemy.id) => ({
    ...enemy, name, id,
    combat_details: { catalog_import: {
        source_id: sourceId,
        portrait_url: `https://endfield-assets.fffdan.com/vfs/Bundle/file/assets/beyond/dynamicassets/gameplay/ui/sprites/monstericonbig/${sourceId}.png`
    } }
});

test('temporary imported-avatar outages use the matching verified image and keep later rows fresh', async () => {
    const ballista = importedEnemy('eny_0048_hvybow');
    const next = importedEnemy('eny_0021_agmelee', 'Next Enemy', '10000000-0000-4000-8000-000000000002');
    const snapshot = fs.readFileSync(new URL('../tools/data/enemy-source-images/eny_0048_hvybow.webp', import.meta.url));
    const fresh = Buffer.from('RIFF\x04\x00\x00\x00WEBP');
    for (const status of [502, 503, 504]) {
        const requested = [];
        const images = await fetchAvatarImages([ballista, next], async url => {
            requested.push(url);
            return requested.length === 1 ? new Response('unavailable', { status }) : new Response(fresh);
        });
        assert.deepEqual(requested, [ballista, next].map(row => row.combat_details.catalog_import.portrait_url));
        assert.deepEqual(images.get(ballista.id), snapshot);
        assert.deepEqual(images.get(next.id), fresh);
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'enemy-fallback-'));
        const options = {outputDir:path.join(root,'enemies'),sitemapPath:path.join(root,'sitemap.xml'),avatarImages:images};
        try {
            writeEnemyOutput([ballista,next],options);
            assert.deepEqual(fs.readFileSync(path.join(options.outputDir,'bonekrusher-ballista','avatar.webp')),snapshot);
            assert.deepEqual(fs.readFileSync(path.join(options.outputDir,'next-enemy','avatar.webp')),fresh);
            assert.match(fs.readFileSync(options.sitemapPath,'utf8'), /bonekrusher-ballista\/avatar.webp/);
        } finally { fs.rmSync(root,{recursive:true,force:true}); }
    }
});

test('temporary outage never accepts a missing or corrupted imported snapshot', async t => {
    const outage = async () => new Response('unavailable', {status:503});
    await assert.rejects(fetchAvatarImages([importedEnemy('eny_missing_regression_fixture')],outage), /ENOENT/);
    const originalRead = fs.readFileSync;
    t.mock.method(fs,'readFileSync',(file,...args) => {
        if (String(file).endsWith('/enemy-source-images/eny_0048_hvybow.webp')) return Buffer.from('corrupted');
        return originalRead(file,...args);
    });
    await assert.rejects(fetchAvatarImages([importedEnemy('eny_0048_hvybow')],outage), /Invalid fallback image checksum/);
});

test('permanent HTTP failures and custom uploads remain strict', async () => {
    const imported = importedEnemy('eny_0048_hvybow');
    const custom = {...imported, avatar_url:`https://ftssllxdkqvmlxhfeqmy.supabase.co/storage/v1/object/public/enemy-avatars/${enemy.id}/${'a'.repeat(64)}.png`};
    for (const status of [404, 500]) {
        await assert.rejects(fetchAvatarImages([imported],async () => new Response('error',{status})), /Avatar download failed/);
    }
    for (const status of [403, 502, 503, 504]) {
        await assert.rejects(fetchAvatarImages([custom],async () => new Response('error',{status})), /Avatar download failed/);
    }
});

test('existing runner-wide imported 403 fallback remains unchanged', async () => {
    const first = importedEnemy('eny_0048_hvybow');
    const next = importedEnemy('eny_0021_agmelee','Next Enemy','10000000-0000-4000-8000-000000000002');
    let calls = 0;
    const images = await fetchAvatarImages([first,next],async () => {calls++;return new Response('denied',{status:403});});
    assert.equal(calls,1);
    for (const row of [first,next]) {
        assert.deepEqual(images.get(row.id),fs.readFileSync(new URL(`../tools/data/enemy-source-images/${row.combat_details.catalog_import.source_id}.webp`,import.meta.url)));
    }
});

test('uploaded avatars appear on cards, profiles and share metadata with a safe fallback', () => {
    const url = `https://ftssllxdkqvmlxhfeqmy.supabase.co/storage/v1/object/public/enemy-avatars/${enemy.id}/${'a'.repeat(64)}.png`;
    const custom = { ...enemy, avatar_url: url };
    const local = `/endfield/enemies/training-dummy/avatar.png?v=${'a'.repeat(64)}`;
    assert.equal(portrait(custom), local);
    assert.ok(createEnemyIndex([custom]).includes(`src="${local}"`));
    assert.ok(createEnemyPage(custom, [custom]).includes(`property="og:image" content="https://rotationforge.gg${local}"`));
    assert.equal(portrait({...enemy, avatar_url:'javascript:alert(1)'}), portrait(enemy));
    assert.equal(portrait({...enemy, avatar_url:''}), portrait(enemy));
});

test('generated avatar copies survive removal of the old upload; missing copies fail safely', async () => {
    const custom = {...enemy, avatar_url:`https://ftssllxdkqvmlxhfeqmy.supabase.co/storage/v1/object/public/enemy-avatars/${enemy.id}/${'a'.repeat(64)}.png`};
    const bytes = Buffer.from([137,80,78,71,13,10,26,10,0]);
    const images = await fetchAvatarImages([custom], async () => new Response(bytes));
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'enemy-copy-'));
    const options = {outputDir:path.join(root,'enemies'),sitemapPath:path.join(root,'sitemap.xml'),avatarImages:images};
    try {
        writeEnemyOutput([custom], options);
        assert.deepEqual(fs.readFileSync(path.join(options.outputDir,'training-dummy','avatar.png')),bytes);
        assert.throws(() => writeEnemyOutput([custom], {...options,avatarImages:new Map()}), /Missing avatar copy/);
        assert.ok(fs.existsSync(path.join(options.outputDir,'training-dummy','avatar.png')));
        await assert.rejects(fetchAvatarImages([custom], async () => new Response('missing',{status:404})), /download failed/);
    } finally { fs.rmSync(root,{recursive:true,force:true}); }
});

test('enemy pages expose crawlable profiles and full content before engagement JavaScript loads', () => {
    const index = createEnemyIndex([enemy]);
    assert.match(index, /class="database-nav-link"[^>]*>Operator Database<\/a>/);
    assert.match(index, /Open Rotation Tool ↗/);
    assert.doesNotMatch(index, /href="https:\/\/rotationforge\.gg\/endfield\/enemies\/">Enemies<\/a>/);
    assert.ok(index.includes(`href="${enemyPath(enemy)}"`));
    assert.match(index, new RegExp(`data-engagement-mode="summary" data-content-type="enemy" data-content-id="${enemy.id}"`));
    assert.doesNotMatch(index.match(/<div class="tile-engagement[\s\S]*?<\/div>/)?.[0] || '', /<button|data-profile-reaction/);
    assert.match(index, /profileEngagement\.js\?v=2/);
    const html = createEnemyPage(enemy, [enemy]);
    assert.match(html, /class="database-nav-link"[^>]*>Operator Database<\/a>/);
    assert.doesNotMatch(html, /href="https:\/\/rotationforge\.gg\/endfield\/enemies\/">Enemies<\/a>/);
    assert.match(html, /<link rel="canonical"/);
    assert.match(html, /BreadcrumbList/);
    assert.match(html, /A test attack\./);
    assert.match(html, /<strong>Unknown<\/strong>/);
    assert.match(html, /<strong>0<\/strong>/);
    assert.match(html, new RegExp(`data-profile-engagement data-content-type="enemy" data-content-id="${enemy.id}"`));
    assert.match(html, /supabaseClient\.js\?v=14/);
    assert.match(html, /js\/ui\/profileEngagement\.js\?v=2/);
    assert.equal(enemyPath(enemy), '/endfield/enemies/training-dummy/');
    assert.equal(enemyPath({ ...enemy, name: 'Triaggelos' }), '/endfield/enemies/triaggelos/');
});

test('enemy metadata escapes stored text and rejects unsafe source URLs', () => {
    const input = { ...enemy, name: '</script><img src=x onerror=alert(1)>', source_url: 'javascript:alert(1)' };
    for (const html of [createEnemyPage(input, [input]), createEnemyIndex([input])]) {
        assert.doesNotMatch(html, /<img src=x/);
        assert.doesNotMatch(html, /href="javascript:/);
        const schemas = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)];
        for (const schema of schemas) assert.doesNotThrow(() => JSON.parse(schema[1]));
    }
});

test('enemy build removes unpublished pages and sitemap URLs on the next generation', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'enemy-build-'));
    const options = { outputDir: path.join(root, 'enemies'), sitemapPath: path.join(root, 'sitemap-enemies.xml') };
    try {
        writeEnemyOutput([enemy], options);
        assert.ok(fs.existsSync(path.join(options.outputDir, 'training-dummy', 'index.html')));
        assert.match(fs.readFileSync(options.sitemapPath, 'utf8'), /<lastmod>2026-09-15T10:00:00.000Z<\/lastmod>/);
        writeEnemyOutput([{ ...enemy, is_visible: false }], options);
        assert.equal(fs.existsSync(path.join(options.outputDir, 'training-dummy')), false);
        assert.doesNotMatch(fs.readFileSync(options.sitemapPath, 'utf8'), new RegExp(enemy.id));
        assert.match(fs.readFileSync(path.join(options.outputDir, 'index.html'), 'utf8'), /No enemies have been published yet/);
        assert.throws(() => writeEnemyOutput([{ ...enemy, id: '../outside' }], options));
        assert.ok(fs.existsSync(path.join(options.outputDir, 'index.html')));
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('enemy reads paginate and do not treat a database error as an empty catalog', async () => {
    const rangeCalls = [];
    const client = { from: () => ({ select: () => ({ eq: () => ({ order: () => ({ range: async (start, end) => {
        rangeCalls.push([start, end]);
        return { data: start === 0 ? Array.from({length:1000}, (_,i) => ({...enemy, id:`10000000-0000-4000-8000-${String(i).padStart(12,'0')}`, name:`Training Dummy ${i}`})) : [] };
    } }) }) }) }) };
    assert.equal((await fetchEnemies(client)).length, 1000);
    assert.deepEqual(rangeCalls, [[0,999],[1000,1999]]);
    const failing = { from: () => ({ select: () => ({ eq: () => ({ order: () => ({ range: async () => ({error:{message:'offline'}}) }) }) }) }) };
    await assert.rejects(fetchEnemies(failing), /offline/);
});

test('database theme uses anvil orange and enemy sitemap remains independent', () => {
    assert.match(baseStyles(), /--accent:#fc6f02/);
    assert.doesNotMatch(baseStyles(), /248,245,70|#F8F546/);
    assert.match(createEnemySitemap([enemy]), /https:\/\/rotationforge.gg\/endfield\/enemies\//);
    const avatarUrl = `https://ftssllxdkqvmlxhfeqmy.supabase.co/storage/v1/object/public/enemy-avatars/${enemy.id}/${'a'.repeat(64)}.png`;
    const sitemap = createEnemySitemap([{ ...enemy, name: 'Triaggelos', avatar_url: avatarUrl }]);
    assert.match(sitemap, /xmlns:image="http:\/\/www\.google\.com\/schemas\/sitemap-image\/1\.1"/);
    assert.match(sitemap, /<image:loc>https:\/\/rotationforge\.gg\/endfield\/enemies\/triaggelos\/avatar\.png<\/image:loc>/);
    assert.match(fs.readFileSync('robots.txt','utf8'), /sitemap-enemies\.xml/);
});
