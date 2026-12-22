// Artwork for the "Tropical disco" look: a marbled pink and orange background, watercolor-style
// hibiscus and lilies, a mirror ball, and a coupe with a lime wheel. Plain functions that return
// SVG markup, so the site (src/decor.js) and the link-preview image (scripts/og-image.mjs) share it.
// Every id is prefixed so several drawings can sit on one page.

// Marbled swirl: diagonal color bands pushed around by fractal noise. Light and dark palettes.
export function marbleSvg(dark = false, w = 400, h = 700) {
  const stops = dark
    ? ['#3B0A2A', '#7A1F3D', '#2A0B26', '#8E2350', '#6B2A16', '#3B0A2A']
    : ['#FF3D8B', '#FF8A3D', '#FFB3C4', '#FF5FA8', '#FF7A2E', '#FF3D8B'];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
<defs><linearGradient id="mb" x1="0" y1="0" x2=".34" y2=".22" spreadMethod="reflect">${stops
    .map((c, i) => `<stop offset="${(i / (stops.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join('')}</linearGradient>
<filter id="mf" x="-30%" y="-30%" width="160%" height="160%"><feTurbulence type="fractalNoise" baseFrequency=".0045 .0065" numOctaves="3" seed="11"/>
<feDisplacementMap in="SourceGraphic" scale="${Math.round(w * 0.55)}" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
<rect x="${-w * 0.3}" y="${-h * 0.3}" width="${w * 1.6}" height="${h * 1.6}" fill="url(#mb)" filter="url(#mf)"/></svg>`;
}

const PALETTES = {
  pink: ['#B5174F', '#EC5A8C', '#FFB0C4', '#FFE1E9'],
  peach: ['#D9462E', '#FF8A5C', '#FFC2A3', '#FFE6D6'],
  blush: ['#D63F78', '#F49AB8', '#FFD3E2', '#FFF3F7'],
  gold: ['#E0861F', '#FFB547', '#FFDB8F', '#FFF2D1'],
};

const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function gradient(id, [deep, mid, light, edge]) {
  return `<radialGradient id="${id}" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="scale(92)">
    <stop offset="0" stop-color="${deep}"/><stop offset=".28" stop-color="${mid}"/><stop offset=".75" stop-color="${light}"/><stop offset="1" stop-color="${edge}"/></radialGradient>`;
}

// A five-petal hibiscus centered on 0,0, about 180 across at scale 1.
function hibiscus(id, pal, rand) {
  let petals = '';
  for (let i = 0; i < 5; i++) {
    const a = i * 72 + (rand() * 14 - 7);
    const k = 0.9 + rand() * 0.15;
    petals += `<path transform="rotate(${a.toFixed(1)}) scale(${k.toFixed(2)})" d="M0 0 C -30 -20 -50 -58 -36 -80 C -26 -94 -10 -88 0 -82 C 10 -90 28 -94 38 -80 C 50 -58 30 -20 0 0 Z"/>
      <path transform="rotate(${a.toFixed(1)}) scale(${k.toFixed(2)})" d="M0 -8 L-12 -62 M0 -8 L0 -72 M0 -8 L13 -60" class="vein"/>`;
  }
  return `<g fill="url(#${id})" stroke="${pal[1]}" stroke-opacity=".45" stroke-width="1.2">${petals}</g>
    <g stroke-linecap="round"><path d="M0 0 L30 -46" stroke="#FFE7A6" stroke-width="4"/>
    ${[[30, -46], [24, -40], [34, -38], [20, -46], [36, -50]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.2" fill="#FFC93C"/>`).join('')}
    <circle cx="33" cy="-52" r="4" fill="#C2185B"/></g>`;
}

// A six-petal lily centered on 0,0.
function lily(id, pal, rand) {
  let petals = '';
  for (let i = 0; i < 6; i++) {
    const a = i * 60 + (rand() * 12 - 6);
    petals += `<path transform="rotate(${a.toFixed(1)})" d="M0 0 C -14 -22 -20 -58 0 -88 C 20 -58 14 -22 0 0 Z"/>
      <path transform="rotate(${a.toFixed(1)})" d="M0 -6 L0 -70" class="vein"/>`;
  }
  let spots = '';
  for (let i = 0; i < 14; i++) {
    const a = rand() * Math.PI * 2, r = 10 + rand() * 22;
    spots += `<circle cx="${(Math.cos(a) * r).toFixed(1)}" cy="${(Math.sin(a) * r).toFixed(1)}" r="1.6" fill="${pal[0]}" opacity=".7"/>`;
  }
  let stamens = '';
  for (let i = 0; i < 6; i++) {
    const a = (i * 60 + 30 + rand() * 20) * (Math.PI / 180), r = 30 + rand() * 8;
    const x = (Math.cos(a) * r).toFixed(1), y = (Math.sin(a) * r).toFixed(1);
    stamens += `<path d="M0 0 L${x} ${y}" stroke="#F3E3B5" stroke-width="1.6"/><ellipse cx="${x}" cy="${y}" rx="2.4" ry="4.2" fill="#E07A1F" transform="rotate(${(a * 180) / Math.PI} ${x} ${y})"/>`;
  }
  return `<g fill="url(#${id})" stroke="${pal[1]}" stroke-opacity=".4" stroke-width="1">${petals}</g>${spots}<g stroke-linecap="round">${stamens}</g>`;
}

function leaf(x, y, a, s, shade) {
  return `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})">
    <path d="M0 0 C -16 -24 -14 -62 0 -86 C 14 -62 16 -24 0 0 Z" fill="${shade}" fill-opacity=".85" stroke="#4E7F2E" stroke-opacity=".45"/>
    <path d="M0 -4 L0 -78" stroke="#E9F5D6" stroke-opacity=".6" stroke-width="1.4"/></g>`;
}

// Flower clusters for the corners (viewBox 0 0 200 200), and v: a tall cascade down the card's
// left edge (viewBox 0 0 110 620).
// h: a row of flowers along the card's top or bottom edge (viewBox 0 0 300 110).
// m: three big blooms for the short gap between the drinks (viewBox 0 0 200 110).
const VIEWBOX = { v: '0 0 110 620', h: '0 0 300 110', m: '0 0 200 110' };
const CLUSTERS = {
  a: [['leaf', 40, 170, -50, 0.9], ['leaf', 150, 40, 40, 0.8], ['hibiscus', 92, 96, 0.82, 'pink'], ['hibiscus', 160, 160, 0.42, 'peach']],
  b: [['leaf', 60, 160, -20, 0.8], ['lily', 104, 92, 0.95, 'blush'], ['hibiscus', 46, 52, 0.36, 'pink']],
  c: [['leaf', 30, 190, -30, 1], ['leaf', 70, 196, 10, 0.9], ['lily', 92, 120, 0.8, 'gold'], ['hibiscus', 150, 70, 0.5, 'peach']],
  d: [['leaf', 170, 180, 30, 0.9], ['leaf', 120, 196, -10, 0.8], ['hibiscus', 110, 104, 0.78, 'peach'], ['lily', 46, 150, 0.5, 'blush']],
  m: [
    ['leaf', 52, 26, -24, 0.7], ['leaf', 150, 24, 26, 0.7], ['leaf', 100, 104, 180, 0.6],
    ['hibiscus', 46, 58, 0.78, 'pink'], ['hibiscus', 154, 58, 0.74, 'pink'], ['hibiscus', 100, 56, 0.86, 'peach'],
  ],
  h: [
    ['leaf', 70, 30, -20, 0.65], ['leaf', 150, 96, 160, 0.65], ['leaf', 228, 26, 24, 0.65], ['leaf', 20, 92, -140, 0.6], ['leaf', 286, 90, 140, 0.6],
    ['hibiscus', 40, 56, 0.73, 'pink'], ['lily', 108, 54, 0.7, 'blush'], ['hibiscus', 174, 58, 0.78, 'peach'],
    ['lily', 238, 54, 0.67, 'gold'], ['hibiscus', 284, 58, 0.56, 'pink'],
  ],
  v: [
    ['leaf', 20, 92, -74, 0.57], ['leaf', 92, 150, 70, 0.53], ['leaf', 16, 236, -66, 0.57], ['leaf', 94, 304, 64, 0.53],
    ['leaf', 18, 388, -70, 0.57], ['leaf', 92, 456, 66, 0.53], ['leaf', 20, 540, -60, 0.6],
    // Fillers tucked behind the main blooms, in the gaps between them, so the column reads as one band
    // (marked 'filler' so bigger screens, where the column has room, can hide them)
    ['hibiscus', 30, 82, 0.5, 'peach', 'filler'], ['hibiscus', 34, 154, 0.48, 'pink', 'filler'], ['hibiscus', 28, 228, 0.5, 'blush', 'filler'],
    ['hibiscus', 34, 300, 0.48, 'peach', 'filler'], ['hibiscus', 30, 374, 0.5, 'pink', 'filler'], ['hibiscus', 34, 448, 0.48, 'peach', 'filler'],
    ['hibiscus', 30, 522, 0.5, 'pink', 'filler'], ['hibiscus', 34, 598, 0.46, 'blush', 'filler'],
    ['hibiscus', 52, 44, 0.62, 'pink'], ['lily', 60, 116, 0.62, 'blush'], ['hibiscus', 50, 190, 0.66, 'peach'],
    ['hibiscus', 62, 262, 0.56, 'pink'], ['lily', 50, 336, 0.66, 'gold'], ['hibiscus', 60, 410, 0.62, 'pink'],
    ['lily', 50, 484, 0.6, 'blush'], ['hibiscus', 58, 560, 0.66, 'peach'],
  ],
};

let uid = 0;
export function flowersSvg(kind = 'a', { standalone = false } = {}) {
  const rand = rnd(kind.charCodeAt(0) * 977 + 13);
  const p = `dz${uid++}`;
  let defs = '', body = '';
  CLUSTERS[kind].forEach(([type, x, y, s, extra, role], i) => {
    // Leaves: [type, x, y, angle, scale]
    if (type === 'leaf') {
      body += leaf(x, y, s, extra, i % 2 ? '#8BC34A' : '#6FA83A');
      return;
    }
    const pal = PALETTES[extra];
    const id = `${p}g${i}`;
    defs += gradient(id, pal);
    body += `<g${role ? ` class="${role}"` : ''} transform="translate(${x} ${y}) scale(${s})">${type === 'lily' ? lily(id, pal, rand) : hibiscus(id, pal, rand)}</g>`;
  });
  const inner = `<defs>${defs}<filter id="${p}w" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="3"/></filter></defs>
    <g filter="url(#${p}w)" class="dz-art">${body}</g>`;
  return standalone ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEWBOX[kind] || '0 0 200 200'}">${inner}</svg>` : inner;
}

