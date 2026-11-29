import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source = fs.readFileSync('endfield/community/share-moderation.js', 'utf8');
const sql = fs.readFileSync('supabase/rotation_share_admin.sql', 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const share = { short_code: 'ABC123', title: 'Test rotation', can_edit: true };

function mount({ user = { id: 'admin' }, role = true, confirmed = true, remove } = {}) {
  let authChanged;
  let currentUser = user;
  const calls = [];
  const messages = [];
  const confirmations = [];
  const client = {
    auth: {
      getUser: async () => ({ data: { user: currentUser } }),
      onAuthStateChange: callback => { authChanged = callback; }
    },
    rpc: async (name, args) => {
      calls.push({ name, args });
      return name === 'is_app_admin'
        ? (typeof role === 'function' ? role() : { data: role })
        : (remove ? remove(args) : { data: { deleted: true, short_code: args.p_short_code } });
    }
  };
  const window = {
    addEventListener() {},
    setTimeout: callback => setImmediate(callback),
    confirm: message => { confirmations.push(message); return confirmed; }
  };
  vm.runInNewContext(source, {
    supabaseClient: client, window,
    showToast: (...args) => messages.push(args),
    console: { warn() {} },
    document: {
      createElement() {
        return { attrs: {}, events: {}, setAttribute(k, v) { this.attrs[k] = v; },
          addEventListener(k, v) { this.events[k] = v; } };
      }
    }
  });
  return { api: window.RotationShareModeration, calls, messages, confirmations,
    changed(nextUser) { currentUser = nextUser; authChanged(); } };
}

const click = button => button.events.click({ preventDefault() {}, stopPropagation() {} });
const deletes = app => app.calls.filter(call => call.name === 'delete_rotation_share');

test('anonymous, ordinary users, and failed admin checks get no delete control, even for their own share', async () => {
  for (const options of [{ user: null }, { role: false }, { role: { admin: true } },
    { role: () => ({ data: true, error: { message: 'offline' } }) }]) {
    const app = mount(options);
    await tick();
    assert.equal(app.api.createDeleteButton(share, () => {}), null);
    assert.equal(deletes(app).length, 0);
  }
});

test('an admin can delete someone else\'s anonymous share only after confirming its identity', async () => {
  const app = mount();
  await tick();
  let reloads = 0;
  const button = app.api.createDeleteButton({ ...share, can_edit: false, author_name: 'Anonymous' }, async () => { reloads++; });
  assert.equal(button.textContent, 'Delete');
  await click(button);
  assert.match(app.confirmations[0], /Test rotation.*ABC123/s);
  assert.match(app.confirmations[0], /permanently.*cannot be undone/s);
  assert.equal(deletes(app).length, 1);
  assert.equal(deletes(app)[0].args.p_short_code, 'ABC123');
  assert.equal(reloads, 1);
  assert.match(app.messages[0][0], /ABC123 deleted/);
});

test('cancelling confirmation sends no delete request', async () => {
  const app = mount({ confirmed: false });
  await tick();
  await click(app.api.createDeleteButton(share, () => assert.fail('cancelled delete reloaded')));
  assert.equal(deletes(app).length, 0);
});

test('pending deletes stay disabled and deduplicated across card re-renders', async () => {
  let finish;
  const app = mount({ remove: () => new Promise(resolve => { finish = resolve; }) });
  await tick();
  const action = click(app.api.createDeleteButton(share, async () => {}));
  const replacement = app.api.createDeleteButton(share, async () => {});
  assert.equal(replacement.disabled, true);
  await click(replacement);
  assert.equal(deletes(app).length, 1);
  finish({ data: { deleted: true, short_code: 'ABC123' } });
  await action;
  assert.equal(app.api.createDeleteButton(share, async () => {}).disabled, false);
});

test('a server failure keeps the card and enables retry; a missing share is removed locally', async () => {
  for (const code of ['42501', 'PGRST202', 'P0002', 'XX000']) {
    const app = mount({ remove: () => ({ error: { code } }) });
    await tick();
    let reloads = 0;
    await click(app.api.createDeleteButton(share, async () => { reloads++; }));
    assert.equal(reloads, code === 'P0002' ? 1 : 0);
    assert.equal(app.messages.at(-1)[1], code === 'P0002' ? undefined : 'error');
  }
});

test('an unconfirmed or mismatched server response never reports successful deletion', async () => {
  for (const data of [null, { deleted: false }, { deleted: true, short_code: 'OTHER1' }]) {
    const app = mount({ remove: () => ({ data }) });
    await tick();
    await click(app.api.createDeleteButton(share, () => assert.fail('unconfirmed delete reloaded')));
    assert.equal(app.messages.at(-1)[1], 'error');
  }
});

test('sign-out immediately removes permission, including on an already-created button', async () => {
  const app = mount();
  await tick();
  const staleButton = app.api.createDeleteButton(share, () => {});
  app.changed(null);
  assert.equal(app.api.createDeleteButton(share, () => {}), null);
  await click(staleButton);
  assert.equal(deletes(app).length, 0);
});

test('an admin response from before sign-out cannot restore the permission', async () => {
  let finishRole;
  const app = mount({ role: () => new Promise(resolve => { finishRole = resolve; }) });
  await tick();
  app.changed(null);
  finishRole({ data: true });
  await tick();
  assert.equal(app.api.createDeleteButton(share, () => {}), null);
});

test('database mutation checks the authenticated admin and revokes public execution', () => {
  assert.match(sql, /security definer[\s\S]*set search_path = public, pg_temp/i);
  assert.match(sql, /auth\.uid\(\) is null or public\.is_app_admin\(\) is not true/);
  assert.match(sql, /errcode = '42501'/);
  assert.match(sql, /where share\.short_code = normalized_code\s+and share\.share_type in \('rotation', 'simulation'\)/);
  assert.match(sql, /revoke all on function public\.delete_rotation_share\(text\) from public, anon, authenticated/);
  assert.match(sql, /grant execute on function public\.delete_rotation_share\(text\) to authenticated/);
  assert.match(sql, /set is_hidden = true, is_public = false/);
});

test('Discover loads moderation before rendering cards and refreshes its directory after deletion', () => {
  const html = fs.readFileSync('endfield/community/index.html', 'utf8');
  const page = fs.readFileSync('endfield/community/community-page.js', 'utf8');
  assert.ok(html.indexOf('share-moderation.js') < html.indexOf('community-page.js'));
  assert.match(page, /RotationShareModeration\?\.createDeleteButton\(share, async \(\) => \{[\s\S]*previewCache\.delete[\s\S]*await loadData\(\)/);
  assert.match(page, /RotationShareModeration\?\.onChange\(render\)/);
});

test('legacy provenance survives owner edits and prevents deleted imports being recreated', () => {
  assert.match(sql, /add column if not exists legacy_rotation_id uuid/);
  assert.match(sql, /before insert or update on public\.rotation_share_codes/);
  assert.match(sql, /new\.legacy_rotation_id := old\.legacy_rotation_id/);
  assert.match(sql, /legacy_marker := old\.payload_hash/);
  assert.match(sql, /new\.payload_hash := 'legacy-community:' \|\| new\.legacy_rotation_id::text/);
  assert.match(sql, /imported\.created_by is not distinct from legacy\.submitted_by/);
  assert.match(sql, /imported\.created_at = legacy\.created_at/);
  assert.match(sql, /generate_series\(0, 99\)/);
  assert.match(sql, /having count\(\*\) = 1/);
  assert.match(sql, /where id = deleted_share\.legacy_rotation_id/);
  assert.doesNotMatch(sql, /where 'legacy-community:' \|\| id::text = deleted_share\.payload_hash/);
});
