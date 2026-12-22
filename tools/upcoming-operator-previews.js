import { profileEngagementMarkup, profileEngagementSummaryMarkup } from './profile-engagement-markup.js';

// Official SIGNAL PRELINK teaser order. Reported gameplay data stays separate from verified roster fields.
export const TEASER_VIDEO = 'https://www.youtube.com/watch?v=5-m2XEedNlU';
export const TEASER_ANNOUNCED_AT = '2026-11-21T11:30:00Z';
// Creator preview chapters, with separately attributed community interpretations.
// These are display-only reports, not verified or simulator-ready combat data.
const earlyGameplay = {
  "warfarin": {
    "chapter": 435,
    "time": "7:15",
    "reported": {
      "Class": "Striker",
      "Element": "Heat",
      "Weapon": "Sword"
    },
    "notes": [
      [
        "Battle Skill",
        "Community review reports a resource-building attack and an enhanced version at a full gauge, with possible Heat damage and self-HP-drain effects."
      ],
      [
        "Combo Skill",
        "Heat Infliction may be converted into gauge resources. The activation condition is unresolved; multiple possible triggers are reported."
      ],
      [
        "Ultimate",
        "Footage analysis suggests a timed enhanced state with different Battle Skill behavior, followed by a second powerful Ultimate when its separate gauge fills."
      ]
    ],
    "analysisUrl": "https://www.reddit.com/r/Endfield/comments/1yqsobl/heres_what_we_know_about_warfarins_kit/",
    "extraChapter": "https://www.youtube.com/watch?v=9ljXw-42OzA&t=469s"
  },
  "signal-prelink-02": {
    "chapter": 373,
    "time": "6:13",
    "reported": {
      "Class": "Vanguard",
      "Element": "Electric",
      "Weapon": "Handcannon"
    },
    "notes": [
      [
        "Battle Skill",
        "A viewer analysis of KyoStinV's gameplay reports an Arts Infliction application and some SP recovery; exact buffs and conditions are not verified."
      ],
      [
        "Combo Skill",
        "It may become available when an Arts status is consumed, with Electrification reported in the footage. The exact trigger and SP refund remain unknown."
      ],
      [
        "Ultimate",
        "A separate early-access clip is reported to show revolver shots restoring SP. The gauge, effect identities and costs are not yet established."
      ]
    ],
    "analysisUrl": "https://www.reddit.com/r/Endfield/comments/1yqsbx7/namtchs_skillset/",
    "extraChapter": "https://www.youtube.com/watch?v=Id8qoXzPi7E"
  }
};
const EARLY_VIDEO = 'https://www.youtube.com/watch?v=9ljXw-42OzA';
const REPORTED_CLASSIFICATION_SOURCE = 'https://www.gamermir.com/arknights-endfield/articles/arknights-endfield-version-2-banner-speculation-leaks';
const entries = [
  ['warfarin', 'Warfarin', 1, [610, 0, 350], 'Introduced as the leader of Rhodes Island. An early Version 2.0 gameplay preview is available; final combat details remain unannounced.'],
  ['signal-prelink-02', 'Namtch', 2, [420, 0, 340], 'The golden-haired operator wearing a yellow hat in teaser card 2, named Namtch in KyoStinV’s early Version 2.0 gameplay preview. Final combat details and release date have not been announced.'],
  ['m3', 'M3', 3, [440, 50, 340], 'M3 returns with a new appearance, shown in the foreground of teaser card 3. Her playable details have not been announced.'],
  ['signal-prelink-03-background', 'Unrevealed Operator 2', 3, [740, 0, 260], 'The silver-haired figure behind M3 in teaser card 3. The official name and playable details have not been announced.'],
  ['signal-prelink-04', 'Unrevealed Operator 3', 4, [450, 0, 350], 'The pink-haired operator in teaser card 4. The official name has not been announced.'],
  ['signal-prelink-05', 'Unrevealed Operator 4', 5, [630, 0, 340], 'The dark-haired operator with purple accents in teaser card 5. The official name has not been announced.'],
  ['signal-prelink-06', 'Unrevealed Operator 5', 6, [650, 0, 340], 'The red-haired operator in teaser card 6. The official name has not been announced.'],
  ['signal-prelink-07', 'Unrevealed Operator 6', 7, [315, 0, 340], 'The dark-haired operator with a crescent ornament in teaser card 7. The official name has not been announced.'],
  ['signal-prelink-08', 'Unrevealed Operator 7', 8, [395, 0, 340], 'The pale-blue-haired operator in teaser card 8. The official name has not been announced.'],
  ['signal-prelink-09', 'Unrevealed Operator 8', 9, [650, 30, 340], 'The silver-haired operator in teaser card 9. The official name has not been announced.']
];