// Mirror ball hanging on a chain. viewBox 0 0 100 170 (ball centered at 50,115, radius 46).
export function ballSvg({ standalone = false } = {}) {
  const p = `dz${uid++}`;
  const cx = 50, cy = 115, R = 46;
  const colors = ['#FF6FB5', '#FFB3D9', '#C77DFF', '#FF9A5C', '#FFE3F1', '#F48FB1', '#B388FF', '#FFD180', '#FF8FA3'];
  const rand = rnd(42);
  const rad = (d) => (d * Math.PI) / 180;
  const pt = (lat, lon) => [cx + R * Math.cos(rad(lat)) * Math.sin(rad(lon)), cy - R * Math.sin(rad(lat))];
  let tiles = '';
  for (let lat = -90; lat < 90; lat += 12) {
    for (let lon = -90; lon < 90; lon += 12) {
      const q = [pt(lat, lon), pt(lat, lon + 12), pt(lat + 12, lon + 12), pt(lat + 12, lon)];
      // Light from the upper left.
      const mLat = rad(lat + 6), mLon = rad(lon + 6);
      const n = [Math.cos(mLat) * Math.sin(mLon), Math.sin(mLat), Math.cos(mLat) * Math.cos(mLon)];
      const light = Math.max(0, n[0] * -0.45 + n[1] * 0.55 + n[2] * 0.7);
      const c = colors[Math.floor(rand() * colors.length)];
      tiles += `<path d="M${q.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(' L')} Z" fill="${c}" fill-opacity="${(0.55 + light * 0.45).toFixed(2)}"/>`;
    }
  }
  const glints = [[34, 96, 7], [62, 128, 4], [44, 140, 3], [70, 100, 3]]
    .map(([x, y, s]) => `<path d="M${x} ${y - s} L${x + s * 0.25} ${y - s * 0.25} L${x + s} ${y} L${x + s * 0.25} ${y + s * 0.25} L${x} ${y + s} L${x - s * 0.25} ${y + s * 0.25} L${x - s} ${y} L${x - s * 0.25} ${y - s * 0.25} Z" fill="#fff"/>`).join('');
  const inner = `<defs>
      <radialGradient id="${p}h" cx=".35" cy=".3" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".35" stop-color="#fff" stop-opacity=".1"/><stop offset=".8" stop-color="#5A1240" stop-opacity=".15"/><stop offset="1" stop-color="#5A1240" stop-opacity=".45"/></radialGradient>
      <clipPath id="${p}c"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath></defs>
    <path d="M50 0 L50 64" stroke="#C9A15E" stroke-width="1.6"/>
    <rect x="44" y="62" width="12" height="9" rx="2" fill="#D9B577" stroke="#A9824A" stroke-width=".8"/>
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="#F7C6DD"/>
    <g clip-path="url(#${p}c)" stroke="#fff" stroke-opacity=".55" stroke-width=".5">${tiles}</g>
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="url(#${p}h)"/>
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.2"/>${glints}`;
  return standalone ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 170">${inner}</svg>` : inner;
}

