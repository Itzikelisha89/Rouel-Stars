// מנוע הסרטון: כל פריים מצויר מתוך הזמן t בלבד (בלי מצב), כך שאפשר לרנדר כל פריים בדיוק.
'use strict';
(function () {
  const C = window.CONFIG;
  const W = 1920, H = 1080;
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  canvas.width = W; canvas.height = H;

  // ---------- ציר הזמן ----------
  const PHOTO_SEC = 4;
  const TL = {};
  let at = 0;
  const add = (k, d) => { TL[k] = { a: at, b: at + d }; at += d; };
  add('open', 9); add('title', 8); add('globe', C.values && C.values.length ? C.values.length * 4.2 + 2.5 : 14); if (C.network) add('net', 17);
  add('photos', Math.max(1, C.photos.length) * PHOTO_SEC);
  add('msgs', 20); add('family', 13); add('finale', 15);
  const TOTAL = at;
  // רגעי "בום" (מכה במוזיקה, הבזק, רעידת מצלמה)
  const VALUES = C.values && C.values.length ? C.values : null;
  const VAL_SEC = VALUES ? 4.2 : 0;
  const HITS = [TL.title.a + 0.6, TL.globe.a, ...(VALUES ? VALUES.slice(1).map((_, i) => TL.globe.a + (i + 1) * VAL_SEC) : []),
    ...(TL.net ? [TL.net.a] : []), TL.photos.a, TL.msgs.a, TL.msgs.a + 14.5, TL.finale.a].sort((a, b) => a - b);
  window.TIMELINE = { total: TOTAL, scenes: TL, hits: HITS, photoSec: PHOTO_SEC, photos: C.photos.length };

  // ---------- כלים ----------
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const eio = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const eout = (k) => 1 - Math.pow(1 - k, 3);
  const expo = (k) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k));
  const back = (k) => { const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const env = (t, a, b, fi = 0.6, fo = 0.6) => Math.min(seg(t, a, a + fi), 1 - seg(t, b - fo, b));
  const isHeb = (s) => /[\u0590-\u05FF\u0600-\u06FF]/.test(s); // עברית או ערבית
  const SERIF = (w, px) => `${w} ${px}px "Frank Ruhl Libre", "Playfair Display", "Noto Naskh Arabic", serif`;
  const SANS = (w, px) => `${w} ${px}px "Heebo", "Noto Naskh Arabic", sans-serif`;

  function goldGrad(x0, x1, shift = 0) {
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    const s = ((shift % 1) + 1) % 1;
    const stops = [[0, '#8a6520'], [0.25, '#e9c46a'], [0.45, '#fff3c4'], [0.55, '#f4d58d'], [0.8, '#b8862b'], [1, '#7a5518']];
    for (const [p, c] of stops) g.addColorStop((p + s) % 1, c);
    g.addColorStop(0, '#9c7426'); g.addColorStop(1, '#9c7426');
    return g;
  }

  // טקסט עם חשיפה קולנועית: טשטוש → חד, ריווח מתכווץ, זוהר
  function revealText(str, x, y, font, k, opt = {}) {
    if (k <= 0) return;
    ctx.save();
    ctx.font = font;
    ctx.direction = isHeb(str) ? 'rtl' : 'ltr';
    ctx.textAlign = opt.align || 'center';
    ctx.textBaseline = 'middle';
    const e = eout(clamp(k));
    ctx.globalAlpha *= e;
    if (opt.blur !== false) ctx.filter = `blur(${(1 - e) * 14}px)`;
    if (ctx.letterSpacing !== undefined) ctx.letterSpacing = `${(opt.spacing || 0) + (1 - e) * 18}px`;
    const w = ctx.measureText(str).width;
    if (opt.gold) ctx.fillStyle = goldGrad(x - w / 2 - 50, x + w / 2 + 50, opt.shimmer || 0);
    else ctx.fillStyle = opt.color || '#fff';
    if (opt.glow) { ctx.shadowColor = opt.glowColor || 'rgba(255,200,110,0.75)'; ctx.shadowBlur = opt.glow; }
    ctx.fillText(str, x, y + (1 - e) * (opt.rise ?? 20));
    ctx.restore();
  }

  // ---------- תמונות ----------
  const IMGS = C.photos.map((p) => { const im = new Image(); im.ok = false; im.onload = () => (im.ok = true); im.src = p.file; return im; });
  const imgsReady = Promise.all(IMGS.map((im) => new Promise((r) => { if (im.complete) r(); else { im.onload = () => { im.ok = true; r(); }; im.onerror = () => r(); } })));

  // ---------- גרעין פילם ----------
  const grain = document.createElement('canvas'); grain.width = grain.height = 256;
  { const g = grain.getContext('2d'); const d = g.createImageData(256, 256);
    for (let i = 0; i < d.data.length; i += 4) { const v = rnd(i * 0.37) * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0); }
  const grainPat = ctx.createPattern(grain, 'repeat');

  // ---------- שכבות כלליות ----------
  function background(t) {
    // צבע הרקע זז בין הסצנות: כחול לילה → זהב חם במשפחה ובסיום
    const warm = Math.max(env(t, TL.family.a, TL.family.b, 1.5, 1), seg(t, TL.finale.a, TL.finale.a + 2) * 0.6);
    const g = ctx.createRadialGradient(W / 2, H * 0.45, 50, W / 2, H / 2, W * 0.75);
    g.addColorStop(0, `rgb(${lerp(18, 48, warm)},${lerp(26, 28, warm)},${lerp(52, 22, warm)})`);
    g.addColorStop(1, '#020205');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function bokeh(t, amt) {
    if (amt <= 0) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 46; i++) {
      const sp = 8 + rnd(i) * 22, r = 20 + rnd(i + 9) * 70;
      const x = ((rnd(i + 3) * (W + 300) + t * sp * (rnd(i + 5) - 0.4)) % (W + 300) + W + 300) % (W + 300) - 150;
      const y = ((rnd(i + 7) * (H + 300) - t * sp) % (H + 300) + H + 300) % (H + 300) - 150;
      const a = (0.05 + 0.08 * rnd(i + 11)) * (0.6 + 0.4 * Math.sin(t * 0.8 + i)) * amt;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const hue = rnd(i + 13) < 0.75 ? '255,196,110' : '140,170,255';
      g.addColorStop(0, `rgba(${hue},${a})`); g.addColorStop(0.7, `rgba(${hue},${a * 0.5})`); g.addColorStop(1, `rgba(${hue},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
  function dust(t, amt) {
    if (amt <= 0) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 220; i++) {
      const x = (rnd(i * 2.1) * W + Math.sin(t * 0.3 + i) * 40 + t * 6) % W;
      const y = ((rnd(i * 3.3) * H - t * (10 + rnd(i) * 25)) % H + H) % H;
      const tw = 0.5 + 0.5 * Math.sin(t * (1 + rnd(i + 1) * 3) + i);
      ctx.fillStyle = `rgba(255,220,150,${0.55 * tw * amt})`;
      ctx.fillRect(x, y, 1.5 + rnd(i + 4) * 2, 1.5 + rnd(i + 4) * 2);
    }
    ctx.restore();
  }
  // הבזק אור חם (light leak) שמכסה את המעברים
  function lightLeak(t) {
    let a = 0, side = 0;
    for (const [i, h] of HITS.entries()) { const d = t - h; if (d > -0.35 && d < 1.4) { a = Math.max(a, d < 0 ? (d + 0.35) / 0.35 : Math.exp(-d * 2.6)); side = i; } }
    if (a <= 0.01) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const x = side % 2 ? W * 0.85 : W * 0.15;
    const g = ctx.createRadialGradient(x, H * 0.3, 0, x, H * 0.3, W * 0.8);
    g.addColorStop(0, `rgba(255,190,110,${0.85 * a})`); g.addColorStop(0.35, `rgba(255,110,60,${0.35 * a})`); g.addColorStop(1, 'rgba(255,80,40,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = `rgba(255,245,225,${0.5 * a * a})`; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  function shake(t) {
    let s = 0; for (const h of HITS) { const d = t - h; if (d >= 0 && d < 0.8) s += Math.exp(-d * 6) * 14; }
    return [Math.sin(t * 91) * s, Math.cos(t * 77) * s];
  }
  function letterbox(k) {
    if (k <= 0) return; const h = 120 * eio(k);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, h); ctx.fillRect(0, H - h, W, h);
  }
  function finish(t) {
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.72);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.78)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.globalAlpha = 0.07; ctx.globalCompositeOperation = 'overlay';
    ctx.translate(-rnd(Math.floor(t * 30)) * 256, -rnd(Math.floor(t * 30) + 0.5) * 256);
    ctx.fillStyle = grainPat; ctx.fillRect(0, 0, W + 256, H + 256); ctx.restore();
    // פתיחה מהשחור וסגירה לשחור
    const k = Math.max(1 - seg(t, 0, 1.2), seg(t, TOTAL - 1.6, TOTAL));
    if (k > 0) { ctx.fillStyle = `rgba(0,0,0,${k})`; ctx.fillRect(0, 0, W, H); }
  }

  // ---------- סצנה 1: פתיחה ----------
  function sOpen(t) {
    const L = C.opening; const d = 9 / L.length;
    L.forEach((line, i) => {
      const a = 0.9 + i * d, b = a + d - 0.4;
      ctx.save(); ctx.globalAlpha = 1 - seg(t, b - 0.7, b);
      revealText(line, W / 2, H / 2, SERIF(300, 84), seg(t, a, a + 1.8), { color: '#f2ead8', glow: 18, spacing: 2 });
      ctx.restore();
    });
  }

  // ---------- סצנה 2: שם המנכ"ל ----------
  function sTitle(t, lt) {
    const k = seg(lt, 0.6, 2.2);
    // גל הדף
    const w = lt - 0.6;
    if (w > 0 && w < 2) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255,215,140,${(1 - w / 2) * 0.7})`; ctx.lineWidth = 6 * (1 - w / 2) + 1;
      ctx.beginPath(); ctx.arc(W / 2, H / 2, expo(w / 2) * 1100, 0, 7); ctx.stroke(); ctx.restore();
    }
    // פיצוץ חלקיקים מהמרכז
    if (w > 0) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 160; i++) {
        const ang = rnd(i + 0.2) * 6.283, sp = 300 + rnd(i + 0.7) * 900, dd = sp * (1 - Math.exp(-w * 1.6)) / 1.6;
        const a = Math.max(0, 1 - w / (1.6 + rnd(i) * 2));
        ctx.fillStyle = `rgba(255,${200 + rnd(i) * 55},${120 + rnd(i + 1) * 100},${a})`;
        ctx.beginPath(); ctx.arc(W / 2 + Math.cos(ang) * dd, H / 2 + Math.sin(ang) * dd * 0.7, 1.5 + rnd(i + 3) * 2.5, 0, 7); ctx.fill();
      }
      ctx.restore();
    }
    // לנס פלייר שחוצה את המסך
    const fx = lerp(-300, W + 300, eio(seg(lt, 0.8, 4)));
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const fl = ctx.createRadialGradient(fx, H / 2 - 40, 0, fx, H / 2 - 40, 380);
    fl.addColorStop(0, 'rgba(255,240,210,0.55)'); fl.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = fl; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,225,170,0.35)'; ctx.fillRect(0, H / 2 - 42, W, 4);
    ctx.restore();
    const scale = lerp(1.12, 1, eout(k)) + lt * 0.006;
    ctx.save(); ctx.translate(W / 2, H / 2 - 40); ctx.scale(scale, scale);
    revealText(C.name, 0, 0, SERIF(900, 190), k, { gold: true, shimmer: lt * 0.18, glow: 40, spacing: 4 });
    ctx.restore();
    if (C.role) revealText(C.role, W / 2, H / 2 - 190, SANS(300, 44), seg(lt, 1.8, 3), { color: '#f0c878', spacing: 10 });
    revealText('יום הולדת שמח', W / 2, H / 2 + 120, SANS(300, 56), seg(lt, 2.4, 3.6), { color: '#f6e7c8', spacing: 14 });
    const lw = 520 * eio(seg(lt, 2.2, 3.4));
    ctx.fillStyle = goldGrad(W / 2 - lw, W / 2 + lw, lt * 0.2); ctx.fillRect(W / 2 - lw / 2, H / 2 + 72, lw, 2);
  }

  // ---------- סצנה 3: הגלובוס ----------
  const DEG = Math.PI / 180;
  const SPH = []; { const N = 1500, ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) { const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y); SPH.push([Math.asin(y), ((i * ga) % 6.283) - Math.PI]); } }
  function project(lat, lon, lat0, lon0, R, cx, cy) {
    const cosc = Math.sin(lat0) * Math.sin(lat) + Math.cos(lat0) * Math.cos(lat) * Math.cos(lon - lon0);
    const x = R * Math.cos(lat) * Math.sin(lon - lon0);
    const y = R * (Math.cos(lat0) * Math.sin(lat) - Math.sin(lat0) * Math.cos(lat) * Math.cos(lon - lon0));
    return [cx + x, cy - y, cosc];
  }
  const toV = (lat, lon) => [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  function sGlobe(t, lt) {
    const cx = 700, cy = 560, R = 400 * lerp(0.85, 1, eout(seg(lt, 0, 2)));
    const O = C.offices, hq = O[0];
    const lon0 = (hq.lon - 70 + lt * 9) * DEG, lat0 = 18 * DEG;
    // הילה
    const hal = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.35);
    hal.addColorStop(0, 'rgba(90,150,255,0.25)'); hal.addColorStop(1, 'rgba(90,150,255,0)');
    ctx.fillStyle = hal; ctx.beginPath(); ctx.arc(cx, cy, R * 1.35, 0, 7); ctx.fill();
    const body = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, 10, cx, cy, R);
    body.addColorStop(0, 'rgba(40,70,140,0.55)'); body.addColorStop(1, 'rgba(5,10,30,0.9)');
    ctx.fillStyle = body; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
    for (const [la, lo] of SPH) {
      const [x, y, c] = project(la, lo, lat0, lon0, R, cx, cy); if (c <= 0) continue;
      ctx.fillStyle = `rgba(150,190,255,${0.15 + 0.6 * c})`; ctx.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
    }
    // קשתות מהמטה לכל משרד
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    const A = toV(hq.lat * DEG, hq.lon * DEG);
    O.slice(1).forEach((o, i) => {
      const p = eio(seg(lt, 2 + i * 0.7, 3.6 + i * 0.7)); if (p <= 0) return;
      const B = toV(o.lat * DEG, o.lon * DEG);
      const om = Math.acos(clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1));
      let prev = null;
      const n = 60;
      for (let s = 0; s <= n * p; s++) {
        const u = s / n, sa = Math.sin((1 - u) * om) / Math.sin(om), sb = Math.sin(u * om) / Math.sin(om);
        const v = [A[0] * sa + B[0] * sb, A[1] * sa + B[1] * sb, A[2] * sa + B[2] * sb];
        const lat = Math.asin(v[2]), lon = Math.atan2(v[1], v[0]);
        const [x0, y0, c] = project(lat, lon, lat0, lon0, R, cx, cy);
        const lift = 1 + 0.28 * Math.sin(Math.PI * u) * Math.min(1, om);
        const x = cx + (x0 - cx) * lift, y = cy + (y0 - cy) * lift;
        if (prev && (c > -0.15)) {
          ctx.strokeStyle = `rgba(255,205,120,${0.9 * clamp(c + 0.4)})`; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(x, y); ctx.stroke();
        }
        prev = [x, y];
      }
    });
    ctx.restore();
    // נעצים
    O.forEach((o, i) => {
      const show = i === 0 ? seg(lt, 1, 1.6) : seg(lt, 3.4 + (i - 1) * 0.7, 3.9 + (i - 1) * 0.7); if (show <= 0) return;
      const [x, y, c] = project(o.lat * DEG, o.lon * DEG, lat0, lon0, R, cx, cy); if (c <= 0.05) return;
      const pulse = (lt * 0.8 + i * 0.13) % 1;
      ctx.save(); ctx.globalAlpha = show * clamp(c * 2);
      ctx.strokeStyle = `rgba(255,210,130,${1 - pulse})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 6 + pulse * 26, 0, 7); ctx.stroke();
      ctx.fillStyle = i === 0 ? '#fff3c4' : '#ffc96b'; ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 20;
      ctx.beginPath(); ctx.arc(x, y, i === 0 ? 8 : 5, 0, 7); ctx.fill();
      ctx.font = SANS(700, i === 0 ? 30 : 22); ctx.fillStyle = '#fff'; ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.shadowBlur = 8; ctx.shadowColor = '#000';
      ctx.fillText(o.city, x, y - 22); ctx.restore();
    });
    // טקסט ונתונים
    const tx = 1480;
    revealText(`מ${hq.city}`, tx, 250, SERIF(300, 60), seg(lt, 0.8, 2.2), { color: '#f2ead8' });
    revealText('לעולם כולו', tx, 330, SERIF(900, 96), seg(lt, 1.4, 2.8), { gold: true, shimmer: lt * 0.15, glow: 24 });
    C.stats.forEach((s, i) => {
      const a = 5 + i * 1.2, k = seg(lt, a, a + 0.8);
      const v = Math.round(s.value * expo(seg(lt, a, a + 2.4)));
      const y = 520 + i * 150;
      revealText(v.toLocaleString('en-US') + (i === 1 ? '+' : ''), tx, y, SERIF(900, 92), k, { gold: true, glow: 18, blur: false, rise: 30 });
      revealText(s.label, tx, y + 62, SANS(300, 34), seg(lt, a + 0.3, a + 1.1), { color: '#d9dfef', spacing: 6 });
    });
  }

  // ---------- סצנה 3 (חלופה): מי הוא, מילה אחרי מילה ----------
  function burst(cx, cy, w, seed, n = 120, spread = 700) {
    if (w <= 0 || w > 2.5) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(255,215,140,${Math.max(0, 1 - w / 1.6) * 0.6})`; ctx.lineWidth = 4 * Math.max(0, 1 - w / 1.6) + 1;
    ctx.beginPath(); ctx.arc(cx, cy, expo(w / 1.6) * 900, 0, 7); ctx.stroke();
    for (let i = 0; i < n; i++) {
      const ang = rnd(seed + i * 1.3) * 6.283, sp = spread * (0.4 + rnd(seed + i * 2.7)), d = sp * (1 - Math.exp(-w * 2)) / 2;
      const a = Math.max(0, 1 - w / (1.2 + rnd(i) * 1.3));
      ctx.fillStyle = `rgba(255,${200 + rnd(i) * 55},${120 + rnd(i + 1) * 100},${a})`;
      ctx.beginPath(); ctx.arc(cx + Math.cos(ang) * d, cy + Math.sin(ang) * d * 0.6, 1.5 + rnd(seed + i) * 2.5, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
  function sValues(t, lt) {
    const n = VALUES.length, allAt = n * VAL_SEC;
    VALUES.forEach((v, i) => {
      const a = i * VAL_SEC, la = lt - a;
      if (la < 0 || la > VAL_SEC + 0.6) return;
      burst(W / 2, H / 2 - 60, la, i * 50 + 3);
      const out = seg(la, VAL_SEC - 0.4, VAL_SEC + 0.4);
      ctx.save(); ctx.globalAlpha *= 1 - out;
      ctx.translate(W / 2, H / 2 - 60); const sc = lerp(1.25, 1, eout(seg(la, 0, 0.9))) + la * 0.02 + out * 0.4; ctx.scale(sc, sc);
      if (out > 0) ctx.filter = `blur(${out * 20}px)`;
      revealText(v.word, 0, 0, SERIF(900, 280), seg(la, 0, 0.7), { gold: true, glow: 50, shimmer: lt * 0.25, rise: 0 });
      ctx.restore();
      ctx.save(); ctx.globalAlpha *= 1 - out;
      revealText(v.line, W / 2, H / 2 + 150, SERIF(300, 60), seg(la, 0.7, 1.7), { color: '#f6ead2', glow: 12 });
      ctx.restore();
    });
    const k = seg(lt, allAt, allAt + 1);
    if (k > 0) {
      const gap = 340, x0 = W / 2 + ((n - 1) * gap) / 2;
      VALUES.forEach((v, i) => revealText(v.word, x0 - i * gap, H / 2 - 20, SERIF(900, 120), seg(lt, allAt + i * 0.15, allAt + 0.8 + i * 0.15), { gold: true, glow: 30, shimmer: lt * 0.2 }));
      for (let i = 0; i < n - 1; i++) { ctx.save(); ctx.globalAlpha *= k; ctx.fillStyle = '#f0c878'; ctx.beginPath(); ctx.arc(x0 - (i + 0.5) * gap, H / 2 - 20, 7, 0, 7); ctx.fill(); ctx.restore(); }
    }
  }

  // ---------- סצנה: הרשת (נתבים, מתגים, שרתים) ----------
  const NODES = (() => { const out = [], types = ['router', 'switch', 'server'];
    for (let i = 0; i < 20; i++) { const ring = i < 8 ? 0 : 1, k = ring ? (i - 8) / 12 : i / 8;
      const ang = k * 6.283 + (ring ? 0.26 : 0) - Math.PI / 2, r = ring ? 430 : 250;
      out.push({ x: W / 2 + Math.cos(ang) * r * 1.55, y: H / 2 + 20 + Math.sin(ang) * r * 0.72, type: types[i % 3], ring, i }); }
    return out; })();
  const NET_LABEL = { router: 'נתב', switch: 'מתג', server: 'שרת' };
  function nodeIcon(n, a, lt) {
    ctx.save(); ctx.globalAlpha *= a; ctx.translate(n.x, n.y);
    const led = (j) => (Math.sin(lt * 9 + n.i * 3 + j * 2) > 0 ? '#7CFFB2' : '#1f5c3a');
    ctx.strokeStyle = '#7fd6ff'; ctx.lineWidth = 2; ctx.fillStyle = 'rgba(10,30,60,0.85)';
    ctx.shadowColor = '#3fb6ff'; ctx.shadowBlur = 18;
    if (n.type === 'router') {
      ctx.beginPath(); ctx.arc(0, 0, 26, 0, 7); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
      for (let j = 0; j < 4; j++) { ctx.save(); ctx.rotate(j * Math.PI / 2 + Math.PI / 4); ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(18, 0); ctx.moveTo(13, -5); ctx.lineTo(18, 0); ctx.lineTo(13, 5); ctx.stroke(); ctx.restore(); }
    } else if (n.type === 'switch') {
      roundRect(-38, -14, 76, 28, 6); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
      for (let j = 0; j < 6; j++) { ctx.fillStyle = led(j); ctx.fillRect(-30 + j * 11, -4, 7, 8); }
    } else {
      for (let j = 0; j < 3; j++) { roundRect(-24, -30 + j * 20, 48, 17, 3); ctx.fillStyle = 'rgba(10,30,60,0.85)'; ctx.fill(); ctx.stroke();
        ctx.shadowBlur = 0; ctx.fillStyle = led(j); ctx.beginPath(); ctx.arc(14, -21.5 + j * 20, 3, 0, 7); ctx.fill(); }
    }
    ctx.shadowBlur = 0; ctx.font = SANS(300, 18); ctx.fillStyle = 'rgba(190,225,255,0.8)'; ctx.textAlign = 'center'; ctx.direction = 'rtl';
    ctx.fillText(NET_LABEL[n.type], 0, n.type === 'server' ? 52 : 46);
    ctx.restore();
  }
  function sNet(t, lt) {
    const N = C.network, cx = W / 2, cy = H / 2 + 20;
    // רשת טכנולוגית ברקע
    ctx.save(); ctx.strokeStyle = 'rgba(80,170,255,0.07)'; ctx.lineWidth = 1;
    for (let x = (lt * 20) % 60; x < W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    // גשם בינארי בצדדים
    ctx.font = '20px monospace'; ctx.textAlign = 'center';
    for (let c = 0; c < 26; c++) {
      const x = c < 13 ? 30 + c * 22 : W - 30 - (c - 13) * 22, sp = 120 + rnd(c) * 200;
      for (let r = 0; r < 14; r++) {
        const y = ((rnd(c + 50) * H + lt * sp - r * 26) % (H + 400) + H + 400) % (H + 400) - 200;
        ctx.fillStyle = `rgba(120,255,180,${(r === 0 ? 0.6 : 0.25 * (1 - r / 14)) * (1 - Math.abs(c < 13 ? c : c - 13) / 14)})`;
        ctx.fillText(rnd(c * 31 + r + Math.floor(lt * 8)) > 0.5 ? '1' : '0', x, y);
      }
    }
    ctx.restore();
    // קווים: כל צומת לאמצע, וכמה בין צמתים
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    const links = [];
    NODES.forEach((n, i) => { links.push([n, { x: cx, y: cy }, 1.4 + i * 0.12]); if (n.ring) links.push([n, NODES[(i - 8) % 8], 2.2 + i * 0.1]); });
    for (const [a, b, st] of links) {
      const k = eio(seg(lt, st, st + 0.9)); if (k <= 0) continue;
      const ex = lerp(a.x, b.x, k), ey = lerp(a.y, b.y, k);
      const gold = seg(lt, 8, 10);
      ctx.strokeStyle = `rgba(${lerp(90, 255, gold)},${lerp(190, 205, gold)},${lerp(255, 120, gold)},0.45)`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(ex, ey); ctx.stroke();
      // חבילות מידע שזורמות פנימה
      if (k >= 1) for (let q = 0; q < 3; q++) {
        const u = ((lt * 0.55 + q / 3 + rnd(st * 10)) % 1);
        const px = lerp(a.x, b.x, u), py = lerp(a.y, b.y, u);
        const g = ctx.createRadialGradient(px, py, 0, px, py, 12);
        g.addColorStop(0, gold > 0.5 ? 'rgba(255,230,160,0.95)' : 'rgba(170,240,255,0.95)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(px - 12, py - 12, 24, 24);
      }
    }
    ctx.restore();
    NODES.forEach((n, i) => nodeIcon(n, eout(seg(lt, 0.3 + i * 0.07, 0.9 + i * 0.07)), lt));
    // הצומת המרכזי: אמין
    const ck = back(seg(lt, 1, 2));
    if (ck > 0) {
      const pulse = (lt * 0.9) % 1;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let r = 0; r < 2; r++) { const pp = (pulse + r * 0.5) % 1; ctx.strokeStyle = `rgba(255,210,130,${(1 - pp) * 0.6})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, 100 + pp * 160, 0, 7); ctx.stroke(); }
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 200); g.addColorStop(0, 'rgba(255,200,110,0.5)'); g.addColorStop(1, 'rgba(255,160,60,0)');
      ctx.fillStyle = g; ctx.fillRect(cx - 200, cy - 200, 400, 400); ctx.restore();
      ctx.save(); ctx.translate(cx, cy); ctx.scale(ck, ck);
      ctx.fillStyle = 'rgba(15,20,40,0.92)'; ctx.strokeStyle = '#f0c878'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 96, 0, 7); ctx.fill(); ctx.stroke();
      ctx.restore();
      revealText(C.firstName, cx, cy - 4, SERIF(900, 68), seg(lt, 1.4, 2.2), { gold: true, glow: 20, shimmer: lt * 0.3, rise: 0 });
    }
    revealText(N.title, W / 2, 120, SERIF(900, 76), seg(lt, 2, 3.4), { gold: true, glow: 26, shimmer: lt * 0.2 });
    // שורת סטטוס
    N.status.forEach(([k, v], i) => {
      const a = 8.5 + i * 2.4, x = W / 2 + (1 - i) * 420, y = H - 110, kk = seg(lt, a, a + 0.6);
      if (kk <= 0) return;
      ctx.save(); ctx.globalAlpha *= eout(kk);
      ctx.fillStyle = 'rgba(5,20,15,0.75)'; ctx.strokeStyle = 'rgba(124,255,178,0.6)'; ctx.lineWidth = 2;
      roundRect(x - 195, y - 42, 390, 84, 14); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#7CFFB2'; ctx.beginPath(); ctx.arc(x + 172, y, 7, 0, 7); ctx.fill();
      ctx.restore();
      revealText(k, x + 45, y, SANS(300, 30), kk, { color: '#c8ffe0', blur: false, rise: 0 });
      const typed = v === '∞' ? v : v.slice(0, Math.ceil(v.length * seg(lt, a + 0.3, a + 0.9)));
      revealText(typed, x - 115, y, SERIF(900, v === '∞' ? 60 : 44), seg(lt, a + 0.3, a + 0.7), { gold: true, glow: 18, blur: false, rise: 0 });
    });
  }

  // ---------- סצנה 4: מסע בתמונות ----------
  function drawCover(im, x, y, w, h, zoom, px, py) {
    const ir = im.width / im.height, r = w / h;
    let sw, sh; if (ir > r) { sh = im.height; sw = sh * r; } else { sw = im.width; sh = sw / r; }
    sw /= zoom; sh /= zoom;
    const sx = (im.width - sw) * (0.5 + px * 0.5), sy = (im.height - sh) * (0.5 + py * 0.5);
    ctx.drawImage(im, sx, sy, sw, sh, x, y, w, h);
  }
  function placeholder(i, x, y, w, h) {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, `hsl(${30 + i * 40},35%,38%)`); g.addColorStop(1, `hsl(${220 + i * 25},30%,18%)`);
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.arc(x + w / 2, y + h * 0.4, h * 0.14, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + w / 2, y + h * 0.86, h * 0.28, h * 0.25, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = SANS(300, 26); ctx.textAlign = 'center'; ctx.direction = 'rtl';
    ctx.fillText(`החליפו בתמונה: ${C.photos[i].file}`, x + w / 2, y + h - 30);
  }
  function sPhotos(t, lt) {
    const n = C.photos.length;
    for (let i = 0; i < n; i++) {
      const a = i * PHOTO_SEC, la = lt - a;
      if (la < -0.6 || la > PHOTO_SEC + 0.6) continue;
      const alpha = env(lt, a - 0.5, a + PHOTO_SEC + 0.5, 0.9, 0.9);
      const p = IMGS[i], P = C.photos[i], u = clamp((la + 0.5) / (PHOTO_SEC + 1));
      ctx.save(); ctx.globalAlpha = alpha;
      // רקע: אותה תמונה מטושטשת ומוגדלת
      if (p.ok) { ctx.filter = 'blur(28px) brightness(0.45) saturate(1.2)'; drawCover(p, -60, -60, W + 120, H + 120, 1.1 + u * 0.1, 0, 0); ctx.filter = 'none'; }
      // השנה, ענקית ומאחור
      ctx.font = SERIF(900, 420); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 2; ctx.strokeStyle = `rgba(240,200,120,${0.35})`;
      const yx = W / 2 + (i % 2 ? -1 : 1) * (420 - u * 160);
      if (P.year) ctx.strokeText(P.year, yx, H / 2 - 30);
      // פולארויד
      const portrait = p.ok && p.width < p.height, fw = portrait ? 510 : 760, fh = portrait ? 680 : 560, fy = P.fy || 0, rot = (i % 2 ? -1 : 1) * (2.5 - u * 1.5) * DEG;
      const ent = back(seg(la, -0.5, 0.6));
      ctx.translate(W / 2 + (i % 2 ? 1 : -1) * 150, H / 2 - (portrait ? 50 : 10) + (1 - ent) * 80); ctx.rotate(rot);
      ctx.scale(0.92 + ent * 0.08, 0.92 + ent * 0.08);
      ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 20;
      ctx.fillStyle = '#f7f3ea'; ctx.fillRect(-fw / 2 - 26, -fh / 2 - 26, fw + 52, fh + 140);
      ctx.shadowColor = 'transparent';
      ctx.save(); ctx.beginPath(); ctx.rect(-fw / 2, -fh / 2, fw, fh); ctx.clip();
      if (p.ok) drawCover(p, -fw / 2, -fh / 2, fw, fh, 1 + u * 0.14, P.fx !== undefined ? P.fx : (i % 2 ? 0.3 : -0.3) * u, clamp(fy - 0.15 * u, -1, 1));
      else placeholder(i, -fw / 2, -fh / 2, fw, fh);
      // הבהוב חם על התמונה
      const sh = ctx.createLinearGradient(-fw, 0, fw, 0); const sp = lerp(-0.2, 1.2, u);
      sh.addColorStop(clamp(sp - 0.15), 'rgba(255,230,180,0)'); sh.addColorStop(clamp(sp), 'rgba(255,230,180,0.18)'); sh.addColorStop(clamp(sp + 0.15), 'rgba(255,230,180,0)');
      ctx.fillStyle = sh; ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
      ctx.restore();
      ctx.fillStyle = '#2b2418'; ctx.font = SERIF(700, 40); ctx.direction = 'rtl'; ctx.textAlign = 'center';
      ctx.globalAlpha = alpha * seg(la, 0.4, 1.2);
      ctx.fillText(P.text, 0, fh / 2 + 62);
      ctx.restore();
    }
    // שבלונת ציר זמן למטה
    const prog = clamp(lt / (n * PHOTO_SEC));
    ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(360, H - 70, W - 720, 2);
    ctx.fillStyle = goldGrad(360, W - 360, t * 0.2); ctx.fillRect(W - 360 - (W - 720) * prog, H - 70, (W - 720) * prog, 2);
    C.photos.forEach((P, i) => {
      const x = W - 360 - (W - 720) * (i + 0.5) / n, on = lt > i * PHOTO_SEC;
      ctx.fillStyle = on ? '#ffd88a' : 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(x, H - 69, on ? 6 : 4, 0, 7); ctx.fill();
      if (P.year) { ctx.font = SANS(300, 20); ctx.textAlign = 'center'; ctx.fillText(P.year, x, H - 40); }
    });
  }

  // ---------- סצנה 5: ברכות ולב של שמות ----------
  // חלוקה שווה של קו המתאר של הלב
  const HEART_TH = (() => { const pts = [], L = [0]; let prev = null;
    for (let i = 0; i <= 2000; i++) { const th = (i / 2000) * 6.283, x = 16 * Math.pow(Math.sin(th), 3), y = 13 * Math.cos(th) - 5 * Math.cos(2 * th) - 2 * Math.cos(3 * th) - Math.cos(4 * th);
      if (prev) L.push(L[L.length - 1] + Math.hypot(x - prev[0], y - prev[1])); prev = [x, y]; pts.push(th); }
    const out = [], tot = L[L.length - 1]; let j = 0;
    for (let k = 0; k < 900; k++) { const want = (k / 900) * tot; while (L[j] < want) j++; out.push(pts[j]); } return out; })();
  function card(m, x, y, s, a) {
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.scale(s, s);
    const w = 980, h = 250;
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 40;
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; roundRect(-w / 2, -h / 2, w, h, 28); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(240,200,120,0.6)'; ctx.lineWidth = 2; roundRect(-w / 2, -h / 2, w, h, 28); ctx.stroke();
    ctx.font = SERIF(900, 120); ctx.fillStyle = 'rgba(240,200,120,0.35)'; ctx.textAlign = 'center'; ctx.fillText('"', isHeb(m.text) ? w / 2 - 60 : -w / 2 + 60, -10);
    ctx.direction = isHeb(m.text) ? 'rtl' : 'ltr'; ctx.textBaseline = 'middle';
    ctx.font = SERIF(700, m.text.length > 34 ? 44 : 52); ctx.fillStyle = '#fff'; ctx.fillText(m.text, 0, -22);
    ctx.direction = isHeb(m.from) ? 'rtl' : 'ltr';
    ctx.font = SANS(300, 30); ctx.fillStyle = '#f0c878'; ctx.fillText('— ' + m.from, 0, 58);
    ctx.restore();
  }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function sMsgs(t, lt) {
    const M = C.messages, d = 13.6 / M.length;
    M.forEach((m, i) => {
      const a = 0.4 + i * d, la = lt - a; if (la < 0 || la > d) return;
      const k = eout(seg(la, 0, 0.8)), out = seg(la, d - 0.6, d);
      const side = i % 2 ? 1 : -1;
      const x = W / 2 + side * lerp(260, 120, k) - side * out * 80, y = H / 2 + (i % 3 - 1) * 70;
      card(m, x, y, lerp(0.7, 1, k) + out * 0.5 + la * 0.01, k * (1 - out));
    });
    // לב של שמות
    const hs = TL.msgs.a + 14.5;
    const hk = seg(t, hs - 0.6, hs + 3);
    if (hk <= 0) return;
    // לב זוהר מאחור
    const hp = (s) => { ctx.beginPath(); for (let i = 0; i <= 100; i++) { const th = (i / 100) * 6.283;
      const x = W / 2 + 16 * Math.pow(Math.sin(th), 3) * s, y = H / 2 - 40 - (13 * Math.cos(th) - 5 * Math.cos(2 * th) - 2 * Math.cos(3 * th) - Math.cos(4 * th)) * s;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.closePath(); };
    const N = 90, pulse = 1 + 0.05 * Math.max(0, Math.sin((t - hs) * 6.5)) * seg(t, hs + 2.5, hs + 3);
    ctx.save(); ctx.globalAlpha = seg(t, hs - 0.6, hs);
    const gk = seg(t, hs + 1.6, hs + 3);
    if (gk > 0) { ctx.save(); hp(22 * pulse); ctx.globalAlpha = 0.22 * gk; ctx.fillStyle = '#c0304a'; ctx.shadowColor = '#ff4d6d'; ctx.shadowBlur = 80; ctx.fill();
      ctx.globalAlpha = 0.8 * gk; ctx.lineWidth = 2; ctx.strokeStyle = '#f0c878'; hp(26 * pulse); ctx.stroke(); ctx.restore(); }
    for (let i = 0; i < N; i++) {
      // נקודות במרחק שווה לאורך קו הלב (ולא לפי הפרמטר, שמתקבץ למעלה)
      const th = HEART_TH[i * Math.floor(HEART_TH.length / N)], hx = 16 * Math.pow(Math.sin(th), 3), hy = -(13 * Math.cos(th) - 5 * Math.cos(2 * th) - 2 * Math.cos(3 * th) - Math.cos(4 * th));
      const tx = W / 2 + hx * 24 * pulse, ty = H / 2 - 40 + hy * 24 * pulse;
      const k = eio(clamp((hk - rnd(i) * 0.3) / 0.7));
      const ang = rnd(i + 2) * 6.283 + (1 - k) * 3, rr = (1 - k) * (500 + rnd(i + 3) * 700);
      const x = tx + Math.cos(ang) * rr, y = ty + Math.sin(ang) * rr;
      const nm = C.names[i % C.names.length];
      ctx.font = SANS(700, 20 + rnd(i + 5) * 8); ctx.textAlign = 'center'; ctx.direction = isHeb(nm) ? 'rtl' : 'ltr';
      ctx.fillStyle = `rgba(255,${190 + rnd(i) * 60},${130 + rnd(i + 1) * 80},${0.5 + 0.5 * k})`;
      ctx.shadowColor = 'rgba(255,120,120,0.8)'; ctx.shadowBlur = 12 * k;
      ctx.fillText(nm, x, y);
    }
    ctx.restore();
    revealText(C.heartLine || 'מכל העובדים. מכל העולם.', W / 2, H - 110, SERIF(700, 50), seg(t, hs + 2.2, hs + 3.4), { gold: true, glow: 20, shimmer: t * 0.2 });
  }

  // ---------- סצנה 6: המשפחה ----------
  function candle(t, x, y) {
    ctx.save();
    ctx.fillStyle = '#efe4cf'; ctx.fillRect(x - 14, y, 28, 120);
    const fl = Math.sin(t * 13) * 0.08 + Math.sin(t * 7.3) * 0.06 + Math.sin(t * 23) * 0.04;
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y - 30, 0, x, y - 30, 420);
    g.addColorStop(0, `rgba(255,190,100,${0.45 + fl})`); g.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = g; ctx.fillRect(x - 420, y - 450, 840, 840);
    ctx.translate(x, y - 6); ctx.rotate(fl * 0.4); ctx.scale(1, 1 + fl);
    const f = ctx.createRadialGradient(0, -22, 2, 0, -22, 34);
    f.addColorStop(0, 'rgba(255,255,235,1)'); f.addColorStop(0.4, 'rgba(255,210,110,0.95)'); f.addColorStop(1, 'rgba(255,120,30,0)');
    ctx.fillStyle = f; ctx.beginPath(); ctx.moveTo(0, -70); ctx.quadraticCurveTo(18, -20, 0, 0); ctx.quadraticCurveTo(-18, -20, 0, -70); ctx.fill();
    ctx.restore();
  }
  function sFamily(t, lt) {
    candle(t, W / 2, H - 260 + (1 - eout(seg(lt, 0, 2))) * 60);
    const L = C.family.lines;
    L.forEach((line, i) => {
      const a = 1 + i * 3;
      revealText(line, W / 2, 260 + i * 105, SERIF(i === L.length - 1 ? 900 : 300, i === L.length - 1 ? 82 : 66), seg(lt, a, a + 2),
        i === L.length - 1 ? { gold: true, glow: 30, shimmer: lt * 0.1 } : { color: '#f8eedc', glow: 14 });
    });
    revealText(C.family.from, W / 2, 260 + L.length * 105 + 10, SANS(300, 34), seg(lt, 1 + L.length * 3, 2.5 + L.length * 3), { color: '#f0c878', spacing: 3 });
  }

  // ---------- סצנה 7: הסיום ----------
  const FW = Array.from({ length: 16 }, (_, i) => ({ t: 0.2 + i * 0.85 + rnd(i) * 0.4, x: 260 + rnd(i + 1) * (W - 520), y: 160 + rnd(i + 2) * 380, hue: [45, 40, 350, 200, 50, 30][i % 6] }));
  function fireworks(lt) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    FW.forEach((f, j) => {
      const d = lt - f.t;
      if (d < -0.8 || d > 2.6) return;
      if (d < 0) { // שובל עולה
        const k = (d + 0.8) / 0.8, y = lerp(H + 20, f.y, eout(k));
        ctx.strokeStyle = `hsla(${f.hue},100%,80%,0.9)`; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(f.x, y); ctx.lineTo(f.x, y + 60); ctx.stroke(); return;
      }
      if (d < 0.25) { const fl = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 260); fl.addColorStop(0, `hsla(${f.hue},100%,85%,${0.6 * (1 - d / 0.25)})`); fl.addColorStop(1, 'hsla(0,0%,0%,0)'); ctx.fillStyle = fl; ctx.fillRect(f.x - 260, f.y - 260, 520, 520); }
      const pos = (dd, ang, sp) => { const r = sp * (1 - Math.exp(-dd * 2.2)) / 2.2; return [f.x + Math.cos(ang) * r, f.y + Math.sin(ang) * r + 70 * dd * dd]; };
      for (let i = 0; i < 90; i++) {
        const ang = (i / 90) * 6.283 + rnd(j * 99 + i) * 0.1, sp = 380 + rnd(j * 7 + i) * 260;
        const a = Math.max(0, 1 - d / 2.4) * (0.7 + 0.3 * Math.sin(d * 30 + i));
        const [x1, y1] = pos(d, ang, sp), [x0, y0] = pos(Math.max(0, d - 0.12), ang, sp);
        ctx.strokeStyle = `hsla(${f.hue + rnd(i) * 20},100%,${70 + rnd(i + 1) * 25}%,${a})`; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
    });
    ctx.restore();
  }
  function confetti(lt) {
    const cols = ['#ffd166', '#f4a261', '#ffffff', '#e9c46a', '#ef476f', '#8ecae6'];
    for (let i = 0; i < 260; i++) {
      const st = 0.4 + rnd(i) * 3, d = lt - st; if (d < 0) continue;
      const x = rnd(i + 1) * W + Math.sin(d * (1 + rnd(i + 2) * 2) + i) * 60;
      const y = -40 + d * (120 + rnd(i + 3) * 160); if (y > H + 40) continue;
      ctx.save(); ctx.translate(x, y); ctx.rotate(d * (2 + rnd(i + 4) * 4) + i);
      ctx.scale(1, Math.cos(d * (3 + rnd(i + 5) * 5)));
      ctx.fillStyle = cols[i % cols.length]; ctx.fillRect(-7, -4, 14, 8); ctx.restore();
    }
  }
  function sFinale(t, lt) {
    fireworks(lt);
    // הגיל, ענק ומאחור
    const ak = seg(lt, 1.2, 3.2);
    if (ak > 0 && C.age) {
      ctx.save(); ctx.globalAlpha = 0.9 * eout(ak);
      ctx.translate(W / 2, H / 2 - 20); const sc = lerp(1.6, 1, eout(ak)) + lt * 0.004; ctx.scale(sc, sc);
      ctx.font = SERIF(900, 640); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = goldGrad(-360, 360, lt * 0.15); ctx.globalAlpha *= 0.1; ctx.fillText(String(C.age), 0, 0);
      ctx.globalAlpha = 0.35 * eout(ak); ctx.lineWidth = 3; ctx.strokeStyle = goldGrad(-360, 360, lt * 0.15); ctx.strokeText(String(C.age), 0, 0);
      ctx.restore();
    }
    revealText(C.finale.title, W / 2, H / 2 - 90, SERIF(900, 150), seg(lt, 0.3, 1.8), { gold: true, glow: 40, shimmer: lt * 0.2, spacing: 2 });
    revealText(C.firstName, W / 2, H / 2 + 70, SERIF(700, 110), seg(lt, 1.3, 2.6), { color: '#fff', glow: 30 });
    revealText(C.finale.thanks, W / 2, H / 2 + 220, SERIF(700, 64), seg(lt, 4.5, 6), { gold: true, glow: 24, shimmer: lt * 0.2, spacing: 2 });
    revealText(C.company, W / 2, H / 2 + 310, SERIF(900, 72), seg(lt, 6, 7.5), { color: '#fff', glow: 30, spacing: 6 });
    confetti(lt);
  }

  // ---------- הרכבת פריים ----------
  const SC = { net: sNet, open: sOpen, title: sTitle, globe: VALUES ? sValues : sGlobe, photos: sPhotos, msgs: sMsgs, family: sFamily, finale: sFinale };
  function render(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over';
    background(t);
    const [sx, sy] = shake(t);
    ctx.setTransform(1, 0, 0, 1, sx, sy);
    bokeh(t, t < TL.title.a ? seg(t, 2, 8) * 0.6 : 1);
    for (const k in TL) {
      const { a, b } = TL[k]; if (t < a - 0.5 || t > b + 0.5) continue;
      ctx.save(); ctx.globalAlpha = env(t, a - 0.3, b + 0.3, 0.6, 0.6);
      SC[k](t, t - a); ctx.restore();
    }
    dust(t, 0.4 + 0.6 * seg(t, 3, 9));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    lightLeak(t);
    letterbox(Math.max(env(t, 0, TL.open.b + 0.5, 0.01, 1.2), env(t, TL.family.a - 0.4, TL.family.b, 1.2, 1.2)));
    finish(t);
  }

  window.renderFrame = render;
  window.READY = Promise.all([document.fonts.ready, imgsReady, ...['Frank Ruhl Libre', 'Heebo', 'Playfair Display'].flatMap((f) => [300, 700, 900].map((w) => document.fonts.load(`${w} 40px "${f}"`, 'אבג abc'))), document.fonts.load('700 40px "Noto Naskh Arabic"', 'كل عام')]);

  // ---------- מצב צפייה בדפדפן ----------
  if (!/render/.test(location.search)) {
    const btn = document.getElementById('play'), audio = new Audio('music.wav');
    window.READY.then(() => render(TL.title.a + 3));
    btn.onclick = () => {
      btn.style.display = 'none'; let start = performance.now(), useAudio = false;
      audio.play().then(() => (useAudio = true)).catch(() => {});
      const loop = () => {
        const t = useAudio ? audio.currentTime : (performance.now() - start) / 1000;
        render(Math.min(t, TOTAL)); if (t < TOTAL) requestAnimationFrame(loop); else btn.style.display = '';
      };
      loop();
    };
  } else document.getElementById('play').remove();
})();
