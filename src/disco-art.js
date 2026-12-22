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
    ['hibiscus', 30, 82, 0.5, 'peach'], ['hibiscus', 34, 154, 0.48, 'pink'], ['hibiscus', 28, 228, 0.5, 'blush'],
    ['hibiscus', 34, 300, 0.48, 'peach'], ['hibiscus', 30, 374, 0.5, 'pink'], ['hibiscus', 34, 448, 0.48, 'peach'],
    ['hibiscus', 30, 522, 0.5, 'pink'], ['hibiscus', 34, 598, 0.46, 'blush'],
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
  CLUSTERS[kind].forEach(([type, x, y, s, extra], i) => {
    // Leaves: [type, x, y, angle, scale]
    if (type === 'leaf') {
      body += leaf(x, y, s, extra, i % 2 ? '#8BC34A' : '#6FA83A');
      return;
    }
    const pal = PALETTES[extra];
    const id = `${p}g${i}`;
    defs += gradient(id, pal);
    body += `<g transform="translate(${x} ${y}) scale(${s})">${type === 'lily' ? lily(id, pal, rand) : hibiscus(id, pal, rand)}</g>`;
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

// A coupe with a pink drink and a lime wheel. viewBox 0 0 120 160.
export function glassSvg({ standalone = false } = {}) {
  const p = `dz${uid++}`;
  let segs = '';
  for (let i = 0; i < 8; i++) {
    const a = (i * 45 * Math.PI) / 180;
    segs += `<path d="M96 24 L${(96 + Math.cos(a) * 11).toFixed(1)} ${(24 + Math.sin(a) * 11).toFixed(1)}" stroke="#F4FBE5" stroke-width="1.2"/>`;
  }
  const inner = `<defs><linearGradient id="${p}d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF8C96"/><stop offset="1" stop-color="#E8506A"/></linearGradient></defs>
    <path d="M10 34 Q 60 104 110 34 Z" fill="#fff" fill-opacity=".35" stroke="#9AA5B1" stroke-opacity=".8" stroke-width="1.5"/>
    <path d="M16 42 Q 60 98 104 42 Z" fill="url(#${p}d)"/>
    <ellipse cx="60" cy="42" rx="44" ry="6" fill="#FFB1B9"/>
    <path d="M20 46 Q 34 66 50 74" stroke="#fff" stroke-opacity=".6" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <ellipse cx="60" cy="34" rx="50" ry="7" fill="none" stroke="#9AA5B1" stroke-opacity=".7" stroke-width="1.5"/>
    <path d="M57 78 L57 142 L63 142 L63 78 Z" fill="#fff" fill-opacity=".55" stroke="#9AA5B1" stroke-opacity=".8" stroke-width="1.2"/>
    <ellipse cx="60" cy="146" rx="30" ry="6" fill="#fff" fill-opacity=".55" stroke="#9AA5B1" stroke-opacity=".8" stroke-width="1.4"/>
    <circle cx="96" cy="24" r="16" fill="#9CCC3C"/><circle cx="96" cy="24" r="13" fill="#D4EC8A"/>${segs}
    <circle cx="96" cy="24" r="16" fill="none" stroke="#5E9A2A" stroke-width="1.6"/>`;
  return standalone ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160">${inner}</svg>` : inner;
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

// A sunrise cocktail: rocks glass, yellow to red, ice, an orange wheel and a cherry. viewBox 0 0 130 150.
export function sunriseSvg({ standalone = false } = {}) {
  const p = `dz${uid++}`;
  const ice = [[40, 70, -8], [66, 64, 10], [52, 90, 4], [78, 92, -12]]
    .map(([x, y, a]) => `<rect x="${x}" y="${y}" width="20" height="18" rx="4" transform="rotate(${a} ${x + 10} ${y + 9})" fill="#fff" fill-opacity=".28" stroke="#fff" stroke-opacity=".55" stroke-width="1"/>`).join('');
  const inner = `<defs>
      <linearGradient id="${p}d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD54A"/><stop offset=".55" stop-color="#FF9A3C"/><stop offset="1" stop-color="#E8384F"/></linearGradient>
      <clipPath id="${p}c"><path d="M30 64 L104 64 L99 138 L35 138 Z"/></clipPath></defs>
    <path d="M26 50 L108 50 L102 142 L32 142 Z" fill="#fff" fill-opacity=".3"/>
    <path d="M30 64 L104 64 L99 138 L35 138 Z" fill="url(#${p}d)"/>
    <g clip-path="url(#${p}c)">${ice}</g>
    <path d="M32 132 L102 132 L102 142 L32 142 Z" fill="#fff" fill-opacity=".35"/>
    <path d="M26 50 L108 50 L102 142 L32 142 Z" fill="none" stroke="#9AA5B1" stroke-opacity=".8" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M36 58 L40 128" stroke="#fff" stroke-opacity=".6" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="67" cy="50" rx="41" ry="4" fill="none" stroke="#9AA5B1" stroke-opacity=".7" stroke-width="1.4"/>
    <g transform="rotate(-18 34 46)">${citrusWheel(`${p}o`, 34, 46, 22, { rind: '#F7A21B', flesh: ['#FFC24A', '#FF8F1F'], pith: '#FFF0C9', n: 8 })}</g>
    <path d="M60 40 Q 66 18 82 10" stroke="#5E8A2A" stroke-width="2" fill="none" stroke-linecap="round"/>
    <circle cx="58" cy="44" r="9" fill="#D7193F"/><circle cx="55" cy="41" r="2.6" fill="#fff" fill-opacity=".7"/>`;
  return standalone ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 130 150">${inner}</svg>` : inner;
}

// Three cocktails side by side: the sunrise rocks glass in front, a tall creamy glass with a straw
// behind it, and the coupe with a paper umbrella. viewBox 0 0 310 200.
export function drinksSvg({ standalone = false } = {}) {
  const p = `dz${uid++}`;
  const stripes = [0, 1, 2, 3].map((i) => {
    const a = -150 + i * 40, b = a + 20, r = 34, cx = 250, cy = 42;
    const P = (d) => `${(cx + Math.cos((d * Math.PI) / 180) * r).toFixed(1)} ${(cy + Math.sin((d * Math.PI) / 180) * r).toFixed(1)}`;
    return `<path d="M${cx} ${cy} L${P(a)} A${r} ${r} 0 0 1 ${P(b)} Z" fill="#FFF3F7" fill-opacity=".85"/>`;
  }).join('');
  const inner = `<defs><linearGradient id="${p}t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF6DC"/><stop offset="1" stop-color="#FFD98A"/></linearGradient></defs>
    <path d="M156 4 L178 64" stroke="#FF5FA8" stroke-width="5" stroke-linecap="round"/>
    <path d="M110 44 L176 44 L171 198 L115 198 Z" fill="#fff" fill-opacity=".3"/>
    <path d="M114 62 L172 62 L168 192 L118 192 Z" fill="url(#${p}t)"/>
    <path d="M110 44 L176 44 L171 198 L115 198 Z" fill="none" stroke="#9AA5B1" stroke-opacity=".8" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M120 54 L124 186" stroke="#fff" stroke-opacity=".6" stroke-width="3" stroke-linecap="round"/>
    <circle cx="132" cy="56" r="9" fill="#D7193F"/><circle cx="129" cy="53" r="2.6" fill="#fff" fill-opacity=".7"/>
    <svg x="0" y="50" width="130" height="150" viewBox="0 0 130 150">${sunriseSvg()}</svg>
    <path d="M226 96 L254 30" stroke="#C9A15E" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M216 42 A34 34 0 0 1 284 42 Z" fill="#FF5FA8"/>${stripes}
    <path d="M216 42 A34 34 0 0 1 284 42" fill="none" stroke="#C2185B" stroke-opacity=".5" stroke-width="1.2"/>
    <svg x="176" y="27" width="130" height="173" viewBox="0 0 120 160">${glassSvg()}</svg>`;
  return standalone ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 310 200">${inner}</svg>` : inner;
}

// A pile of citrus slices: two pink grapefruit wheels and two orange wheels. viewBox 0 0 220 200.
export function citrusPileSvg({ standalone = false } = {}) {
  const p = `dz${uid++}`;
  const pink = { rind: '#F26B3A', flesh: ['#FFA3A3', '#EE4D6B'], pith: '#FFE6CF', n: 12 };
  const orange = { rind: '#F7A21B', flesh: ['#FFC24A', '#FF8F1F'], pith: '#FFF0C9', n: 10 };
  const shine = (cx, cy, r) => `<path d="M${cx - r * 0.62} ${cy - r * 0.42} A${r * 0.8} ${r * 0.8} 0 0 1 ${cx - r * 0.1} ${cy - r * 0.78}" stroke="#fff" stroke-opacity=".45" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  const inner = `${citrusWheel(`${p}a`, 176, 112, 42, pink)}
    ${citrusWheel(`${p}b`, 140, 60, 56, pink)}${shine(140, 60, 56)}
    ${citrusWheel(`${p}c`, 150, 158, 40, orange)}
    ${citrusWheel(`${p}d`, 70, 146, 50, orange)}${shine(70, 146, 50)}`;
  return standalone ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 200">${inner}</svg>` : inner;
}