// A pink martini with a paper umbrella and a pineapple wedge on the rim. viewBox 0 0 120 160.
export function glassSvg({ standalone = false } = {}) {
  const p = `dz${uid++}`;
  let ribs = '';
  for (let i = 0; i < 6; i++) {
    const a = Math.PI + (i * Math.PI) / 5;
    ribs += `<path d="M88 26 L${(88 + Math.cos(a) * 26).toFixed(1)} ${(26 + Math.sin(a) * 26).toFixed(1)}" stroke="#fff" stroke-opacity=".75" stroke-width="1.2"/>`;
  }
  const inner = `<defs><linearGradient id="${p}d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF9DB0"/><stop offset="1" stop-color="#E8467A"/></linearGradient></defs>
    <path d="M86 26 L70 62" stroke="#C98A4B" stroke-width="2" stroke-linecap="round"/>
    <g transform="rotate(22 88 26)"><path d="M62 26 A26 26 0 0 1 114 26 Z" fill="#F25C8A"/>
      <path d="M62 26 A26 26 0 0 1 75 3.5 L88 26 Z M88 26 L101 3.5 A26 26 0 0 1 114 26 Z" fill="#FFB3CB"/>${ribs}
      <path d="M62 26 Q 70 30 75 26 Q 81 30 88 26 Q 95 30 101 26 Q 107 30 114 26" stroke="#D63D6E" stroke-width="1.4" fill="none"/></g>
    <path d="M10 42 L110 42 L60 98 Z" fill="#fff" fill-opacity=".3" stroke="#9AA5B1" stroke-opacity=".8" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M18 50 L102 50 L60 94 Z" fill="url(#${p}d)"/>
    <ellipse cx="60" cy="50" rx="42" ry="4.5" fill="#FFC2CF"/>
    <path d="M24 54 L50 82" stroke="#fff" stroke-opacity=".6" stroke-width="2.4" stroke-linecap="round"/>
    <ellipse cx="60" cy="42" rx="50" ry="5" fill="none" stroke="#9AA5B1" stroke-opacity=".7" stroke-width="1.4"/>
    <path d="M57 96 L57 146 L63 146 L63 96 Z" fill="#fff" fill-opacity=".55" stroke="#9AA5B1" stroke-opacity=".8" stroke-width="1.2"/>
    <ellipse cx="60" cy="149" rx="28" ry="5.5" fill="#fff" fill-opacity=".55" stroke="#9AA5B1" stroke-opacity=".8" stroke-width="1.4"/>
    <g transform="rotate(-14 22 40)"><path d="M4 30 L40 30 L22 56 Z" fill="#FFD84A"/><path d="M4 30 L40 30 L38 25 L6 25 Z" fill="#8DB33A"/>
      <path d="M12 34 L22 50 M22 32 L22 50 M32 34 L22 50" stroke="#F2B420" stroke-width="1.2"/></g>`;
  return standalone ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160">${inner}</svg>` : inner;
}

