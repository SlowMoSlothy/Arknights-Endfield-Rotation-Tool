# Arknights Endfield Rotation Tool

Interactive web tool for building, visualizing, exporting, and sharing Arknights: Endfield team rotations.

![Endfield Rotation Tool Banner](assets/banner.png)

## Live Demo

[Open the builder](https://slowmoslothy.github.io/Arknights-Endfield-Rotation-Tool/)

## Features

- Build a team with up to 4 operators.
- Empty team slots show a `+` button so new users can start immediately.
- Drag and drop skills into a snake-style rotation layout.
- Add operator basic attacks (`BATK`) to rotations with visible hit-chain indicators.
- Tap-friendly mobile controls for adding, moving, and removing skills.
- Skill tooltips with cooldown, energy, type, effects, buffs, and debuffs.
- Operator buff and enemy debuff indicators on the rotation.
- Compact share codes for team + rotation setups.
- Share links with the setup embedded in the URL hash.
- Export rotation images with a builder-address watermark.
- Account-based private saves, password reset, usernames, and avatar profiles through `My Rotations`.
- Browse, filter, sort, inspect, preview, link, and like approved Community rotations with visible author usernames and avatars, then submit your current setup for review as an account or as Anonymous.
- LocalStorage auto-save for team, rotation, UI settings, and operator states.
- Optional Enemy panel controlled from `js/state/appState.js`.

## Sharing Builds

Use the sidebar buttons:

- Top-right `Sign In` and `Create Account` buttons open the account flow.
- `Profile` lets signed-in users edit their username, update or remove their avatar, and keep their public Community identity current.
- `My Rotations` lets signed-in users inspect saved rotations, edit title/description, overwrite a save with the current rotation, delete it, or submit it for Community review.
- `Copy Setup` copies a short setup code.
- `Copy Link` copies a URL that loads the team and rotation automatically.
- `Load Setup` accepts either a setup code or a full share link.
- The diskette button in the Rotation toolbar opens a quick save form for `My rotations` or a Community review submission.
- Community rotation cards and detail views can copy a direct link to an approved rotation.

Share links use this format:

```text
https://slowmoslothy.github.io/Arknights-Endfield-Rotation-Tool/#setup=AERT5:...
```

Approved Community rotations can also be opened directly:

```text
https://slowmoslothy.github.io/Arknights-Endfield-Rotation-Tool/#community=ROTATION_ID
```

Current share codes use the compact `AERT5:` format, including simulation mode, free skill timings, SP settings, and `BATK` rotation entries. Older `AERT4:`, `AERT3:`, `AERT2:`, and `AERT1:` codes can still be imported.

## Exporting Images

Use `Export Rotation` to download the current rotation as a PNG.

Important: browsers block image export from direct `file://` pages when local images are drawn into a canvas. For local testing, start a small web server instead:

```bash
python -m http.server 4173
```

Then open:

```text
http://localhost:4173/index.html
```

## Configuration

Feature flags and app-level values live in:

```text
js/state/appState.js
```

Useful options:

```js
let showEnemyPanel = false;
let useSupabaseOperators = true;
let builderWatermarkUrl = "https://rotationforge.gg/endfield";
```

Set `showEnemyPanel` to `true` to show the Enemy section again.
Set `useSupabaseOperators` to `false` to force the local operator files instead of Supabase.
Operators can override the default `BATK` chain in their operator data:

```js
basicAttack: {
  hitCount: 5,
  finalHitCount: 2,
  secondsPerSlot: 1,
  hitTimings: [0.16, 0.34, 0.55, 0.76, 1.0],
  animations: [
    { label: "A1", hits: 2, duration: 0.34 },
    { label: "A2", hits: 1, duration: 0.21 },
    { label: "A3", hits: 2, duration: 0.45 }
  ]
}
```

`secondsPerSlot` defaults to `1`, so each rotation slot represents one second. `hitTimings` controls where the numbered red timeline markers appear under the slot. `animations` documents how many hits belong to each attack animation and how long that animation lasts.

## Supabase Database

Weapon and Armor catalogs can be imported together with
`node tools/sync-endfield-equipment.js` (or `npm run sync:equipment`). This prepares
validated SQL and a change report; `--apply` also writes to Supabase when a
Management API token is configured. See [equipment import](docs/equipment-import.md)
for setup, the GitHub Actions workflow and data-source limits.

Supabase setup files live in:

```text
supabase/
  schema.sql
  community_rotations.sql
  community_rotations_review.sql
  user_rotations.sql
  admin_panel.sql
  operator_visibility_admin.sql
  operator_admin_editor.sql
  basic_attack_admin_editor.sql
  seed_operators_basic.sql
```

Run `supabase/schema.sql` first in the Supabase SQL Editor. It creates:

- `operators` for the operator base data, including `star` and `operator_class`.
- `operator_skills` for all skills linked to their operator.
- public read policies for both tables.

For a quick bootstrap of only the operator rows, run `supabase/seed_operators_basic.sql`.
Full operator and skill data is maintained in Supabase.

The frontend must only use the Supabase publishable/anon key. Never put a Supabase `service_role` key into browser code.
The app loads `operators` and `operator_skills` from Supabase on startup; local operator JS data is no longer bundled as a fallback.

### Community Rotations

To enable the Community modal, run this file in the Supabase SQL Editor:

```text
supabase/community_rotations.sql
```

It creates `community_rotations` and the access rules:

- signed-in users can submit rotations for review with their profile.
- visitors can submit rotations for review as Anonymous without choosing a user.
- visitors can only read rotations that are public, approved, and not hidden.
- visitors can increment view and like counters through restricted database functions.
- pending submissions stay hidden until you approve them in Supabase.

### User Accounts And Private Rotations

To enable account-based saves, run this file in the Supabase SQL Editor after the Community setup:

```text
supabase/user_rotations.sql
```

It creates `user_profiles`, the public `avatars` storage bucket, and `user_rotations` with row-level security:

- new accounts store a public username during registration.
- public usernames and avatars can be shown on approved Community rotations.
- signed-in users can update their own username and avatar, or remove the avatar again.
- password reset runs through Supabase Auth email recovery.
- signed-in users can save private rotations.
- users can only read, update, and delete their own saved rotations.
- saved rotations can be submitted to Community review later.
- Community submissions still require Admin approval before becoming public.

For production account emails, configure Supabase Auth with a custom SMTP sender, verified DNS records, and custom email templates:

```text
supabase/auth_email_setup.md
```

To review submissions, open:

```text
supabase/community_rotations_review.sql
```

Run the first query to list pending rotations. Then copy one of the commented blocks, replace the example UUID with the real `id`, and run it to approve, hide, or edit the submission.

### Builder startup

Independent core catalogs load concurrently. Operator skills still wait for visible operator IDs; duration overrides load alongside skills and basic attacks. Weapons, Essence profiles and gear are ready before saved loadouts are normalized, so restoration retains their existing validation behavior.

Infliction mechanics, simulation events, action rules and operator passive rules load on demand before entering Simulation, restoring a saved Simulation, or applying a Simulation share. Concurrent requests share one loading operation. Unexpected loading failures allow a retry; existing individual catalog fallbacks still apply.

Startup diagnostics stay in the browser: `window.rotationForgeStartupMetrics` and the `RF_STARTUP` console entry report initialization, core-data and navigation-to-ready times in milliseconds. The Performance panel includes `rotationforge.builder.initialization`. `RF_SIMULATION_DATA` reports the first on-demand load. These timings are not sent to analytics and require no SQL migration. Compare repeated runs with the same saved setup; network and cache conditions affect results.

### Publishing rotations

After placing an action, use **Publish rotation** beside the timeline. Publishing is public in Discover and works without an account. The form suggests an editable title from the selected operators; the description is optional. A failed publication keeps the submitted title and description for retry.

The result card shows the published title, author, share code and full selectable link, with **Copy link**, **Open rotation** and **View in Discover** actions. Clipboard denial does not turn a successful publication into an error; the link remains available to copy manually. Copying the published link again does not create another share, and repeated clicks during publication are ignored.

Both Slot and Simulation saves and publications retain the selected team's weapons, weapon Potential, Essence allocations, armor, gloves and both kits. Gear can be saved without a weapon selected. Opening the saved build restores that equipment; equipment bonuses are still calculated only in Simulation mode. Older builds that were saved without equipment remain valid but cannot recover previously omitted gear.

To enable editing and engagement, run **`supabase/rotation_share_editing_engagement.sql` after `supabase/rotation_share_codes.sql`**, before deploying the updated frontend. The additive migration is safe to rerun and preserves existing publications. Do not rerun the older setup migration after this update: the new migration also extends its publishing, resolving and listing functions.

Sign in **before publishing** to associate a build with your account. In **Discover → My publications**, open your build, change its team or timeline and choose **Save changes to publication** in the share details below the timeline. The form also edits its title and description. Saving keeps the short code, original creation date, views and reactions. A revision check rejects overwriting changes saved from another tab; reopen the published link to load its latest version. **Publish rotation** continues to create a separate publication. Private **My Rotations** saves remain independent. Earlier anonymous publications cannot be claimed retroactively.

Discover cards show views, likes and dislikes. Opening a successfully loaded public build records a view; browsing cards and hovering previews do not. As in the Operator Database, views count once per browser identifier, and each browser can like, dislike, switch its reaction or remove it by clicking again. This uses the same local visitor identifier (`rotationforge.profileVisitorId.v1`); it is not a unique-person count or an account-based voting system. Clearing browser storage or using a different browser creates a new visitor. Raw visitor rows are not publicly readable. Stats load in a single batch for the displayed directory; a stats-service failure leaves Discover usable.

### Experimental Simulation Mode

New planners start in Slot mode. To reveal the mode switch, open **Settings → Experimental → Show experimental Simulation Mode**. Simulation-specific settings appear only while Simulation is active. Switch back to Slot before hiding the experimental controls. Existing local simulations and imported simulation links keep their mode and timing data.

The getting-started guide starts collapsed and opens through **Getting started**. It uses a Slot example and requires no weapon or gear setup. Its three steps are choosing operators, placing a first skill, and publishing a share. Existing drafts, including equipment and simulation settings, can be restored from the example backup.

An empty timeline also shows its next step when the guide is collapsed: choose an operator, then select a Battle Skill and use **Add first skill**. The shortcut uses the normal placement and measurement flow, hides once the rotation contains an action, and preserves existing drafts.

### Builder usage measurement

Run `supabase/planner_analytics.sql` after `supabase/admin_panel.sql`, then deploy the updated website. Open **Admin → Builder usage** for counts over 7 or 30 days, filtered by an empty builder, a restored local setup, or a shared setup. Collection begins only after both updates are live; historical usage cannot be recovered.

For an existing installation, run **`supabase/planner_analytics_devices.sql` before deploying this frontend update**. Its first execution starts the usage statistics at zero by storing a new reporting start date. Earlier events and admin exclusions are retained, while rotations, teams, views and reactions are untouched. Re-running either analytics SQL file preserves the start date and newly collected visits. The report displays its restart date, and the 7/30-day period never includes visits before that date. Steps arriving later from a visit opened before the reset cannot reintroduce that visit into the report.

The report has **All devices**, **Phone**, **Tablet**, **PC** and **Unknown** tabs. Device totals respect the selected period and starting-setup filter; selecting a tab filters all milestones together. The device is determined once per page load from coarse browser hints, with fallbacks for Android tablets, iPhones and iPads using a desktop browser identifier. Touch-enabled Windows PCs remain PCs. Changing the window size or rotating a device never moves its visit between groups. This is an estimate, not verified hardware identification. Missing hints and older cached clients are grouped under **Unknown**, rather than counted as PCs. Raw browser strings, device models, screen dimensions and touch-point counts are not included in event payloads or stored in the analytics tables.

To restart usage statistics again later, run this in the Supabase SQL Editor (it affects every device tab):

```sql
update public.planner_analytics_state set reset_at = clock_timestamp() where singleton;
```

Re-run `supabase/planner_analytics.sql` for admin exclusion; it preserves existing events. The collector waits for the current session and, when signed in, the admin role before sending events. A failed role check skips collection for that page. Signed-in admins are not counted. Signing in as an admin later excludes the entire current visit, including events already sent or still in flight. Only that page's random visit ID is marked as excluded; no account ID is stored. Event batches still use the public key without an account token. Older anonymous visits cannot be attributed to admins retroactively, and signed-out admins are indistinguishable from other anonymous visitors.

Each page load gets a random ID held only in memory. Each milestone counts once per page load, so these are visits, not unique people or a strictly sequential funnel. Team selection and first action placement require a manual action; loading an example or restoring a rotation does not fabricate those milestones. Publication is counted after database success, before copying to the clipboard. Error counts cover initialization and publication failures.

For the publication-flow details, run **`supabase/planner_analytics_publishing.sql` after the device upgrade, before deploying the updated frontend**. This additive migration preserves the current reset date and all existing visits. The report shows when these additional fields became available; earlier visits cannot be reconstructed. The full setup and device-upgrade SQL files also include the publication-flow functions, so rerunning them preserves the new tracking.

The report distinguishes **Share form opened**, **Share form input invalid**, **Share form closed without sending**, **Publication send attempted**, **Published successfully** and **Publication failed**. Native HTML validation and trimmed-title validation count as invalid input without sending a request. A send attempt starts only after metadata passes validation; a missing service or failed payload preparation then counts as a failure. Cancel, close, backdrop and Escape count as explicit form cancellations. Leaving the page is not inferred to be a cancellation. Editing an existing publication is excluded from these publication milestones.

These milestones can overlap within a visit: someone may correct a title, reopen the dialog or retry a failure and eventually publish. Each milestone still counts at most once per visit. Publication failures have one fixed category: `network`, `validation`, `database`, `unavailable` or `unknown`. Only the first recorded failure per visit determines its category, and older failures are shown as **Other / legacy**. No error messages, user-entered titles, descriptions, URLs or database error details are included in usage events. Clipboard failures after successful publication remain independent and do not count as publication failures. Failure categories use the same device, period and starting-setup filters as the milestone counts.

Analytics event batches send only the visit ID, fixed event name, initial setup category, coarse device category, current mode and, for a publication failure, its fixed failure category to the existing Supabase project, without an account token, URL, referrer, operator IDs, titles or rotation contents. Admin-role checks and visit exclusion use the existing signed-in Supabase session. Browser Do Not Track and Global Privacy Control disable collection. Local previews and non-production hosts are excluded. Use `/endfield/?usage=off` for your own production tests. Counts can still include bots or signed-out owner visits, and blocked/failed requests cause undercounting. Reports are restricted to verified app admins; raw events and the reporting state have no public read access.

Events remain until removed by an administrator. For example, run this regularly in Supabase to retain 90 days:

```sql
delete from public.planner_events where created_at < now() - interval '90 days';
```

### Admin Review Panel

The in-app Admin panel uses Supabase Auth. To enable it, run:

```text
supabase/admin_panel.sql
supabase/operator_visibility_admin.sql
supabase/operator_admin_editor.sql
supabase/basic_attack_admin_editor.sql
```

Then create your admin user in Supabase Authentication and add that user's id:

```sql
insert into public.app_admins (user_id)
values ('YOUR_AUTH_USER_ID')
on conflict (user_id) do nothing;
```

After that, open the Admin panel in the app and sign in with that Supabase Auth account. The panel includes `Pending`, `Approved`, and `Rejected` tabs, an operator catalog editor with visibility controls, the BATK editor, a detail view, preview loading, restore actions, and optional internal reject notes. The frontend still uses only the publishable/anon key.

## Project Structure

```text
index.html
css/
  base.css
  layout.css
  team.css
  skills.css
  rotation.css
  dragdrop.css
  mobile.css
  tooltip.css
  skill-elements.css
js/
  data/
  logic/
    basicAttack.js
    comboEngine.js
    dragDrop.js
    export.js
    shareCode.js
    storage.js
  state/
    appState.js
  ui/
assets/
supabase/
```

## Tech Stack

- HTML
- CSS
- Vanilla JavaScript
- SortableJS
- html2canvas

## Development

Clone the repository:

```bash
git clone https://github.com/SlowMoSlothy/Arknights-Endfield-Rotation-Tool.git
cd Arknights-Endfield-Rotation-Tool
```

Run locally:

```bash
python -m http.server 4173
```

Open:

```text
http://localhost:4173/index.html
```

## Weapon Database SEO pages

The public catalog at `/endfield/weapons/` and one static page per weapon are generated from Supabase `weapons` and `weapon_essence_profiles`. Pages include level ATK, attribute progression, all recorded skill ranks, source links, canonical URLs and structured data. The catalog supports search, filters and sorting. Its independent sitemap is `sitemap-weapons.xml`, registered in `robots.txt`.

Run `npm run build:weapons` with `SUPABASE_URL` and `SUPABASE_ANON_KEY` set. The existing **Build Database SEO Pages** GitHub Actions workflow builds operators, enemies and weapons on pushes to main, hourly and on manual dispatch, then requests a GitHub Pages deployment. It uses the existing repository secrets; no new secret is needed. Equipment imports appear in the next SEO build. Empty or failed weapon reads fail the build and preserve the previously generated weapon pages.

## Roadmap

- More operators and enemy presets.
- Better rotation analysis and validation.
- More share/import options.
- Additional UI settings.

## Credits

Fan-made tool. Not affiliated with Gryphline or Hypergryph.

## License

This project is licensed under the MIT License.

## Enemy Database im Rotation Planner

Der Planner lädt veröffentlichte Gegner ausschließlich aus `public.enemies`, derselben Tabelle wie die lokale Admin Suite. Namen, Beschreibung, Kategorie, Avatare, Fähigkeiten, Defense und Schadensmultiplikatoren werden bei jedem Seitenstart geladen. Entwürfe bleiben ausgeblendet. Bei Ladefehlern zeigt die Auswahl einen Wiederholen-Schalter ohne lokale Ersatzgegner.

Die bisherigen sechs Testgegner-Skills wurden mit ihren numerischen IDs und Triggerdaten in `skills` übernommen. Alte Gegnernamen als gespeicherte IDs werden über eine reine Kompatibilitätszuordnung auf Datenbank-UUIDs aufgelöst. Fehlende Defense/Resistenzen bleiben unbekannt; die Berechnung nutzt dann ausdrücklich angezeigte Annahmen (DEF 100, Multiplikator 1). Ein nicht mehr veröffentlichter gewählter Gegner wird nicht still durch einen anderen ersetzt.

Fähigkeiten mit stabiler numerischer `id` können in Rotationen verwendet werden; reine Beschreibungen ohne Simulations-ID bleiben als Text sichtbar. Die Admin Suite erhält zusätzliche Felder bestehender Fähigkeiten beim Bearbeiten. Eigene hochgeladene Avatare kommen aus der Datenbank; die SEO-Seiten speichern zusätzlich Bildkopien für stabile öffentliche Seiten.