export const upcomingOperatorPreviews = entries.map(([slug, name, card, crop, summary], index) => ({
  id: `preview:${slug}`, slug, name, display_name: name.replace(/^Unrevealed Operator /, 'Operator '), star: null,
  operator_class: 'unannounced', element_type: 'unannounced', weapon_type: null,
  icon_path: `assets/operators/avatars/previews/${slug}.png`,
  created_at: TEASER_ANNOUNCED_AT, sort_order: 10000 + index,
  raw_data: { dataStatus: 'teaser_preview', card, crop, summary, source: TEASER_VIDEO,
    ...(earlyGameplay[slug] ? { earlyGameplay: earlyGameplay[slug] } : {}),
    teaserPath: `assets/operators/previews/signal_prelink_${String(card).padStart(2, '0')}.webp`,
    artworkSource: `https://endsync.vercel.app/versions/2-0/operators/op-${card}.webp` }
}));

export const isUpcomingPreview = row => row?.raw_data?.dataStatus === 'teaser_preview';

export function selectUpcomingPreviews(existing) {
  const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const identities = new Set(existing.flatMap(row => [normalize(row.slug), normalize(row.name), normalize(row.raw_data?.previewSlug)]).filter(Boolean));
  return upcomingOperatorPreviews.filter(row => !identities.has(normalize(row.slug)) && !identities.has(normalize(row.name)));
}

const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const imagePath = row => `/endfield/${row.icon_path}`;
const pagePath = row => `/endfield/operators/${row.slug}/`;

export function previewPortraitStyle(row) {
  const originX = { 'signal-prelink-03-background': 80, 'signal-prelink-06': 70 }[row.slug] ?? 50;
  const closerCrop = /^signal-prelink-0[4-8]$/.test(row.slug);
  const silverPortrait = row.slug === 'signal-prelink-09';
  const scale = closerCrop ? 1.95 : silverPortrait ? 1.85 : 1.7;
  const originY = silverPortrait ? 70 : 64;
  const offsetY = closerCrop ? 7 : silverPortrait ? 5 : 0;
  return `--preview-scale:${scale};--preview-origin-x:${originX}%;--preview-origin-y:${originY}%;--preview-offset-y:${offsetY}%`;
}

export function upcomingIndexCard(row) {
  const gameplay = row.raw_data.earlyGameplay;
  return `<a class="operator-tile upcoming-tile" href="${pagePath(row)}" data-added="${Date.parse(row.created_at)}" data-name="${escape(row.name.toLowerCase())}" data-class="unannounced" data-element="unannounced" data-rarity="0" data-order="${row.sort_order}">
    <span class="tile-avatar-frame upcoming-portrait" style="${previewPortraitStyle(row)}"><img class="preview-avatar" src="${imagePath(row)}" alt="${escape(row.display_name || row.name)} — portrait from the official teaser" loading="lazy" width="1254" height="1254"></span>
    <div class="tile-body"><span class="tile-stars preview-badge">Upcoming · Preview</span><h2>${escape(row.display_name || row.name)}</h2>
    <div class="tile-chips">${gameplay ? `<span class="tile-chip">Gameplay preview</span><span class="tile-chip">${escape(gameplay.reported.Class)} · ${escape(gameplay.reported.Element)} (reported)</span>` : '<span class="tile-chip">Details not announced</span>'}</div><p class="preview-tile-note">Version 2.0 and beyond · Release date TBA</p>${profileEngagementSummaryMarkup("operator", row.id)}</div>
  </a>`;
}