// A tall curvy glass with a creamy drink and a pink straw. viewBox 0 0 80 160.
export function coladaSvg({ standalone = false } = {}) {
  const p = `dz${uid++}`;
  const bowl = 'M14 30 C14 60 26 72 24 86 C22 100 14 110 22 122 C28 130 52 130 58 122 C66 110 58 100 56 86 C54 72 66 60 66 30 Z';
  const inner = `<defs><linearGradient id="${p}d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFBEF"/><stop offset="1" stop-color="#F8DFA6"/></linearGradient>
      <clipPath id="${p}c"><path d="${bowl}"/></clipPath></defs>
    <path d="M47 44 L64 4" stroke="#F25C8A" stroke-width="4" stroke-linecap="round"/>
    <path d="${bowl}" fill="#fff" fill-opacity=".3"/>
    <g clip-path="url(#${p}c)"><rect x="0" y="40" width="80" height="100" fill="url(#${p}d)"/></g>
    <path d="M16 40 Q22 33 30 38 Q36 31 42 37 Q50 31 56 38 Q62 34 64 40 Z" fill="#FFFDF6"/>
    <path d="${bowl}" fill="none" stroke="#9AA5B1" stroke-opacity=".8" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M20 46 C22 64 30 76 28 90" stroke="#fff" stroke-opacity=".7" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <path d="M37 128 L37 146 L43 146 L43 128 Z" fill="#fff" fill-opacity=".55" stroke="#9AA5B1" stroke-opacity=".8" stroke-width="1.2"/>
    <ellipse cx="40" cy="149" rx="21" ry="4.5" fill="#fff" fill-opacity=".55" stroke="#9AA5B1" stroke-opacity=".8" stroke-width="1.3"/>`;
  return standalone ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 160">${inner}</svg>` : inner;
}

