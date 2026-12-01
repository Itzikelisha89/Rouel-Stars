'use strict';
// "יד ימין, יד שמאל" – מנוע הסרט. הכל דטרמיניסטי לפי זמן: window.renderAt(t)
const TL = window.TL, M = TL.marks;
const NS = 'http://www.w3.org/2000/svg';
const SC = {}; TL.scenes.forEach((s, i) => { s.i = i; s.end = s.start + s.dur; SC[s.id] = s; });
const LINES = []; TL.scenes.forEach((s) => s.lines.forEach((l) => LINES.push(l)));

// ---------- עזרים ----------
function el(tag, a, p) { const e = document.createElementNS(NS, tag); for (const k in a || {}) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; }
function div(cls, p, html, css) { const d = document.createElement('div'); if (cls) d.className = cls; if (html != null) d.innerHTML = html; if (css) Object.assign(d.style, css); p.appendChild(d); return d; }
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ramp = (t, a, b) => clamp((t - a) / (b - a));
const eio = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const eo = (k) => 1 - Math.pow(1 - k, 3);
const eback = (k) => { const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
const win = (t, a, b, fi = 0.4, fo = 0.4) => Math.min(ramp(t, a, a + fi), 1 - ramp(t, b - fo, b));
const rng = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const css = (e, o) => Object.assign(e.style, o);
const op = (e, v) => { e.style.opacity = v; e.style.visibility = v <= 0.001 ? 'hidden' : 'visible'; };
const pad = (n) => String(n).padStart(2, '0');
const INK = '#06080b';

function talk(t, who) { // תנועת דיבור לפי תזמון המילים
  let v = 0;
  for (const l of LINES) {
    if (l.who !== who || t < l.start - 0.05 || t > l.start + l.dur + 0.1) continue;
    v = Math.max(v, 0.15);
    for (const w of l.words) { const d = t - w[1]; if (d >= 0 && d < 0.32) v = Math.max(v, Math.sin((d / 0.32) * Math.PI)); }
  }
  return v;
}

// ---------- defs גלובליים ----------
const stage = document.getElementById('stage');
const defsSvg = el('svg', { width: 0, height: 0, style: 'position:absolute' }, stage);
defsSvg.innerHTML = `<defs>
  <linearGradient id="skyDawn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d1b2e"/><stop offset=".45" stop-color="#34445e"/><stop offset=".72" stop-color="#c0704a"/><stop offset=".86" stop-color="#f2a65e"/><stop offset="1" stop-color="#ffd59a"/></linearGradient>
  <linearGradient id="skyDay" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3f6f96"/><stop offset=".6" stop-color="#a9c3cf"/><stop offset="1" stop-color="#f1d7a6"/></linearGradient>
  <radialGradient id="sun"><stop offset="0" stop-color="#fff6dc"/><stop offset=".12" stop-color="#ffe0a0"/><stop offset=".35" stop-color="rgba(255,170,90,.45)"/><stop offset="1" stop-color="rgba(255,140,60,0)"/></radialGradient>
  <linearGradient id="room" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a4128"/><stop offset=".5" stop-color="#d9a35c"/><stop offset="1" stop-color="#8a6234"/></linearGradient>
  <radialGradient id="lamp" cx=".5" cy=".1" r=".9"><stop offset="0" stop-color="rgba(255,230,170,.9)"/><stop offset="1" stop-color="rgba(255,200,120,0)"/></radialGradient>
  <linearGradient id="wall" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b2d2c"/><stop offset=".5" stop-color="#3b3a36"/><stop offset="1" stop-color="#1b1c1c"/></linearGradient>
  <radialGradient id="glowG"><stop offset="0" stop-color="rgba(90,255,160,.55)"/><stop offset="1" stop-color="rgba(90,255,160,0)"/></radialGradient>
  <radialGradient id="glowR"><stop offset="0" stop-color="rgba(255,60,50,.6)"/><stop offset="1" stop-color="rgba(255,60,50,0)"/></radialGradient>
  <radialGradient id="glowW"><stop offset="0" stop-color="rgba(255,220,160,.5)"/><stop offset="1" stop-color="rgba(255,220,160,0)"/></radialGradient>
  <radialGradient id="dark" cx=".5" cy=".45" r=".75"><stop offset="0" stop-color="#16202b"/><stop offset="1" stop-color="#040608"/></radialGradient>
  <linearGradient id="road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2a2a"/><stop offset="1" stop-color="#161616"/></linearGradient>
  <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9fb8c6"/><stop offset=".45" stop-color="#3d5361"/><stop offset="1" stop-color="#1c2a33"/></linearGradient>
  <filter id="rimL" x="-20%" y="-10%" width="140%" height="120%"><feOffset in="SourceAlpha" dx="3" result="o"/><feComposite in="SourceAlpha" in2="o" operator="out" result="e"/><feFlood flood-color="#ffc283"/><feComposite in2="e" operator="in" result="r"/><feGaussianBlur in="r" stdDeviation="0.7" result="b"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="b"/></feMerge></filter>
  <filter id="rimR" x="-20%" y="-10%" width="140%" height="120%"><feOffset in="SourceAlpha" dx="-3" result="o"/><feComposite in="SourceAlpha" in2="o" operator="out" result="e"/><feFlood flood-color="#ffd59a"/><feComposite in2="e" operator="in" result="r"/><feGaussianBlur in="r" stdDeviation="0.7" result="b"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="b"/></feMerge></filter>
  <filter id="soft"><feGaussianBlur stdDeviation="3"/></filter>
  <filter id="soft8"><feGaussianBlur stdDeviation="8"/></filter>
</defs>`;

// ---------- אייקונים ----------
const ICON = {
  gun: '<path d="M4,30 L18,24 L22,18 L70,18 L72,14 L96,14 L96,20 L120,20 L120,24 L96,24 L92,30 L60,30 L56,46 L46,46 L48,30 L30,30 L14,44 L4,40 Z" fill="currentColor"/>',
  helm: '<path d="M14,52 Q12,10 60,10 Q108,10 106,52 L114,56 L6,56 Z" fill="currentColor"/>',
  vest: '<path d="M30,6 L48,6 Q60,18 72,6 L90,6 L98,22 L98,60 L22,60 L22,22 Z" fill="currentColor"/><rect x="34" y="34" width="16" height="14" rx="2" fill="rgba(0,0,0,.35)"/><rect x="54" y="34" width="16" height="14" rx="2" fill="rgba(0,0,0,.35)"/><rect x="74" y="34" width="12" height="14" rx="2" fill="rgba(0,0,0,.35)"/>',
  doc: '<path d="M20,4 L80,4 L100,24 L100,116 L20,116 Z" fill="#efe9dc"/><path d="M80,4 L80,24 L100,24" fill="#cfc6b3"/><g stroke="#9c9381" stroke-width="4"><line x1="34" y1="44" x2="86" y2="44"/><line x1="34" y1="58" x2="86" y2="58"/><line x1="34" y1="72" x2="72" y2="72"/><line x1="34" y1="86" x2="80" y2="86"/></g><circle cx="76" cy="100" r="11" fill="none" stroke="#b33" stroke-width="3"/>',
  server: '<rect x="8" y="6" width="84" height="24" rx="4" fill="currentColor"/><rect x="8" y="36" width="84" height="24" rx="4" fill="currentColor"/><circle cx="20" cy="18" r="4" fill="#0b0f13"/><circle cx="20" cy="48" r="4" fill="#0b0f13"/>',
};
const icon = (k, w, h, vb, color) => `<svg viewBox="${vb}" width="${w}" height="${h}" style="color:${color};display:block">${ICON[k]}</svg>`;

// ---------- דמות (שלד מפרקים) ----------
function Char(parent, o = {}) {
  const root = el('g', {}, parent), flip = el('g', {}, root), body = el('g', { filter: o.filter || 'url(#rimL)' }, flip);
  const back = '#040507';
  const limb = (p, fill, len1, len2, w1, w2, isLeg) => {
    const a = el('g', {}, p), up = el('g', {}, a);
    el('rect', { x: -w1 / 2, y: -6, width: w1, height: len1 + 10, rx: w1 / 2, fill }, up);
    const lo = el('g', {}, up);
    el('rect', { x: -w2 / 2, y: -4, width: w2, height: len2 + 6, rx: w2 / 2, fill }, lo);
    if (isLeg) el('path', { d: `M${-w2 / 2 - 2},${len2 - 10} L${-w2 / 2 - 2},${len2 + 6} L32,${len2 + 6} Q31,${len2 - 6} 16,${len2 - 10} Z`, fill }, lo);
    else el('circle', { cx: 0, cy: len2 + 4, r: 9, fill }, lo);
    return { a, up, lo, len1 };
  };
  const legB = limb(body, back, 92, 90, 34, 28, true), armB = limb(body, back, 76, 70, 24, 20, false);
  const torso = el('g', {}, body);
  el('path', { d: 'M-27,-176 Q-35,-250 -31,-318 Q-10,-348 22,-338 Q40,-300 35,-250 Q32,-210 29,-176 Z', fill: INK }, torso);
  const vest = el('path', { d: 'M-38,-194 Q-45,-262 -38,-324 Q-8,-352 30,-342 Q48,-300 44,-250 L40,-194 Z', fill: '#0b0e0b', opacity: 0 }, torso);
  const gun = el('g', { opacity: 0 }, torso);
  el('path', { d: 'M-52,-190 L-44,-200 L38,-334 L45,-344 L51,-340 L45,-330 L-38,-188 Z M-16,-246 l15,9 l-9,24 l-11,-7 Z', fill: INK }, gun);
  el('rect', { x: -9, y: -354, width: 19, height: 34, fill: INK }, body);
  const head = el('g', {}, body);
  el('circle', { cx: 2, cy: -373, r: 25, fill: INK }, head);
  el('path', { d: 'M22,-381 L31,-369 L22,-363 Z', fill: INK }, head);
  if (o.bun) el('circle', { cx: -21, cy: -366, r: 11, fill: INK }, head);
  const beret = el('path', { d: 'M-26,-381 Q-23,-405 4,-405 Q31,-403 33,-389 Q12,-384 -26,-381 Z', fill: o.beret || INK }, head);
  if (o.cap) beret.setAttribute('d', 'M-25,-384 Q-22,-404 4,-404 Q28,-402 28,-386 L48,-383 L46,-379 L-25,-379 Z');
  const helm = el('path', { d: 'M-28,-364 Q-30,-407 3,-407 Q34,-405 32,-368 L37,-364 L-31,-362 Z', fill: '#0c100c', opacity: 0 }, head);
  const legF = limb(body, INK, 92, 90, 34, 28, true), armF = limb(body, INK, 76, 70, 24, 20, false);
  const setLimb = (L, x, y, a, b, leg) => {
    L.a.setAttribute('transform', `translate(${x},${y})`);
    L.up.setAttribute('transform', `rotate(${-a})`);
    L.lo.setAttribute('transform', `translate(0,${L.len1}) rotate(${leg ? b : -b})`);
  };
  return {
    root,
    set(p) {
      const ph = p.walk;
      let lf = p.legF || [0, 0], lb = p.legB || [0, 0], af = p.armF || [-4, 8], ab = p.armB || [4, 8], bob = 0;
      if (ph != null) {
        const s = Math.sin(ph), amp = p.stride || 1;
        lf = [26 * s * amp, (8 + 34 * clamp(Math.cos(ph))) * amp]; lb = [-26 * s * amp, (8 + 34 * clamp(-Math.cos(ph))) * amp];
        af = [-24 * s * amp, 18]; ab = [24 * s * amp, 18]; bob = -6 * Math.abs(Math.cos(ph)) * amp;
      }
      if (p.armF) af = p.armF; if (p.armB) ab = p.armB;
      setLimb(legB, -3, -186, lb[0], lb[1], true); setLimb(legF, 3, -186, lf[0], lf[1], true);
      setLimb(armB, -2, -318, ab[0], ab[1], false); setLimb(armF, 4, -318, af[0], af[1], false);
      torso.setAttribute('transform', `rotate(${-(p.lean || 0)} 0 -186)`);
      head.setAttribute('transform', `rotate(${p.nod || 0} 2 -350)`);
      op(vest, p.vest ? 1 : 0); gun.setAttribute('opacity', p.gun ? 1 : 0);
      helm.setAttribute('opacity', p.helm ? 1 : 0); beret.setAttribute('opacity', p.helm ? 0 : 1);
      root.setAttribute('transform', `translate(${p.x},${(p.y || 0) + bob * (p.s || 1)}) scale(${p.s || 1})`);
      flip.setAttribute('transform', `scale(${p.face || 1},1)`);
      root.setAttribute('opacity', p.o == null ? 1 : p.o);
    },
  };
}
// דמות מדברת: ראש מהנהן וידיים מחוות
function talkPose(t, who, base, gesture = 1) {
  const v = talk(t, who);
  return Object.assign({}, base, { nod: (base.nod || 0) + v * 6 - 2, armF: [lerp(-4, 38, v * gesture), lerp(8, 70, v * gesture)] });
}
const walkX = (t, t0, t1, x0, x1) => { const k = ramp(t, t0, t1); return { x: lerp(x0, x1, k), walk: k > 0 && k < 1 ? (t - t0) * 9 : null }; };

// ---------- תפאורה: בסיס בזריחה ----------
function hills(p, base, amps, seed, fill, w = 2600) {
  let d = `M-400,1200 L-400,${base}`; const r = rng(seed); const ph = [r() * 6, r() * 6, r() * 6];
  for (let x = -400; x <= w; x += 20) {
    const y = base - amps[0] * Math.sin(x / 410 + ph[0]) - amps[1] * Math.sin(x / 157 + ph[1]) - amps[2] * Math.sin(x / 61 + ph[2]);
    d += ` L${x},${y.toFixed(1)}`;
  }
  return el('path', { d: d + ` L${w},1200 Z`, fill }, p);
}
function BaseSet(svg) {
  const L = {};
  el('rect', { x: -500, y: -200, width: 3000, height: 1500, fill: 'url(#skyDawn)' }, svg);
  L.sun = el('g', {}, svg); el('circle', { cx: 0, cy: 0, r: 520, fill: 'url(#sun)' }, L.sun); el('circle', { cx: 0, cy: 0, r: 46, fill: '#fff4d8' }, L.sun);
  L.far = el('g', {}, svg); hills(L.far, 760, [40, 22, 6], 3, '#3d3f5c'); hills(L.far, 800, [30, 14, 5], 9, '#2b2c41');
  L.mid = el('g', {}, svg); hills(L.mid, 850, [26, 12, 6], 17, '#191a26');
  // מבני הבסיס
  const b = el('g', {}, L.mid);
  [[60, 300, 120], [400, 260, 100], [1180, 340, 110], [1560, 240, 95]].forEach(([x, w, h]) => {
    el('rect', { x, y: 880 - h, width: w, height: h + 40, fill: '#0f1017' }, b);
    el('path', { d: `M${x - 12},${880 - h} L${x + w / 2},${880 - h - 34} L${x + w + 12},${880 - h} Z`, fill: '#0f1017' }, b);
    for (let i = 0; i < Math.floor(w / 60); i++) el('rect', { x: x + 22 + i * 60, y: 880 - h + 30, width: 24, height: 16, fill: i % 3 === 1 ? '#f2b56b' : '#1c1d26' }, b);
  });
  L.near = el('g', {}, svg);
  // מגדל שמירה
  const tw = el('g', { transform: 'translate(1640,0)' }, L.near);
  el('path', { d: 'M-50,960 L-26,640 L-18,640 L-38,960 Z M50,960 L26,640 L18,640 L38,960 Z M-40,860 L40,780 M40,860 L-40,780', fill: INK, stroke: INK, 'stroke-width': 6 }, tw);
  el('rect', { x: -58, y: 560, width: 116, height: 86, fill: INK }, tw); el('rect', { x: -44, y: 578, width: 88, height: 26, fill: '#e9a560', opacity: 0.9 }, tw);
  el('path', { d: 'M-74,562 L0,520 L74,562 Z', fill: INK }, tw);
  L.flagG = el('g', { transform: 'translate(520,0)' }, L.near);
  el('rect', { x: -4, y: 520, width: 8, height: 440, fill: INK }, L.flagG);
  L.flag = el('path', { fill: '#e8e6df' }, L.flagG); L.stripe1 = el('path', { fill: '#2453a8' }, L.flagG); L.stripe2 = el('path', { fill: '#2453a8' }, L.flagG);
  L.antenna = el('g', { transform: 'translate(260,0)' }, L.near);
  el('path', { d: 'M-24,960 L0,520 L24,960 Z M-14,800 L14,800 M-9,680 L9,680', fill: 'none', stroke: INK, 'stroke-width': 5 }, L.antenna);
  L.blink = el('circle', { cx: 0, cy: 516, r: 7, fill: '#ff2a2a' }, L.antenna);
  // גדר
  const f = el('g', {}, L.near);
  for (let x = -300; x < 2400; x += 70) el('rect', { x, y: 880, width: 7, height: 90, fill: INK }, f);
  [892, 914, 936].forEach((y) => el('line', { x1: -300, y1: y, x2: 2400, y2: y, stroke: INK, 'stroke-width': 2 }, f));
  let z = 'M-300,880'; for (let x = -300; x < 2400; x += 14) z += ` L${x + 7},${x % 28 ? 866 : 874} L${x + 14},880`;
  el('path', { d: z, fill: 'none', stroke: INK, 'stroke-width': 2 }, f);
  L.ground = el('rect', { x: -500, y: 950, width: 3000, height: 400, fill: '#07080b' }, svg);
  L.update = (t, cam) => {
    L.blink.setAttribute('opacity', Math.sin(t * 4) > 0.2 ? 1 : 0.15);
    let a = '', s1 = '', s2 = ''; const W = 150, H = 104;
    const wave = (x, y) => [x, y + Math.sin(t * 5 - x / 26) * 7 * (x / W)];
    const quad = (y0, y1) => { const pts = []; for (let x = 0; x <= W; x += 10) pts.push(wave(x, y0)); for (let x = W; x >= 0; x -= 10) pts.push(wave(x, y1)); return 'M' + pts.map((p) => p[0].toFixed(1) + ',' + (522 + p[1]).toFixed(1)).join(' L') + ' Z'; };
    L.flag.setAttribute('d', quad(0, H)); L.stripe1.setAttribute('d', quad(12, 26)); L.stripe2.setAttribute('d', quad(H - 26, H - 12));
    const px = cam.x || 0;
    L.sun.setAttribute('transform', `translate(${430 - px * 0.05},${790 - cam.sunRise})`);
    L.far.setAttribute('transform', `translate(${-px * 0.15},0)`); L.mid.setAttribute('transform', `translate(${-px * 0.4},0)`);
    L.near.setAttribute('transform', `translate(${-px * 0.8},0)`);
  };
  return L;
}

// ---------- תפאורה: נשקייה ----------
function Armory(svg) {
  const A = {};
  el('rect', { x: 0, y: 0, width: 1920, height: 1080, fill: '#0a0b0c' }, svg);
  const room = el('g', {}, svg);
  el('rect', { x: 880, y: 250, width: 720, height: 520, fill: 'url(#room)' }, room);
  el('rect', { x: 880, y: 250, width: 720, height: 520, fill: 'url(#lamp)' }, room);
  // מדפי נשק
  A.rack = el('g', {}, room);
  for (let i = 0; i < 14; i++) el('path', { transform: `translate(${925 + i * 48},476) scale(1.05)`, fill: '#22170d',
    d: 'M-7,0 L9,0 L11,-42 L6,-62 L15,-72 L15,-84 L6,-88 L5,-150 L2,-150 L2,-176 L-1,-176 L-1,-150 L-4,-150 L-5,-92 L-15,-80 L-10,-58 Z' }, A.rack);
  el('rect', { x: 900, y: 300, width: 680, height: 8, fill: '#3a2814' }, A.rack);
  el('rect', { x: 900, y: 480, width: 680, height: 12, fill: '#3a2814' }, room);
  for (let i = 0; i < 7; i++) { const g = el('g', { transform: `translate(${920 + i * 92},430) scale(.62)` }, room); g.innerHTML = ICON.helm.replace('currentColor', '#24301f'); }
  el('rect', { x: 900, y: 610, width: 680, height: 12, fill: '#3a2814' }, room);
  for (let i = 0; i < 6; i++) { const g = el('g', { transform: `translate(${920 + i * 108},530) scale(.8)` }, room); g.innerHTML = ICON.vest.replace('currentColor', '#2a3324'); }
  A.hl = el('rect', { x: 896, y: 290, width: 690, height: 340, fill: 'none', stroke: '#ffd36b', 'stroke-width': 6, rx: 8, opacity: 0 }, room);
  A.clerkLayer = el('g', {}, svg);
  // קיר עם חלון
  el('path', { d: 'M0,0 H1920 V1080 H0 Z M900,280 V760 H1580 V280 Z', fill: 'url(#wall)', 'fill-rule': 'evenodd' }, svg);
  el('rect', { x: 0, y: 0, width: 1920, height: 1080, fill: 'url(#glowW)', opacity: 0.25 }, svg);
  for (let x = 930; x < 1580; x += 46) el('rect', { x, y: 280, width: 8, height: 400, fill: '#151617' }, svg);
  el('rect', { x: 900, y: 676, width: 680, height: 8, fill: '#151617' }, svg);
  el('rect', { x: 870, y: 754, width: 740, height: 30, fill: '#4a4842' }, svg); // דלפק
  el('rect', { x: 870, y: 784, width: 740, height: 8, fill: '#1a1a18' }, svg);
  el('rect', { x: 1040, y: 160, width: 400, height: 84, rx: 6, fill: '#1f3b2a', stroke: '#c9d3c4', 'stroke-width': 3 }, svg);
  const tx = el('text', { x: 1240, y: 218, 'text-anchor': 'middle', direction: 'rtl', 'font-family': 'Heebo', 'font-weight': 700, 'font-size': 50, fill: '#eef2ea' }, svg); tx.textContent = 'נשקייה';
  // אור שנשפך על הרצפה
  el('path', { d: 'M880,792 L1610,792 L1900,1080 L560,1080 Z', fill: 'rgba(255,200,120,.10)' }, svg);
  A.fg = el('g', {}, svg);
  A.clerk = Char(A.clerkLayer, { bun: true, filter: 'url(#rimR)' });
  return A;
}
function clerkTag(c) { c.tagK = lbl(c.ov, 'מור שבת<small>נשקית</small>', 1130, 300, 'tag', { borderRightColor: '#9fd3c7' }); }
function showClerkTag(t, c, s) { op(c.tagK, ramp(t, s.start + 0.6, s.start + 1.1) * (1 - ramp(t, s.end - 0.5, s.end)));
}

// ---------- מפת ישראל (קווי מתאר סכמטיים) ----------
const ISR = [[35.10, 33.09], [35.21, 33.10], [35.36, 33.06], [35.50, 33.09], [35.57, 33.28], [35.63, 33.25], [35.82, 33.33], [35.89, 33.19], [35.87, 32.95], [35.80, 32.74], [35.64, 32.69], [35.57, 32.64], [35.55, 32.39], [35.51, 32.10], [35.55, 31.76], [35.47, 31.49], [35.41, 31.16], [35.45, 30.95], [35.34, 30.62], [35.17, 30.15], [35.07, 29.72], [34.96, 29.55], [34.90, 29.49], [34.74, 29.99], [34.55, 30.41], [34.40, 30.80], [34.27, 31.22], [34.22, 31.32], [34.48, 31.59], [34.66, 31.82], [34.75, 32.06], [34.85, 32.35], [34.92, 32.70], [34.96, 32.83], [35.02, 32.82], [35.07, 32.92]];
function MapLayer(p, K, cLon, cLat) {
  const pr = (lon, lat) => [960 + (lon - cLon) * K * 0.845, 540 - (lat - cLat) * K];
  const g = el('g', {}, p);
  for (let i = -30; i <= 30; i++) { el('line', { x1: i * 80, y1: -2000, x2: i * 80, y2: 3000, stroke: 'rgba(120,170,190,.07)', 'stroke-width': 1 }, g); el('line', { x1: -2000, y1: i * 80, x2: 4000, y2: i * 80, stroke: 'rgba(120,170,190,.07)', 'stroke-width': 1 }, g); }
  const d = 'M' + ISR.map(([a, b]) => pr(a, b).map((v) => v.toFixed(1)).join(',')).join(' L') + ' Z';
  el('path', { d, fill: 'rgba(40,70,60,.20)', stroke: 'rgba(255,255,255,.08)', 'stroke-width': 16, 'stroke-linejoin': 'round' }, g);
  el('path', { d, fill: 'rgba(52,86,70,.55)', stroke: '#9fc7b0', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, g);
  return { g, pr, d };
}
function inPoly(x, y, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }

// ---------- מסגרת סצנה ----------
const SCN = {};
function scene(id, init, render) {
  const root = div('scene', stage); root.dataset.id = id;
  const svg = el('svg', { viewBox: '0 0 1920 1080' }, root);
  const ctx = { root, svg, ov: div('ov', root, null, { inset: 0 }) };
  init(ctx); SCN[id] = { ctx, render, s: SC[id] };
}
const lbl = (p, html, x, y, cls, st) => div('ov ' + (cls || ''), p, html, Object.assign({ left: x + 'px', top: y + 'px' }, st || {}));
function place(e, x, y, o, s = 1, extra = '') { css(e, { transform: `translate(${x}px,${y}px) scale(${s}) ${extra}` }); op(e, o); }

// ===== 1. פתיחה =====
scene('title', (c) => {
  c.svg.style.background = '#000';
  const r = rng(7); c.dust = [];
  for (let i = 0; i < 90; i++) c.dust.push({ e: el('circle', { r: 1 + r() * 2.6, fill: '#ffd9a0' }, c.svg), x: r() * 1920, y: r() * 1080, v: 8 + r() * 26, p: r() * 6 });
  c.words = ['צבא אחד.', 'מדים אחידים.', 'דגל אחד.'].map((w) => div('ov serif', c.ov, w, { left: '0', width: '1920px', top: '450px', textAlign: 'center', fontSize: '96px', fontWeight: 400, letterSpacing: '6px' }));
  c.but = div('ov serif', c.ov, 'אבל לפעמים...', { left: 0, width: '1920px', top: '470px', textAlign: 'center', fontSize: '64px', fontStyle: 'italic', color: '#cfc6b4' });
  c.title = div('ov', c.ov, `<div style="display:flex;align-items:center;justify-content:center;gap:56px">
      <span class="serif" style="font-size:150px;font-weight:900">יד ימין</span>
      <span style="width:4px;height:170px;background:linear-gradient(#0000,#d9b36c,#0000)"></span>
      <span class="serif" style="font-size:150px;font-weight:900">יד שמאל</span></div>
    <div class="hud" style="text-align:center;font-size:32px;margin-top:26px;letter-spacing:12px;color:#d9b36c">סרט קצר על בירוקרטיה בצבא</div>`, { left: 0, width: '1920px', top: '380px' });
}, (t, c, s) => {
  c.dust.forEach((d) => { d.e.setAttribute('cx', (d.x + Math.sin(t * 0.3 + d.p) * 30) % 1920); d.e.setAttribute('cy', (d.y - t * d.v + 2000) % 1080); d.e.setAttribute('opacity', (0.25 + 0.35 * Math.sin(t * 1.3 + d.p * 3)) * ramp(t, 0.5, 3)); });
  const w0 = s.lines[0].words, ts = [w0[0][1], w0[2][1], w0[4][1]], end0 = s.lines[0].start + s.lines[0].dur + 0.3;
  c.words.forEach((e, i) => {
    const a = ramp(t, ts[i] - 0.1, ts[i] + 0.6) * (1 - ramp(t, (ts[i + 1] || end0) - 0.15, (ts[i + 1] || end0) + 0.15));
    place(e, 0, (1 - eo(ramp(t, ts[i] - 0.1, ts[i] + 0.8))) * 20, a, 1);
    e.style.letterSpacing = lerp(18, 6, eo(ramp(t, ts[i], ts[i] + 1.4))) + 'px';
  });
  const l1 = s.lines[1].start;
  place(c.but, 0, 0, win(t, l1 - 0.1, M.titleCard - 0.2, 0.5, 0.4));
  const k = ramp(t, M.titleCard, M.titleCard + 1.6);
  place(c.title, 0, 0, eo(k) * (1 - ramp(t, s.end - 1.0, s.end - 0.2)), lerp(1.08, 1, eo(k)));
}, 'nosubs');
SCN.title.nosubs = true;

// ===== 2. הבסיס =====
scene('base', (c) => {
  c.set = BaseSet(c.svg);
  c.hud = lbl(c.ov, '', 1220, 170, 'hud', { width: '600px', textAlign: 'right' });
  c.lines = ['בסיס חטיבת גולני · גזרה צפונית', '06:30', 'N 33°02′  E 35°27′'];
}, (t, c, s) => {
  const lt = t - s.start, k = lt / s.dur;
  c.svg.setAttribute('viewBox', `${lerp(0, 120, eio(k))} ${lerp(0, 60, eio(k))} ${lerp(1920, 1680, eio(k))} ${lerp(1080, 945, eio(k))}`);
  c.set.update(t, { x: lerp(-60, 60, k), sunRise: 40 + lt * 6 });
  const n = Math.floor((t - M.hud) * 26); let acc = 0;
  c.hud.innerHTML = c.lines.map((l, i) => { const sub = l.slice(0, clamp(n - acc, 0, l.length)); acc += l.length + 4; return `<div style="font-size:${i === 1 ? 64 : 30}px;font-weight:${i === 1 ? 700 : 300};${i === 1 ? 'letter-spacing:6px;' : ''}height:${i === 1 ? 80 : 44}px;direction:${i ? 'ltr' : 'rtl'};text-align:right">${sub}</div>`; }).join('');
  op(c.hud, 1 - ramp(t, s.end - 0.6, s.end));
});

// ===== 3. שני חברים נפגשים =====
function closeSet(c) {
  const bg = el('g', {}, c.svg); c.set = BaseSet(bg); c.bg = bg;
  c.chars = el('g', {}, c.svg);
  el('rect', { x: -100, y: 950, width: 2200, height: 200, fill: '#050608' }, c.svg);
}
const OMRI = { beret: '#7a5530' }, ITAY = { beret: '#7d3ba3' };
scene('meet', (c) => {
  closeSet(c);
  c.omri = Char(c.chars, OMRI); c.itay = Char(c.chars, ITAY);
  c.tagO = lbl(c.ov, 'רז גרבי<small>לוחם · גולני</small>', 0, 0, 'tag', { borderRightColor: '#c9924f' });
  c.tagV = lbl(c.ov, 'אוהד חשטא<small>לוחם · גבעתי</small>', 0, 0, 'tag', { borderRightColor: '#a35ad1' });
}, (t, c, s) => {
  const lt = t - s.start;
  c.bg.setAttribute('transform', `translate(960,560) scale(${1.35 + lt * 0.006}) translate(-960,-600)`);
  c.set.update(t, { x: 40 + lt * 3, sunRise: 110 + lt * 3 });
  const S = s.start, sc = 1.32, Y = 975;
  const hug = ramp(t, M.m_hug, M.m_hug + 0.5) * (1 - ramp(t, M.m_hug + 1.8, M.m_hug + 2.3));
  const o = walkX(t, S, M.m_meet, 120, 790), v = walkX(t, S + 0.15, M.m_meet, 1800, 1130);
  o.x += hug * 70; v.x -= hug * 70;
  let po = talkPose(t, 'G', { x: o.x, y: Y, s: sc, walk: o.walk, face: 1 });
  let pv = talkPose(t, 'V', { x: v.x, y: Y, s: sc, walk: v.walk, face: -1 });
  if (hug > 0) { po.armF = [lerp(po.armF[0], 80, hug), lerp(po.armF[1], 40, hug)]; pv.armF = [lerp(pv.armF[0], 80, hug), lerp(pv.armF[1], 40, hug)]; po.lean = pv.lean = hug * 6; }
  c.omri.set(po); c.itay.set(pv);
  const tagIn = (t0) => ramp(t, t0, t0 + 0.6) * (1 - ramp(t, s.end - 0.5, s.end));
  place(c.tagO, o.x - 190, 300, tagIn(s.lines[0].start - 0.2)); place(c.tagV, v.x - 120, 300, tagIn(s.lines[1].start - 0.3));
});

// ===== 4. המפקד =====
scene('order', (c) => {
  closeSet(c);
  c.omri = Char(c.chars, OMRI); c.itay = Char(c.chars, ITAY); c.cmd = Char(c.chars, { beret: '#6b4a2b' });
  c.tagC = lbl(c.ov, 'איציק אלישע<small>המפקד</small>', 0, 0, 'tag', { borderRightColor: '#e8d39a' });
  c.items = [['gun', 'נשק', '0 0 124 50'], ['helm', 'קסדה', '0 0 120 60'], ['vest', 'שכפ״ץ', '0 0 120 64']].map(([k, n, vb], i) =>
    lbl(c.ov, `<div class="card" style="width:230px;text-align:center;padding:22px 10px">${icon(k, 150, 64, vb, '#e9e3d6').replace('display:block', 'display:block;margin:0 auto')}<div style="font-size:34px;font-weight:700;margin-top:12px">${n}</div></div>`, 120 + i * 260, 170));
  c.timer = lbl(c.ov, '', 950, 170, 'card', { width: '330px', textAlign: 'center' });
}, (t, c, s) => {
  const lt = t - s.start;
  c.bg.setAttribute('transform', `translate(960,560) scale(1.42) translate(${-1000 - lt * 4},-600)`);
  c.set.update(t, { x: 60 + lt * 3, sunRise: 160 });
  const Y = 975, sc = 1.32;
  const leave = M.o_yes + 1.1;
  const cm = walkX(t, s.start + 0.1, M.o_arrive, 2150, 1450);
  c.cmd.set(talkPose(t, 'C', { x: cm.x, y: Y, s: 1.4, walk: cm.walk, face: -1 }, 1.4));
  const turn = t > s.start + 0.9 ? 1 : -1, gone = t > leave;
  const salute = ramp(t, M.o_yes - 0.2, M.o_yes + 0.15) * (1 - ramp(t, leave - 0.4, leave - 0.1));
  const ox = walkX(t, leave, leave + 2.6, 760, -300), vx = walkX(t, leave + 0.15, leave + 2.7, 1010, -100);
  const pose = (x, who, walk, faceInit) => {
    const p = talkPose(t, who, { x, y: Y, s: sc, walk, face: gone ? -1 : (t > s.start + 0.9 ? 1 : faceInit) });
    if (salute > 0) { p.armF = [lerp(p.armF[0], 160, salute), lerp(p.armF[1], 115, salute)]; }
    return p;
  };
  c.omri.set(pose(ox.x, 'G', ox.walk, 1)); c.itay.set(pose(vx.x, 'V', vx.walk, -1));
  place(c.tagC, cm.x - 150, 300, ramp(t, M.o_arrive - 0.6, M.o_arrive) * (1 - ramp(t, s.end - 0.6, s.end)));
  [M.o_gun, M.o_helm, M.o_vest].forEach((m, i) => { const k = ramp(t, m - 0.05, m + 0.35); place(c.items[i], 0, (1 - eback(k)) * -40, k * (1 - ramp(t, s.end - 0.6, s.end)), lerp(1.3, 1, eo(k))); });
  const t0 = M.o_gun - 0.8, rem = Math.max(0, 3600 - Math.max(0, t - t0) * 40);
  c.timer.innerHTML = `<div class="hud" style="font-size:24px">תוך שעה</div><div style="font-size:72px;font-weight:700;direction:ltr;letter-spacing:4px">${pad(Math.floor(rem / 60))}:${pad(Math.floor(rem % 60))}</div>`;
  op(c.timer, ramp(t, t0, t0 + 0.4) * (1 - ramp(t, s.end - 0.6, s.end)));
});

// ===== 5-6. הנשקייה =====
function checklist(p, title) {
  const card = lbl(p, '', 70, 190, 'card', { width: '500px' });
  card.innerHTML = `<div class="hud" style="font-size:24px;margin-bottom:10px">${title}</div><div class="clock" style="font-size:64px;font-weight:700;direction:ltr;text-align:right;letter-spacing:3px;margin-bottom:12px"></div><div class="rows"></div>`;
  return card;
}
function rowsHtml(items) {
  return items.map(([txt, st]) => {
    const col = st === 'ok' ? '#4fd48a' : st === 'no' ? '#ff4a3d' : st === 'wait' ? '#e6c25a' : 'rgba(255,255,255,.18)';
    const sym = st === 'ok' ? '✓' : st === 'no' ? '✕' : st === 'wait' ? '…' : '';
    return `<div class="row" style="color:${st ? '#f3efe6' : 'rgba(243,239,230,.45)'}"><div class="chk" style="background:${col};color:#0b0f12">${sym}</div>${txt}</div>`;
  }).join('');
}
scene('golani', (c) => {
  c.A = Armory(c.svg); clerkTag(c); c.omri = Char(c.A.fg, Object.assign({ filter: 'url(#rimR)' }, OMRI));
  c.card = checklist(c.ov, 'רז גרבי · גולני · בסיס האם: כאן');
  c.ok = lbl(c.ov, 'אושר', 170, 640, 'stamp', { color: '#4fd48a', fontSize: '90px', transformOrigin: 'center' });
}, (t, c, s) => {
  const lt = t - s.start;
  c.svg.setAttribute('viewBox', `${lt * 4} ${lt * 2} ${1920 - lt * 8} ${1080 - lt * 4.5}`);
  c.A.clerk.set(talkPose(t, 'K', { x: 1300, y: 900, s: 1.2, face: -1, armF: [30, 60] })); showClerkTag(t, c, s);
  const got = (m) => t > m;
  const w = walkX(t, s.start - 0.4, s.start + 0.8, 480, 790);
  c.omri.set({ x: w.x, y: 1050, s: 1.6, face: 1, walk: w.walk, gun: got(M.g_gun + 0.3), helm: got(M.g_helm + 0.3), vest: got(M.g_vest + 0.3), armF: t > M.g_sign - 0.2 && t < M.g_sign + 0.6 ? [60, 40] : [-4, 8] });
  const st = (m) => (t > m ? 'ok' : t > m - 0.5 ? 'wait' : '');
  c.card.querySelector('.rows').innerHTML = rowsHtml([['מספר אישי', st(M.g_id)], ['חתימה', st(M.g_sign)], ['נשק', st(M.g_gun)], ['קסדה', st(M.g_helm)], ['שכפ״ץ', st(M.g_vest)]]);
  const secs = clamp((t - M.g_id + 0.3) / (M.g_seven - M.g_id + 0.3)) * 420;
  c.card.querySelector('.clock').textContent = `${pad(Math.floor(secs / 60))}:${pad(Math.floor(secs % 60))}`;
  op(c.card, ramp(t, s.start + 0.4, s.start + 1) * (1 - ramp(t, s.end - 0.5, s.end)));
  const k = ramp(t, M.g_ok, M.g_ok + 0.25);
  place(c.ok, 0, 0, k * (1 - ramp(t, s.end - 0.5, s.end)), lerp(2.4, 1, eo(k)), 'rotate(-8deg)');
});
scene('givati', (c) => {
  c.A = Armory(c.svg); clerkTag(c); c.itay = Char(c.A.fg, Object.assign({ filter: 'url(#rimR)' }, ITAY));
  c.card = checklist(c.ov, 'אוהד חשטא · גבעתי · בסיס האם: דרום');
  c.err = lbl(c.ov, `<div style="background:#1a0b0b;border:2px solid #ff4a3d;border-radius:10px;width:620px;box-shadow:0 0 60px rgba(255,60,50,.35)">
     <div style="background:#ff4a3d;color:#160606;font-weight:900;font-size:28px;padding:10px 22px">שגיאת הרשאה</div>
     <div style="padding:22px;font-size:32px;line-height:1.35">החייל אינו משויך ליחידה המחזיקה בבסיס.<br><span style="opacity:.7;font-size:26px">יש לפנות לנשקיית יחידת האם.</span></div></div>`, 660, 330);
  c.meas = el('g', { opacity: 0 }, c.svg);
  el('line', { x1: 880, y1: 700, x2: 1180, y2: 560, stroke: '#ffd36b', 'stroke-width': 5, 'stroke-dasharray': '16 12' }, c.meas);
  c.measT = lbl(c.ov, '2 מטרים', 870, 520, '', { fontSize: '54px', fontWeight: 900, color: '#ffd36b', textShadow: '0 0 20px rgba(0,0,0,.8)' });
  c.stamp = lbl(c.ov, 'נדחה', 560, 380, 'stamp', { color: '#ff3b30', fontSize: '210px', transformOrigin: 'center', background: 'rgba(30,0,0,.25)' });
}, (t, c, s) => {
  const lt = t - s.start;
  const push = eio(ramp(t, M.v_front - 0.4, M.v_front + 1.2)) * 0.5 + lt * 0.01;
  c.svg.setAttribute('viewBox', `${push * 200} ${push * 80} ${1920 - push * 400} ${1080 - push * 225}`);
  c.A.clerk.set(talkPose(t, 'K', { x: 1300, y: 900, s: 1.2, face: t > M.v_rules + 0.6 ? 1 : -1 })); showClerkTag(t, c, s); op(c.tagK, c.tagK.style.opacity * (1 - ramp(t, M.v_perm - 0.2, M.v_perm)));
  const w = walkX(t, s.start - 0.4, s.start + 0.8, 480, 790);
  const slump = ramp(t, M.v_stamp, M.v_stamp + 1);
  c.itay.set(talkPose(t, 'V', { x: w.x, y: 1050, s: 1.6, face: 1, walk: w.walk, nod: slump * 22, lean: -slump * 4 }, 1.3));
  const idSt = t > M.v_no ? 'no' : t > M.v_ask + 0.8 ? 'wait' : '';
  c.card.querySelector('.rows').innerHTML = rowsHtml([['מספר אישי', idSt], ['חתימה', ''], ['נשק', ''], ['קסדה', ''], ['שכפ״ץ', '']]);
  const secs = clamp((t - M.v_ask) / 12) * 95;
  c.card.querySelector('.clock').textContent = `${pad(Math.floor(secs / 60))}:${pad(Math.floor(secs % 60))}`;
  op(c.card, ramp(t, s.start + 0.4, s.start + 1) * (1 - ramp(t, M.v_front - 0.6, M.v_front - 0.2)));
  const ek = ramp(t, M.v_perm - 0.1, M.v_perm + 0.25);
  place(c.err, 0, (1 - eo(ek)) * 30, ek * (1 - ramp(t, M.v_but, M.v_but + 0.4)));
  const mk = win(t, M.v_front - 0.3, M.v_stamp, 0.4, 0.3);
  c.meas.setAttribute('opacity', mk); place(c.measT, 0, 0, mk); c.A.hl.setAttribute('opacity', mk * (0.6 + 0.4 * Math.sin(t * 8)));
  const sk = ramp(t, M.v_stamp, M.v_stamp + 0.18);
  place(c.stamp, 0, 0, sk * (1 - ramp(t, s.end - 0.5, s.end)), lerp(3.2, 1, eo(sk)), 'rotate(-12deg)');
});

// ===== 7. המסע =====
scene('journey', (c) => {
  // חלק א: אוטובוס
  const bus = el('g', {}, c.svg); c.busScene = bus;
  el('rect', { x: 0, y: 0, width: 1920, height: 1080, fill: 'url(#skyDay)' }, bus);
  el('circle', { cx: 1500, cy: 260, r: 420, fill: 'url(#sun)', opacity: 0.6 }, bus);
  c.far = el('g', {}, bus); hills(c.far, 700, [50, 20, 6], 21, '#8b98a0', 6000);
  c.mid = el('g', {}, bus); hills(c.mid, 790, [30, 14, 8], 33, '#5b6457', 6000);
  const r = rng(5); for (let i = 0; i < 60; i++) { const x = i * 100 + r() * 60, h = 30 + r() * 50; el('ellipse', { cx: x, cy: 820 - h / 2, rx: 18 + r() * 14, ry: h / 2, fill: '#3c4536' }, c.mid); }
  el('rect', { x: 0, y: 830, width: 1920, height: 300, fill: 'url(#road)' }, bus);
  c.dash = el('g', {}, bus); for (let i = 0; i < 30; i++) el('rect', { x: i * 160, y: 950, width: 80, height: 8, fill: '#d8d2c0' }, c.dash);
  c.poles = el('g', {}, bus);
  for (let i = 0; i < 8; i++) { el('rect', { x: i * 700, y: 380, width: 12, height: 470, fill: '#2b2f2c' }, c.poles); el('rect', { x: i * 700 - 40, y: 390, width: 92, height: 8, fill: '#2b2f2c' }, c.poles); }
  c.sign = el('g', {}, bus);
  el('rect', { x: 0, y: 470, width: 420, height: 170, rx: 10, fill: '#1f6b3a', stroke: '#fff', 'stroke-width': 5 }, c.sign);
  el('rect', { x: 196, y: 640, width: 12, height: 200, fill: '#888' }, c.sign);
  const st = el('text', { x: 210, y: 545, 'text-anchor': 'middle', direction: 'rtl', 'font-family': 'Heebo', 'font-weight': 700, 'font-size': 52, fill: '#fff' }, c.sign); st.textContent = 'תל אביב ←';
  const st2 = el('text', { x: 210, y: 612, 'text-anchor': 'middle', direction: 'rtl', 'font-family': 'Heebo', 'font-weight': 400, 'font-size': 38, fill: '#fff' }, c.sign); st2.textContent = 'באר שבע · דרום';
  // האוטובוס
  c.bus = el('g', {}, bus);
  el('path', { d: 'M300,520 Q300,480 340,480 L1560,480 Q1610,480 1616,530 L1626,820 L300,820 Z', fill: '#e9e6de' }, c.bus);
  el('rect', { x: 300, y: 742, width: 1326, height: 22, fill: '#2f7d5a' }, c.bus);
  for (let i = 0; i < 9; i++) el('rect', { x: 340 + i * 132, y: 515, width: 118, height: 150, rx: 8, fill: 'url(#glass)' }, c.bus);
  el('rect', { x: 1530, y: 515, width: 80, height: 210, rx: 8, fill: 'url(#glass)' }, c.bus);
  const pg = el('g', {}, c.bus); // נוסעים אחרים
  [0, 2, 3, 5, 7].forEach((i) => { el('circle', { cx: 400 + i * 132, cy: 600, r: 22, fill: 'rgba(10,15,20,.55)' }, pg); el('rect', { x: 368 + i * 132, y: 620, width: 64, height: 50, rx: 18, fill: 'rgba(10,15,20,.55)' }, pg); });
  c.itayWin = el('g', { transform: 'translate(1196,612)' }, c.bus); // איתי ליד החלון
  el('circle', { cx: 0, cy: 0, r: 27, fill: '#0b0f12' }, c.itayWin);
  el('path', { d: 'M-27,-6 Q-24,-34 2,-34 Q30,-32 32,-18 Q10,-14 -27,-6 Z', fill: '#7d3ba3' }, c.itayWin);
  el('rect', { x: -40, y: 24, width: 84, height: 60, rx: 22, fill: '#0b0f12' }, c.itayWin);
  for (let i = 0; i < 9; i++) el('path', { d: `M${352 + i * 132},520 L${400 + i * 132},520 L${370 + i * 132},660 L${352 + i * 132},660 Z`, fill: 'rgba(255,255,255,.18)' }, c.bus);
  c.wheels = [520, 1380].map((x) => { const g = el('g', {}, c.bus); el('circle', { cx: 0, cy: 0, r: 66, fill: '#111' }, g); el('circle', { cx: 0, cy: 0, r: 34, fill: '#8d8d88' }, g); for (let k = 0; k < 6; k++) el('rect', { x: -4, y: -32, width: 8, height: 30, fill: '#555', transform: `rotate(${k * 60})` }, g); g.dataset.x = x; return g; });
  el('ellipse', { cx: 960, cy: 892, rx: 760, ry: 22, fill: 'rgba(0,0,0,.35)' }, bus);
  // חלק ב: מפה
  c.mapG = el('g', { opacity: 0 }, c.svg);
  el('rect', { x: 0, y: 0, width: 1920, height: 1080, fill: 'url(#dark)' }, c.mapG);
  c.map = MapLayer(c.mapG, 380, 35.1, 32.15);
  const P = (pts) => 'M' + pts.map(([a, b]) => c.map.pr(a, b).join(',')).join(' L');
  const route = [[35.45, 33.02], [35.28, 32.9], [35.06, 32.76], [34.95, 32.45], [34.79, 32.06], [34.80, 31.8], [34.77, 31.5], [34.70, 31.25]];
  c.out = el('path', { d: P(route), fill: 'none', stroke: '#ffd36b', 'stroke-width': 7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, c.mapG);
  c.ret = el('path', { d: P(route.slice().reverse().map(([a, b]) => [a + 0.05, b])), fill: 'none', stroke: '#ff7a45', 'stroke-width': 7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': '2 14' }, c.mapG);
  c.dot = el('g', {}, c.mapG); el('circle', { r: 46, fill: 'url(#glowW)' }, c.dot); el('circle', { r: 11, fill: '#fff' }, c.dot);
  c.pins = [[35.45, 33.02, 'בסיס גולני · צפון', '#c9924f'], [34.79, 32.06, 'תחנה מרכזית', '#cfd8dc'], [34.70, 31.25, 'בסיס האם · גבעתי', '#a35ad1']].map(([a, b, n, col]) => {
    const [x, y] = c.map.pr(a, b); el('circle', { cx: x, cy: y, r: 12, fill: col, stroke: '#fff', 'stroke-width': 3 }, c.mapG);
    return lbl(c.ov, n, x - 470, y - 26, 'tag', { borderRightColor: col, width: '440px', textAlign: 'right' });
  });
  c.signIco = lbl(c.ov, '✍ חתימה', 0, 0, 'tag', { borderRightColor: '#ffd36b', fontSize: '28px' });
  // מונים
  c.hudClock = lbl(c.ov, '', 1460, 160, 'card', { width: '380px', textAlign: 'center' });
});
SCN.journey.render = (t, c, s) => {
  const lt = t - s.start;
  const mapIn = ramp(t, M.j_four - 0.5, M.j_four + 0.3);
  c.busScene.setAttribute('opacity', 1 - mapIn);
  const sp = 900;
  c.far.setAttribute('transform', `translate(${-(lt * sp * 0.06) % 2000},0)`); c.mid.setAttribute('transform', `translate(${-(lt * sp * 0.3) % 3000},0)`);
  c.dash.setAttribute('transform', `translate(${-(lt * sp) % 160},0)`); c.poles.setAttribute('transform', `translate(${-(lt * sp * 1.6) % 700},0)`);
  c.sign.setAttribute('transform', `translate(${2100 - (t - M.j_cbs + 1.4) * sp * 1.2},0)`);
  const vib = Math.sin(lt * 31) * 1.6 + Math.sin(lt * 13) * 1.2;
  c.bus.setAttribute('transform', `translate(0,${vib})`);
  c.wheels.forEach((w) => w.setAttribute('transform', `translate(${w.dataset.x},820) rotate(${lt * 520})`));
  c.itayWin.setAttribute('transform', `translate(1196,${612 + vib * 0.6}) rotate(${-6 + Math.sin(lt * 0.7) * 2})`);
  c.mapG.setAttribute('opacity', mapIn);
  const L1 = c.out.getTotalLength(), L2 = c.ret.getTotalLength();
  const p1 = eio(ramp(t, M.j_four - 0.2, M.j_arrive + 0.2)), p2 = eio(ramp(t, M.j_back, M.j_north + 0.6));
  c.out.setAttribute('stroke-dasharray', `${L1 * p1} ${L1}`);
  c.ret.setAttribute('opacity', p2 > 0 ? 1 : 0); c.ret.style.strokeDasharray = 'none';
  c.ret.setAttribute('stroke-dasharray', `${L2 * p2} ${L2}`);
  const pt = p2 > 0 ? c.ret.getPointAtLength(L2 * p2) : c.out.getPointAtLength(L1 * p1);
  c.dot.setAttribute('transform', `translate(${pt.x},${pt.y})`); c.dot.setAttribute('opacity', mapIn);
  c.pins.forEach((p, i) => op(p, mapIn * ramp(t, M.j_four + i * 0.5, M.j_four + i * 0.5 + 0.4)));
  const [sx, sy] = c.map.pr(34.70, 31.25); const sg = win(t, M.j_sign - 0.1, M.j_back + 0.3, 0.3, 0.3);
  place(c.signIco, sx + 30, sy + 20, sg * mapIn, lerp(1.3, 1, eo(ramp(t, M.j_sign - 0.1, M.j_sign + 0.3))));
  // זמן אבוד: 0 → 4 שעות בהלוך, 8 בחזור
  const hrs = t < M.j_back ? 4 * clamp(lt / (M.j_arrive + 0.2 - s.start)) : 4 + 4 * p2;
  const km = t < M.j_back ? 200 * clamp(lt / (M.j_arrive + 0.2 - s.start)) : 200 + 200 * p2;
  const mm = Math.floor(hrs * 60);
  c.hudClock.innerHTML = `<div class="hud" style="font-size:24px">זמן על הכביש</div><div style="font-size:84px;font-weight:900;direction:ltr;color:${hrs > 4 ? '#ff7a45' : '#ffd36b'}">${Math.floor(mm / 60)}:${pad(mm % 60)}</div><div class="hud" style="font-size:28px;direction:rtl">${Math.round(km)} ק״מ</div>`;
  op(c.hudClock, ramp(t, M.j_bus1 - 0.2, M.j_bus1 + 0.3) * (1 - ramp(t, s.end - 0.5, s.end)));
};

// ===== 8. המחיר =====
scene('cost', (c) => {
  el('rect', { x: 0, y: 0, width: 1920, height: 1080, fill: 'url(#dark)' }, c.svg);
  const stat = (big, small, x, y, col) => lbl(c.ov, `<div style="font-size:150px;font-weight:900;line-height:1;color:${col}">${big}</div><div class="hud" style="font-size:36px;margin-top:6px">${small}</div>`, x, y, '', { width: '700px', textAlign: 'center' });
  c.stats = [stat('8', 'שעות על הכביש', 1060, 220, '#ffd36b'), stat('400', 'קילומטרים', 160, 220, '#ffd36b'), stat('עמדה ריקה', 'במשך יום שלם', 1060, 560, '#ff6a4d'), stat('לוחם אחר', 'משלים את המשימה במקומו', 160, 560, '#ff6a4d')];
  c.stats[2].firstChild.style.fontSize = c.stats[3].firstChild.style.fontSize = '96px';
  c.stats[2].style.top = c.stats[3].style.top = '600px';
  c.paper = lbl(c.ov, `<svg viewBox="0 0 120 120" width="300" height="300">${ICON.doc}</svg>`, 810, 0);
  c.only = lbl(c.ov, 'רק טופס.', 0, 0, 'serif', { width: '1920px', textAlign: 'center', fontSize: '150px', fontWeight: 900 });
}, (t, c, s) => {
  const out = 1 - ramp(t, M.c_enemy - 0.3, M.c_enemy + 0.3);
  [M.c_day, M.c_km, M.c_post, M.c_other].forEach((m, i) => { const k = ramp(t, m - 0.1, m + 0.4); place(c.stats[i], 0, (1 - eo(k)) * 40, k * out); });
  const pk = ramp(t, M.c_enemy, M.c_form + 0.6);
  place(c.paper, 0, lerp(80, 300, eo(pk)), ramp(t, M.c_enemy, M.c_enemy + 0.5) * (1 - ramp(t, s.end - 0.5, s.end)), 1, `rotate(${lerp(-25, -4, eo(pk))}deg)`);
  const ok = ramp(t, M.c_form, M.c_form + 0.5);
  place(c.only, 0, 680, ok * (1 - ramp(t, s.end - 0.5, s.end)), lerp(1.15, 1, eo(ok)));
});

// ===== 9. קיר הבירוקרטיה + צבא בלי ראש =====
scene('head', (c) => {
  el('rect', { x: 0, y: 0, width: 1920, height: 1080, fill: 'url(#dark)' }, c.svg);
  // חלק א: שני מטרים
  c.a = el('g', {}, c.svg);
  el('line', { x1: 200, y1: 780, x2: 1720, y2: 780, stroke: 'rgba(255,255,255,.15)', 'stroke-width': 3 }, c.a);
  c.itay = Char(c.a, Object.assign({ filter: 'url(#rimR)' }, ITAY)); c.itay.set({ x: 560, y: 780, s: 1.15, face: 1 });
  const shelf = el('g', { transform: 'translate(1180,420)' }, c.a);
  el('rect', { x: 0, y: 0, width: 420, height: 360, rx: 8, fill: 'none', stroke: '#c9b48a', 'stroke-width': 4 }, shelf);
  el('line', { x1: 0, y1: 180, x2: 420, y2: 180, stroke: '#c9b48a', 'stroke-width': 4 }, shelf);
  const ig = (k, x, y, sc) => { const g = el('g', { transform: `translate(${x},${y}) scale(${sc})`, color: '#e9e3d6' }, shelf); g.innerHTML = ICON[k]; };
  ig('gun', 30, 70, 1.2); ig('helm', 200, 70, 0.9); ig('vest', 120, 225, 1.3);
  c.meas = el('g', {}, c.a);
  el('line', { x1: 640, y1: 860, x2: 1180, y2: 860, stroke: '#ffd36b', 'stroke-width': 4 }, c.meas);
  el('line', { x1: 640, y1: 840, x2: 640, y2: 880, stroke: '#ffd36b', 'stroke-width': 4 }, c.meas); el('line', { x1: 1180, y1: 840, x2: 1180, y2: 880, stroke: '#ffd36b', 'stroke-width': 4 }, c.meas);
  c.measT = lbl(c.ov, '2 מטרים', 760, 878, '', { width: '300px', textAlign: 'center', fontSize: '46px', fontWeight: 900, color: '#ffd36b' });
  c.bricks = []; const labels = ['טופס שיוך', 'אישור יחידה', 'הרשאה', 'חתימת קצין', 'נוהל', 'בסיס אם', 'מערכת', 'אישור', 'טופס', 'הפניה', 'ציוות', 'נוהל'];
  for (let i = 0; i < 12; i++) { const row = Math.floor(i / 2), col = i % 2; c.bricks.push(lbl(c.ov, labels[i], 850 + col * 110 - (row % 2) * 55, 690 - row * 80, '', { width: '160px', height: '72px', lineHeight: '72px', textAlign: 'center', background: '#e9e2d1', color: '#3b3226', fontSize: '24px', fontWeight: 700, border: '2px solid #a99d84', borderRadius: '3px' })); }
  c.noShort = lbl(c.ov, '<s>מחסור</s>', 1250, 260, '', { fontSize: '60px', fontWeight: 700, color: 'rgba(255,255,255,.7)' });
  c.wallT = lbl(c.ov, 'קיר של בירוקרטיה', 0, 170, 'serif', { width: '1920px', textAlign: 'center', fontSize: '90px', fontWeight: 900, color: '#ff6a4d' });
  // חלק ב: צבא בלי ראש
  c.b = el('g', { opacity: 0 }, c.svg);
  const units = [['גולני', '#c9924f'], ['גבעתי', '#a35ad1'], ['צנחנים', '#c9584f'], ['שריון', '#8fb0c9'], ['תותחנים', '#d9b84f']];
  c.headNode = el('g', { transform: 'translate(960,330)' }, c.b);
  c.headCircle = el('circle', { r: 90, fill: 'rgba(255,255,255,.03)', stroke: '#ff6a4d', 'stroke-width': 4, 'stroke-dasharray': '14 12' }, c.headNode);
  const q = el('text', { y: 30, 'text-anchor': 'middle', 'font-family': 'Heebo', 'font-weight': 900, 'font-size': 100, fill: '#ff6a4d' }, c.headNode); q.textContent = '?';
  c.links = units.map((u, i) => el('line', { x1: 960, y1: 420, x2: 360 + i * 300, y2: 640, stroke: 'rgba(255,255,255,.25)', 'stroke-width': 3, 'stroke-dasharray': '6 18' }, c.b));
  c.units = units.map(([n, col], i) => lbl(c.ov, `<div class="card" style="width:250px;text-align:center;padding:20px 10px;border-top:6px solid ${col}">${icon('server', 90, 60, '0 0 100 66', col).replace('display:block', 'display:block;margin:0 auto')}<div style="font-size:38px;font-weight:700;margin-top:10px">${n}</div><div class="hud rules" style="font-size:22px;margin-top:6px;opacity:0">מערכת · נהלים · הרשאות</div></div>`, 235 + i * 300, 620));
  c.noHead = lbl(c.ov, 'צבא שעובד בלי ראש', 0, 860, 'serif', { width: '1920px', textAlign: 'center', fontSize: '76px', fontWeight: 900 });
}, (t, c, s) => {
  const bIn = ramp(t, M.h_units - 0.4, M.h_units + 0.2);
  c.a.setAttribute('opacity', 1 - bIn);
  c.meas.setAttribute('opacity', ramp(t, M.h_2m - 0.2, M.h_2m + 0.3)); op(c.measT, ramp(t, M.h_2m - 0.2, M.h_2m + 0.3) * (1 - bIn));
  place(c.noShort, 0, 0, win(t, M.h_short - 0.1, M.h_wall + 0.2, 0.3, 0.3));
  c.bricks.forEach((b, i) => { const t0 = M.h_wall - 0.5 + i * 0.12, k = ramp(t, t0, t0 + 0.35); place(b, 0, (1 - eo(k)) * -260, k * (1 - bIn), 1, `rotate(${(i % 3 - 1) * 2}deg)`); });
  place(c.wallT, 0, 0, ramp(t, M.h_wall, M.h_wall + 0.5) * (1 - bIn));
  c.b.setAttribute('opacity', bIn);
  c.units.forEach((u, i) => { const k = ramp(t, M.h_units + i * 0.15, M.h_units + i * 0.15 + 0.4); place(u, 0, (1 - eo(k)) * 40, k * bIn); u.querySelector('.rules').style.opacity = ramp(t, M.h_rules + i * 0.1, M.h_rules + i * 0.1 + 0.3); });
  c.links.forEach((l, i) => l.setAttribute('opacity', ramp(t, M.h_noone, M.h_noone + 0.5) * (0.5 + 0.5 * Math.sin(t * 6 + i))));
  c.headNode.setAttribute('opacity', ramp(t, M.h_noone - 0.2, M.h_noone + 0.4));
  c.headCircle.setAttribute('stroke-dashoffset', t * 30);
  place(c.noHead, 0, 0, ramp(t, M.h_head - 0.3, M.h_head + 0.3) * (1 - ramp(t, s.end - 0.5, s.end)), lerp(1.1, 1, eo(ramp(t, M.h_head - 0.3, M.h_head + 0.6))));
});

// ===== 10. כל יום, בכל גזרה =====
scene('system', (c) => {
  el('rect', { x: 0, y: 0, width: 1920, height: 1080, fill: 'url(#dark)' }, c.svg);
  c.mg = el('g', {}, c.svg);
  c.map = MapLayer(c.mg, 205, 35.0, 31.35);
  const poly = ISR.map(([a, b]) => c.map.pr(a, b));
  const r = rng(11); c.pts = [];
  while (c.pts.length < 70) { const x = 700 + r() * 520, y = 120 + r() * 820; if (inPoly(x, y, poly)) c.pts.push({ x, y, t: r(), g: el('g', { transform: `translate(${x},${y})` }, c.mg) }); }
  c.pts.forEach((p) => { p.ring = el('circle', { r: 10, fill: 'none', stroke: '#ff4a3d', 'stroke-width': 3 }, p.g); p.dot = el('circle', { r: 5, fill: '#ff6a4d' }, p.g); });
  c.t1 = lbl(c.ov, 'כל יום.', 1240, 330, 'serif', { fontSize: '96px', fontWeight: 900, width: '600px', textAlign: 'right' });
  c.t2 = lbl(c.ov, 'בכל גזרה.', 1240, 450, 'serif', { fontSize: '96px', fontWeight: 900, width: '600px', textAlign: 'right' });
  c.t3 = lbl(c.ov, 'אלפי לוחמים.', 1240, 570, 'serif', { fontSize: '96px', fontWeight: 900, width: '600px', textAlign: 'right', color: '#ff6a4d' });
}, (t, c, s) => {
  const lt = t - s.start;
  c.mg.setAttribute('transform', `translate(${-260 + lt * 4},0) scale(${1 + lt * 0.004})`);
  const t0 = M.s_daily - 0.5, span = s.end - t0;
  c.pts.forEach((p, i) => { const ap = t0 + p.t * span * 0.8; const a = ramp(t, ap, ap + 0.2); const ph = ((t - ap) * 0.9) % 1; p.g.setAttribute('opacity', a); p.ring.setAttribute('r', 8 + ph * 34); p.ring.setAttribute('opacity', 1 - ph); });
  [[c.t1, M.s_daily], [c.t2, M.s_sector], [c.t3, M.s_k]].forEach(([e, m]) => { const k = ramp(t, m - 0.15, m + 0.35); place(e, (1 - eo(k)) * -40, 0, k * (1 - ramp(t, s.end - 0.5, s.end))); });
});

// ===== 11. הפתרון =====
scene('solution', (c) => {
  el('rect', { x: 0, y: 0, width: 1920, height: 1080, fill: 'url(#dark)' }, c.svg);
  c.glow = el('circle', { cx: 560, cy: 540, r: 420, fill: 'url(#glowG)', opacity: 0 }, c.svg);
  const units = [['גולני', '#c9924f'], ['גבעתי', '#a35ad1'], ['צנחנים', '#c9584f'], ['שריון', '#8fb0c9'], ['תותחנים', '#d9b84f'], ['הנדסה', '#7fc99a']];
  c.nodes = units.map(([n, col], i) => { const a = (i / units.length) * Math.PI * 2 - Math.PI / 2, x = 560 + Math.cos(a) * 300, y = 540 + Math.sin(a) * 300; return { x, y, n, col }; });
  c.lines = c.nodes.map((n) => el('line', { x1: 560, y1: 540, x2: n.x, y2: n.y, stroke: '#5aff9f', 'stroke-width': 4 }, c.svg));
  c.nodeEls = c.nodes.map((n) => { const g = el('g', {}, c.svg); el('circle', { cx: n.x, cy: n.y, r: 58, fill: '#0e1418', stroke: n.col, 'stroke-width': 4 }, g); const tx = el('text', { x: n.x, y: n.y + 12, 'text-anchor': 'middle', direction: 'rtl', 'font-family': 'Heebo', 'font-weight': 700, 'font-size': 30, fill: '#f3efe6' }, g); tx.textContent = n.n; return g; });
  c.hub = el('g', {}, c.svg); el('circle', { cx: 560, cy: 540, r: 112, fill: '#0f2a1d', stroke: '#5aff9f', 'stroke-width': 6 }, c.hub);
  c.hubT = lbl(c.ov, 'מספר אישי<br>אחד', 410, 488, '', { width: '300px', textAlign: 'center', fontSize: '40px', fontWeight: 900, lineHeight: '1.1', color: '#cfffe2' });
  c.head = lbl(c.ov, 'הפתרון', 1040, 170, 'serif', { fontSize: '88px', fontWeight: 900, width: '780px', textAlign: 'right' });
  c.items = [['01', 'מספר אישי אחד', 'הרשאה למשוך ציוד בכל בסיס'], ['02', 'החתמה בבסיס המארח', 'מתעדכנת אוטומטית ביחידת האם'], ['03', 'נוהל אחד', 'לכל צה״ל, בלי "זה לא שלנו"']].map(([n, a, b], i) =>
    lbl(c.ov, `<div class="card" style="display:flex;gap:28px;align-items:center;width:780px;border-right:6px solid #5aff9f"><div style="font-size:70px;font-weight:900;color:#5aff9f;font-family:Heebo">${n}</div><div><div style="font-size:44px;font-weight:700">${a}</div><div class="hud" style="font-size:28px;letter-spacing:1px;margin-top:4px">${b}</div></div></div>`, 1040, 320 + i * 190));
}, (t, c, s) => {
  const hk = ramp(t, M.x_simple - 0.3, M.x_simple + 0.4);
  place(c.head, 0, 0, hk * (1 - ramp(t, s.end - 0.5, s.end)));
  const a = ramp(t, s.start + 0.2, s.start + 1.2);
  c.nodeEls.forEach((g, i) => g.setAttribute('opacity', a * ramp(t, s.start + 0.2 + i * 0.1, s.start + 0.6 + i * 0.1)));
  const hub = ramp(t, M.x_1 - 0.2, M.x_1 + 0.4);
  c.hub.setAttribute('opacity', hub); op(c.hubT, hub);
  c.hub.setAttribute('transform', `translate(560,540) scale(${lerp(0.6, 1, eback(hub)) + Math.sin(t * 3) * 0.015}) translate(-560,-540)`);
  c.lines.forEach((l, i) => { const k = eo(ramp(t, M.x_1 + 0.2 + i * 0.12, M.x_1 + 0.7 + i * 0.12)); const n = c.nodes[i]; l.setAttribute('x2', lerp(560, n.x, k)); l.setAttribute('y2', lerp(540, n.y, k)); l.setAttribute('opacity', k); });
  c.glow.setAttribute('opacity', hub * (0.7 + 0.3 * Math.sin(t * 2)));
  [M.x_1, M.x_2, M.x_3].forEach((m, i) => { const k = ramp(t, m - 0.1, m + 0.4); place(c.items[i], (1 - eo(k)) * -60, 0, k * (1 - ramp(t, s.end - 0.5, s.end))); });
  op(c.root.querySelector('svg'), 1 - ramp(t, s.end - 0.5, s.end) * 0.6);
});

// ===== 12. סיום =====
scene('end', (c) => {
  c.svg.style.background = '#050608';
  c.barG = lbl(c.ov, 'גולני', 0, 470, '', { width: '700px', height: '140px', lineHeight: '140px', textAlign: 'center', fontSize: '64px', fontWeight: 900, background: '#7a5530' });
  c.barV = lbl(c.ov, 'גבעתי', 0, 470, '', { width: '700px', height: '140px', lineHeight: '140px', textAlign: 'center', fontSize: '64px', fontWeight: 900, background: '#6a2d8f' });
  c.one = lbl(c.ov, 'צבא אחד', 560, 470, '', { width: '800px', height: '140px', lineHeight: '140px', textAlign: 'center', fontSize: '76px', fontWeight: 900, background: '#4b5a32', boxShadow: '0 0 80px rgba(160,200,110,.35)' });
  c.title = lbl(c.ov, `<div style="display:flex;align-items:center;justify-content:center;gap:56px">
      <span class="serif" style="font-size:132px;font-weight:900">יד ימין</span>
      <span style="width:4px;height:150px;background:linear-gradient(#0000,#d9b36c,#0000)"></span>
      <span class="serif" style="font-size:132px;font-weight:900">יד שמאל</span></div>
    <div class="serif" style="text-align:center;font-size:56px;margin-top:30px;color:#d9b36c">צבא אחד. נשקייה אחת. נוהל אחד.</div>`, 0, 380, '', { width: '1920px' });
}, (t, c, s) => {
  const k = eio(ramp(t, M.e_one - 0.8, M.e_one));
  const fadeBars = 1 - ramp(t, M.e_time - 0.4, M.e_time + 0.2);
  const inn = ramp(t, M.e_no, M.e_no + 0.5);
  place(c.barG, lerp(1120, 760, k), 0, inn * (1 - ramp(t, M.e_one - 0.1, M.e_one + 0.1)) * fadeBars);
  place(c.barV, lerp(100, 460, k), 0, inn * (1 - ramp(t, M.e_one - 0.1, M.e_one + 0.1)) * fadeBars);
  const ok = ramp(t, M.e_one - 0.1, M.e_one + 0.3);
  place(c.one, 0, 0, ok * fadeBars, lerp(0.85, 1, eback(ok)));
  const tk = ramp(t, M.e_help - 0.3, M.e_help + 1.4);
  place(c.title, 0, 0, eo(tk) * (1 - ramp(t, TL.total - 2.2, TL.total - 0.6)), lerp(1.06, 1, eo(tk)));
});

// ---------- שכבות גלובליות ----------
const subs = document.getElementById('subs'), grain = document.getElementById('grain'), gctx = grain.getContext('2d');
const gimg = gctx.createImageData(960, 540), leak = document.getElementById('leak'), flash = document.getElementById('flash'), fade = document.getElementById('fade');
const NAMES = { G: ['רז', '#d9a35f'], V: ['אוהד', '#c07de8'], C: ['איציק', '#e8d39a'], K: ['מור', '#9fd3c7'] };
const HITS = [[M.listen || 0, 0], [M.v_stamp, 26], [M.g_ok, 6], [M.c_form, 10], [M.h_wall, 8], [M.e_one, 6], [M.titleCard, 4]];
const FLASH = [[M.v_stamp, 0.35], [M.titleCard, 0.12]];
let seed = 1;
window.renderAt = function (t) {
  for (const id in SCN) {
    const { ctx, render, s } = SCN[id];
    const vis = t >= s.start - 0.6 && t <= s.end + 0.6;
    ctx.root.style.display = vis ? 'block' : 'none';
    if (!vis) continue;
    ctx.root.style.zIndex = s.i;
    ctx.root.style.opacity = s.i === 0 ? 1 : eio(ramp(t, s.start - 0.5, s.start + 0.3));
    render(t, ctx, s);
  }
  // רעידת מצלמה
  let sx = 0, sy = 0;
  for (const [h, a] of HITS) { const d = t - h; if (d > 0 && d < 0.8) { const e = a * Math.exp(-d * 7); sx += e * Math.sin(d * 70); sy += e * Math.cos(d * 53); } }
  stage.style.transform = `translate(${sx}px,${sy}px)`;
  let f = 0; for (const [h, a] of FLASH) { const d = t - h; if (d > 0 && d < 0.5) f = Math.max(f, a * (1 - d / 0.5)); }
  flash.style.opacity = f; flash.style.background = t > M.v_stamp - 0.1 && t < M.v_stamp + 0.6 ? '#ff2a1a' : '#fff';
  // דליפת אור במעברים
  let lk = 0; for (const sc of TL.scenes) { const d = t - sc.start; if (sc.i && d > -0.5 && d < 0.8) lk = Math.max(lk, Math.sin(((d + 0.5) / 1.3) * Math.PI)); }
  leak.style.opacity = lk * 0.55;
  leak.style.background = `radial-gradient(ellipse 50% 70% at ${30 + Math.sin(t) * 30}% 40%, rgba(255,150,60,.85), rgba(255,80,40,0) 70%)`;
  fade.style.opacity = Math.max(1 - ramp(t, 0, 1.2), ramp(t, TL.total - 1.0, TL.total - 0.1));
  // כתוביות
  let html = '';
  const cur = TL.scenes.find((sc) => t >= sc.start && t < sc.end);
  if (cur && !SCN[cur.id].nosubs) for (const l of LINES) for (const sb of l.subs) if (t >= sb.t - 0.05 && t < sb.end) {
    const nm = NAMES[l.who]; html = (nm ? `<b style="color:${nm[1]}">${nm[0]}:</b>` : '') + sb.text;
  }
  if (subs.innerHTML !== html) subs.innerHTML = html;
  // גרעיניות פילם
  seed = (Math.floor(t * 25) * 9301 + 49297) % 233280; const d = gimg.data; let r = seed;
  for (let i = 0; i < d.length; i += 4) { r = (r * 1103515245 + 12345) & 0x7fffffff; const v = (r >> 16) & 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  gctx.putImageData(gimg, 0, 0);
};
window.ready = document.fonts.ready.then(() => true);
