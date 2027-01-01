function escapeHtml(input) {
  return String(input ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function normalizeKey(input) {
  return String(input || '').trim().toLowerCase().replaceAll(' ', '_').replaceAll('-', '_');
}

export function classIconPath(operatorClass) {
  const key = normalizeKey(operatorClass);
  const fileMap = {
    caster: 'caster.webp',
    defender: 'defender.webp',
    guard: 'guard.webp',
    striker: 'striker.webp',
    supporter: 'supporter.webp',
    vanguard: 'vanguard.webp',
  };
  return fileMap[key] ? `/endfield/assets/ui/classes/${fileMap[key]}` : '';
}

export function elementIconPath(elementType) {
  const key = normalizeKey(elementType);
  const fileMap = {
    cryo: 'cryo.webp',
    electric: 'electric.webp',
    heat: 'heat.webp',
    nature: 'nature.webp',
    physical: 'physical.webp',
  };
  return fileMap[key] ? `/endfield/assets/ui/elements/${fileMap[key]}` : '';
}

export function iconMarkup(src, alt, fallback = '◆') {
  if (!src) return `<span class="info-icon text-icon">${escapeHtml(fallback)}</span>`;
  return `<img class="info-icon asset-icon" src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" width="34" height="34">`;
}

export function info(labelText, valueText, iconHtml, extraClass = '') {
  return `<div class="info-card ${extraClass}">${iconHtml}<span class="info-label">${escapeHtml(labelText)}</span><strong>${escapeHtml(valueText)}</strong></div>`;
}

export function stars(count) {
  return '★'.repeat(Number(count) || 0);
}