// Wedges of a citrus wheel centered on cx,cy: rind, pith, juicy segments. Shared by the slice and
// the drink's garnish.
function citrusWheel(p, cx, cy, r, { rind = '#F26B3A', flesh = ['#FF8A6A', '#E8434F'], pith = '#FFE6CF', n = 10 } = {}) {
  const fr = r * 0.82;
  let segs = '';
  for (let i = 0; i < n; i++) {
    const a0 = ((i * 360) / n + 3) * (Math.PI / 180), a1 = (((i + 1) * 360) / n - 3) * (Math.PI / 180);
    const ir = r * 0.1;
    const P = (a, rr) => `${(cx + Math.cos(a) * rr).toFixed(2)} ${(cy + Math.sin(a) * rr).toFixed(2)}`;
    segs += `<path d="M${P(a0, ir)} L${P(a0, fr)} A${fr} ${fr} 0 0 1 ${P(a1, fr)} L${P(a1, ir)} Z" fill="url(#${p}f)"/>`;
    // A few juice sacs per wedge
    for (let k = 0; k < 3; k++) {
      const a = a0 + (a1 - a0) * (0.25 + k * 0.25), rr = fr * (0.45 + (k % 2) * 0.3);
      segs += `<ellipse cx="${(cx + Math.cos(a) * rr).toFixed(1)}" cy="${(cy + Math.sin(a) * rr).toFixed(1)}" rx="${(r * 0.05).toFixed(1)}" ry="${(r * 0.12).toFixed(1)}" transform="rotate(${((a * 180) / Math.PI + 90).toFixed(0)} ${(cx + Math.cos(a) * rr).toFixed(1)} ${(cy + Math.sin(a) * rr).toFixed(1)})" fill="#fff" fill-opacity=".22"/>`;
    }
  }
  return `<defs><radialGradient id="${p}f" cx="${cx}" cy="${cy}" r="${fr}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${flesh[0]}"/><stop offset="1" stop-color="${flesh[1]}"/></radialGradient></defs>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${rind}"/>
    <circle cx="${cx}" cy="${cy}" r="${(r * 0.9).toFixed(2)}" fill="${pith}"/>${segs}
    <circle cx="${cx}" cy="${cy}" r="${(r * 0.08).toFixed(2)}" fill="${pith}"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#B8401F" stroke-opacity=".35" stroke-width="${(r * 0.03).toFixed(2)}"/>`;
}

