// SpaceMoltニュースのチャンネルアイコン（自作の絵。SpaceMolt のロゴ・ロブスターは使わない。2026-12-03）
//   node spacemolt/channel/make_icon.mjs   → channel/icon_800.png
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
let seed = 20261203; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
let stars = '';
for (let i = 0; i < 150; i++) { const r = rnd() < 0.12 ? 2.6 : 1.3; stars += `<circle cx="${(rnd()*800).toFixed(0)}" cy="${(rnd()*800).toFixed(0)}" r="${r}" fill="#fff" opacity="${(0.25+rnd()*0.6).toFixed(2)}"/>`; }
const C = 400, pol = (r, deg) => [C + r*Math.cos(deg*Math.PI/180), C + r*Math.sin(deg*Math.PI/180)];
let ticks = '';
for (let d = 0; d < 360; d += 10) { const [x1,y1] = pol(d%30?318:306, d), [x2,y2] = pol(330, d); ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#7fe3ff" stroke-width="${d%30?3:5}" opacity="0.8"/>`; }
const [sx, sy] = pol(330, -62), [ex, ey] = pol(330, -22);
const blips = [[250,-140,9],[300,-48,12],[215,150,8],[285,205,10],[190,-75,6]].map(([r,d,s]) => { const [x,y] = pol(r,d); return `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${s*2.4}" fill="#ffd36b" opacity="0.22"/><circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${s}" fill="#ffe9a8"/>`; }).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
<defs>
 <radialGradient id="bg" cx="42%" cy="38%" r="80%"><stop offset="0" stop-color="#3a1466"/><stop offset="0.55" stop-color="#140a33"/><stop offset="1" stop-color="#05040f"/></radialGradient>
 <radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#1b6fa8" stop-opacity="0.55"/><stop offset="1" stop-color="#1b6fa8" stop-opacity="0"/></radialGradient>
 <linearGradient id="sweep" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#5fe0ff" stop-opacity="0"/><stop offset="1" stop-color="#5fe0ff" stop-opacity="0.5"/></linearGradient>
</defs>
<rect width="800" height="800" fill="url(#bg)"/>
${stars}
<circle cx="400" cy="400" r="340" fill="url(#glow)"/>
<path d="M400 400 L${sx.toFixed(1)} ${sy.toFixed(1)} A330 330 0 0 1 ${ex.toFixed(1)} ${ey.toFixed(1)} Z" fill="url(#sweep)"/>
<circle cx="400" cy="400" r="330" fill="none" stroke="#7fe3ff" stroke-width="7"/>
<circle cx="400" cy="400" r="235" fill="none" stroke="#7fe3ff" stroke-width="3" opacity="0.55"/>
<circle cx="400" cy="400" r="140" fill="none" stroke="#7fe3ff" stroke-width="3" opacity="0.4" stroke-dasharray="10 12"/>
<line x1="70" y1="400" x2="730" y2="400" stroke="#7fe3ff" stroke-width="2" opacity="0.3"/>
<line x1="400" y1="70" x2="400" y2="730" stroke="#7fe3ff" stroke-width="2" opacity="0.3"/>
${ticks}
${blips}
<text x="400" y="432" text-anchor="middle" font-family="BIZ UDGothic" font-weight="700" font-size="236" fill="#05040f" stroke="#05040f" stroke-width="26" stroke-linejoin="round" opacity="0.85">観測</text>
<text x="400" y="432" text-anchor="middle" font-family="BIZ UDGothic" font-weight="700" font-size="236" fill="#ffffff">観測</text>
<text x="400" y="560" text-anchor="middle" font-family="BIZ UDGothic" font-weight="700" font-size="92" letter-spacing="14" fill="#05040f" stroke="#05040f" stroke-width="18" stroke-linejoin="round" opacity="0.85">NEWS</text>
<text x="400" y="560" text-anchor="middle" font-family="BIZ UDGothic" font-weight="700" font-size="92" letter-spacing="14" fill="#ffd36b">NEWS</text>
</svg>`;
writeFileSync(join(here, 'icon.svg'), svg);
const png = new Resvg(svg, { font: { fontFiles: ['C:/Windows/Fonts/BIZ-UDGothicB.ttc'], loadSystemFonts: false, defaultFontFamily: 'BIZ UDGothic' } }).render().asPng();
writeFileSync(join(here, 'icon_800.png'), png); console.log('icon_800.png', png.length);
