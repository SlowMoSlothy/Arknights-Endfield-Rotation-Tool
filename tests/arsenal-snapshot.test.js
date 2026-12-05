import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, stat, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const generator = fileURLToPath(new URL('../scripts/build-arsenal-snapshot.mjs', import.meta.url));
const config = '<script id="arsenal-config" type="application/json">{"url":"https://example.invalid","key":"test"}</script>';
const live = '<div id="arsenal-content" class="arsenal-sections">Live content</div><script>/* live client */</script>';

async function fixture(t, body) {
  const cwd = await mkdtemp(join(tmpdir(), 'arsenal-snapshot-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const file = join(cwd, 'endfield/arsenal/index.html');
  await mkdir(join(cwd, 'endfield/arsenal'), { recursive: true });
  await writeFile(file, config + body);
  const mock = join(cwd, 'mock.mjs');
  await writeFile(mock, 'globalThis.fetch = async () => ({ok:true,json:async()=>[]});');
  const run = () => spawnSync(process.execPath, ['--import', mock, generator], { cwd, encoding: 'utf8' });
  return { file, run };
}

test('inserts snapshot and preserves live markup; identical refresh does not write', async t => {
  const { file, run } = await fixture(t, live);
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  const html = await readFile(file, 'utf8');
  assert.match(html, /<!-- arsenal-static:start -->/);
  assert.ok(html.endsWith(live));
  await utimes(file, 1000000000, 1000000000);
  const before = (await stat(file)).mtimeMs;
  const second = run();
  assert.equal(second.status, 0, second.stderr);
  assert.equal(await readFile(file, 'utf8'), html);
  assert.equal((await stat(file)).mtimeMs, before);
});

test('replaces an outdated snapshot without changing live markup', async t => {
  const { file, run } = await fixture(t, '<!-- arsenal-static:start -->old<!-- arsenal-static:end -->' + live);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const html = await readFile(file, 'utf8');
  assert.ok(!html.includes('-->old<!--'));
  assert.match(html, /Recorded Arsenal Exchange weapon offers/);
  assert.ok(html.endsWith(live));
});

test('missing snapshot and insertion point remain a hard failure', async t => {
  const { file, run } = await fixture(t, '<main>Missing anchor</main>');
  const before = await readFile(file, 'utf8');
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Could not insert snapshot/);
  assert.equal(await readFile(file, 'utf8'), before);
});