// A grapefruit slice. viewBox 0 0 120 120.
export function citrusSvg({ standalone = false } = {}) {
  const p = `dz${uid++}`;
  const inner = `${citrusWheel(p, 60, 60, 56)}
    <path d="M24 34 A 46 46 0 0 1 52 16" stroke="#fff" stroke-opacity=".45" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  return standalone ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">${inner}</svg>` : inner;
}

// A stemmed glass with a peach drink over ice, an orange slice and a cherry. viewBox 0 0 130 150.
export function sunriseSvg({ standalone = false } = {}) {
  const p = `dz${uid++}`;
  const bowl = 'M28 40 L102 40 C104 78 90 102 65 104 C40 102 26 78 28 40 Z';
  const ice = [[38, 56, -8], [62, 52, 10], [48, 74, 4], [72, 74, -12]]
    .map(([x, y, a]) => `<rect x="${x}" y="${y}" width="20" height="18" rx="4" transform="rotate(${a} ${x + 10} ${y + 9})" fill="#fff" fill-opacity=".3" stroke="#fff" stroke-opacity=".6" stroke-width="1"/>`).join('');
  const inner = `<defs>
      <linearGradient id="${p}d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE3B3"/><stop offset=".5" stop-color="#FFB36E"/><stop offset="1" stop-color="#F2804A"/></linearGradient>
      <clipPath id="${p}c"><path d="${bowl}"/></clipPath></defs>
    <path d="${bowl}" fill="#fff" fill-opacity=".3"/>
    <g clip-path="url(#${p}c)"><rect x="0" y="50" width="130" height="60" fill="url(#${p}d)"/>${ice}</g>
    <path d="${bowl}" fill="none" stroke="#9AA5B1" stroke-opacity=".8" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M34 50 C34 70 40 86 50 94" stroke="#fff" stroke-opacity=".6" stroke-width="3" fill="none" stroke-linecap="round"/>
    <ellipse cx="65" cy="40" rx="37" ry="4" fill="none" stroke="#9AA5B1" stroke-opacity=".7" stroke-width="1.4"/>
    <path d="M62 104 L62 140 L68 140 L68 104 Z" fill="#fff" fill-opacity=".55" stroke="#9AA5B1" stroke-opacity=".8" stroke-width="1.2"/>
    <ellipse cx="65" cy="143" rx="27" ry="5" fill="#fff" fill-opacity=".55" stroke="#9AA5B1" stroke-opacity=".8" stroke-width="1.4"/>
    <g transform="rotate(-18 34 38)">${citrusWheel(`${p}o`, 34, 38, 20, { rind: '#F7A21B', flesh: ['#FFC24A', '#FF8F1F'], pith: '#FFF0C9', n: 8 })}</g>
    <path d="M62 32 Q 68 12 84 6" stroke="#5E8A2A" stroke-width="2" fill="none" stroke-linecap="round"/>
    <circle cx="60" cy="36" r="9" fill="#D7193F"/><circle cx="57" cy="33" r="2.6" fill="#fff" fill-opacity=".7"/>`;
  return standalone ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 130 150">${inner}</svg>` : inner;
}

