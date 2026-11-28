import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

const browser = [process.env.ROTATIONFORGE_CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
].filter(Boolean).find(file => fs.existsSync(file));

function stylesheet(file, ancestry = []) {
  assert.ok(!ancestry.includes(file), 'Circular stylesheet import');
  return fs.readFileSync(file, 'utf8').replace(/@import\s+url\(['"]?([^'"\)]+)['"]?\);?/g, (_, value) => {
    if (/^https?:/.test(value)) return ''; // Keep the layout check offline.
    return stylesheet(path.resolve(path.dirname(file), value.split('?')[0]), [...ancestry, file]);
  });
}

test('boss controls remain visible in Slot without enabling experimental Simulation', {
  skip: !browser && 'A Chromium browser is required for computed-style verification', timeout: 60000
}, () => {
  const html = fs.readFileSync('endfield/index.html', 'utf8');
  const start = html.indexOf('<div class="rotation-actions"');
  const end = html.indexOf('<div class="rotation-skills-dock"', start);
  assert.ok(start > 0 && end > start);
  const css = stylesheet(path.resolve('endfield/css/style.css'))
    + stylesheet(path.resolve('endfield/css/settings.css'))
    + stylesheet(path.resolve('endfield/css/stageMechanic.css'));
  const script = `function snapshot(simulation) {
    document.documentElement.classList.toggle('rotation-mode-simulation', simulation);
    document.querySelector('.rotation-mode-switch').hidden = !simulation;
    document.getElementById('simulationDataStatus').hidden = true;
    const visible = selector => document.querySelector(selector).checkVisibility({checkVisibilityCSS:true});
    return {simulation, toolbar:visible('.rotation-actions'), enemy:visible('#selectEnemyBtn'),
      mechanic:visible('#stageMechanicPanel'), mode:visible('.rotation-mode-switch'),
      damage:visible('.damage-mode-switch')};
  }
  document.getElementById('visibility-results').textContent=JSON.stringify([snapshot(false),snapshot(true)]);`;
  const temporaryRoot = path.resolve(os.tmpdir());
  const directory = fs.mkdtempSync(path.join(temporaryRoot, 'rotationforge-boss-controls-'));
  const fixture = path.join(directory, 'layout.html');
  fs.writeFileSync(fixture, '<!doctype html><html><head><meta charset="utf-8"><style>' + css
    + '</style></head><body class="rotation-builder"><section id="rotationBuilderPanel" class="builder-panel">'
    + html.slice(start, end) + '</section><pre id="visibility-results"></pre><script>' + script + '</script></body></html>');
  try {
    for (const viewport of ['1440,900', '390,844']) {
      const output = spawnSync(browser, ['--headless', '--disable-gpu', '--no-sandbox', '--disable-background-networking',
        '--no-first-run', '--no-default-browser-check', '--user-data-dir=' + path.join(directory, 'profile-' + viewport.replace(',', '-')),
        '--window-size=' + viewport, '--dump-dom', pathToFileURL(fixture).href],
      {encoding:'utf8', windowsHide:true, timeout:25000, maxBuffer:8*1024*1024});
      if (output.error) throw output.error;
      const match = output.stdout.match(/<pre id="visibility-results">([^<]+)<\/pre>/);
      assert.ok(match, 'Browser did not return computed layout results: ' + output.stderr.slice(0,1500));
      for (const state of JSON.parse(match[1])) {
        const context = JSON.stringify({viewport,state});
        assert.equal(state.toolbar, true, context);
        assert.equal(state.enemy, true, context);
        assert.equal(state.mechanic, true, context);
        assert.equal(state.mode, state.simulation, context);
        assert.equal(state.damage, state.simulation, context);
      }
    }
  } finally {
    if (path.dirname(path.resolve(directory)) !== temporaryRoot
      || !path.basename(directory).startsWith('rotationforge-boss-controls-')) throw new Error('Unexpected temporary test path');
    try { fs.rmSync(directory, {recursive:true, force:true, maxRetries:3, retryDelay:100}); }
    catch { /* Windows can briefly retain a closed browser profile; OS temporary cleanup can remove it. */ }
  }
});