export function createUpcomingOperatorPage(row, { styles, header }) {
  const label = row.display_name || row.name;
  const name = escape(label), url = `https://rotationforge.gg${pagePath(row)}`;
  const title = `${label} — Upcoming Operator Preview | RotationForge`;
  const gameplay = row.raw_data.earlyGameplay;
  const description = gameplay ? `${label}: Arknights: Endfield 2.0 early gameplay preview, video source and provisional community observations. Final stats and release date are unannounced.` : `${label}: official Arknights: Endfield operator teaser. Release date, rarity, class, element, weapon and skills have not been announced.`;
  const schema = [
    { '@context': 'https://schema.org', '@type': 'WebPage', name: title, description, url, datePublished: TEASER_ANNOUNCED_AT, about: { '@type': 'VideoGame', name: 'Arknights: Endfield' }, primaryImageOfPage: { '@type': 'ImageObject', url: `https://rotationforge.gg${imagePath(row)}`, caption: 'Portrait adapted from official SIGNAL PRELINK teaser artwork' } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: 'https://rotationforge.gg/' }, { '@type': 'ListItem', position: 2, name: 'Operators', item: 'https://rotationforge.gg/endfield/operators/' }, { '@type': 'ListItem', position: 3, name: label, item: url }] }
  ];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(title)}</title><meta name="description" content="${escape(description)}"><link rel="canonical" href="${url}"><link rel="icon" href="/favicon-flat.png"><meta name="theme-color" content="#313739">
  <meta property="og:type" content="website"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}"><meta property="og:url" content="${url}"><meta property="og:image" content="https://rotationforge.gg${imagePath(row)}"><meta name="twitter:card" content="summary_large_image">
  ${schema.map(value => `<script type="application/ld+json">${JSON.stringify(value).replaceAll('<', '\\u003c')}</script>`).join('\n')}
  ${styles}<link rel="stylesheet" href="/endfield/css/databaseControls.css?v=6"><link rel="stylesheet" href="/endfield/css/upcomingOperators.css?v=5"></head>
  <body class="operator-page upcoming-page">${header}<main class="page">
  <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/">Home</a><span>›</span><a href="/endfield/operators/">Operators</a><span>›</span><strong>${name}</strong></nav>
  <nav class="section-nav" aria-label="On this page"><a href="#overview">Overview</a><a href="#details">Details</a><a href="#skills">Skills</a><a href="#source">Source</a></nav>
  <section class="hero" id="overview"><div class="portrait-card"><div class="portrait-media upcoming-portrait" style="${previewPortraitStyle(row)}"><img class="preview-avatar" src="${imagePath(row)}" alt="${name} — portrait from the official teaser" width="1254" height="1254" fetchpriority="high"></div><span class="barcode">ROTATIONFORGE DATABASE</span></div>
  <div class="hero-copy"><div class="eyebrow">Arknights: Endfield Operator</div><span class="preview-badge">Upcoming · Preview</span><h1>${name}</h1><p class="subtitle">${escape(row.raw_data.summary)}</p><p class="highlight"><strong>Official teaser</strong> — Shown for Version 2.0 and beyond. No individual release date or banner has been announced.</p>${profileEngagementMarkup("operator", row.id)}</div>
  <div class="info-panel" id="details"><dl class="preview-facts">${['Rarity', 'Class', 'Element', 'Weapon', 'Release date'].map(label => `<div><dt>${label}</dt><dd>${gameplay?.reported[label] ? `${escape(gameplay.reported[label])} (reported, unverified)` : 'Not announced'}</dd></div>`).join('')}</dl></div></section>
  <section class="panel skills-section" id="skills"><h2>${name} Skills &amp; Stats</h2><p>Final skill descriptions, scaling, cooldowns and attributes have not been announced. Rotation planning will become available when supported gameplay information is published.</p>${gameplay ? `<h3>Version 2.0 gameplay preview</h3><p class="highlight"><strong>Work in progress</strong> — The creator identifies this footage as a preliminary build. The following are community interpretations of early-access clips, not independently verified game data. Mode modifiers may affect footage; no values are used in simulations.</p><p><a href="${EARLY_VIDEO}&amp;t=${gameplay.chapter}s" target="_blank" rel="noopener noreferrer">KyoStinV: ${name} gameplay (${escape(gameplay.time)}) ↗</a></p><dl class="preview-facts">${gameplay.notes.map(([skill, note]) => `<div><dt>${escape(skill)}</dt><dd>${escape(note)}</dd></div>`).join('')}</dl><p><a href="${escape(gameplay.analysisUrl)}" target="_blank" rel="noopener noreferrer">Community skill analysis ↗</a> · <a href="${escape(gameplay.extraChapter)}" target="_blank" rel="noopener noreferrer">Referenced footage ↗</a> · <a href="${REPORTED_CLASSIFICATION_SOURCE}" target="_blank" rel="noopener noreferrer">Reported class, element and weapon (unconfirmed) ↗</a></p>` : ''}</section>
  <section class="panel profile-section" id="source"><h2>Official announcement</h2><p>Revealed on November 21, 2026 in <em>Ensemble: SIGNAL PRELINK</em>. The official teaser does not confirm final playable details or an individual banner.</p>
  <p><a href="${TEASER_VIDEO}" target="_blank" rel="noopener noreferrer">Watch the official operator teaser ↗</a> · <a href="https://www.youtube.com/watch?v=7YZ4VIUwn5c" target="_blank" rel="noopener noreferrer">Official special program ↗</a></p>
  <details class="preview-artwork"><summary>View the full official teaser card</summary><img src="/endfield/${row.raw_data.teaserPath}" alt="Official SIGNAL PRELINK teaser card ${row.raw_data.card}" loading="lazy" width="1400" height="596"></details></section>
  <p class="preview-back"><a href="/endfield/operators/">← Browse all operators</a></p><footer>RotationForge is an unofficial fan-made tool for Arknights: Endfield. Artwork © GRYPHLINE.</footer>
  </main><script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script><script src="/endfield/supabaseClient.js?v=14"></script><script src="/endfield/js/ui/profileEngagement.js?v=2"></script><script src="/endfield/js/ui/enemySectionNav.js?v=2" defer></script></body></html>`;
}
