// מרנדר את הסרטון ל-MP4: פריים אחרי פריים בדפדפן, מוזיקה, ומרכיב עם ffmpeg.
// הרצה:   node birthday-ceo/render.js [out.mp4] [--fps 30] [--from 0 --to 20] [--preview]
// --preview: 960x540, 24fps – מהיר לבדיקה.  דרוש: playwright, ffmpeg, python3+numpy
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const preview = args.includes('--preview');
const OUT = path.resolve(args.find((a) => a.endsWith('.mp4')) || path.join(__dirname, 'birthday.mp4'));
const FPS = +opt('fps', preview ? 24 : 30);
const DIR = __dirname;

(async () => {
  const browser = await chromium.launch();
  const scale = preview ? 0.5 : 1;
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: scale });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto('file://' + path.join(DIR, 'index.html') + '?render=1');
  await page.evaluate(() => window.READY);
  const TL = await page.evaluate(() => window.TIMELINE);
  const from = +opt('from', 0), to = Math.min(+opt('to', TL.total), TL.total);
  console.log(`סרטון: ${TL.total.toFixed(1)} שניות. מרנדר ${from}–${to} ב-${FPS}fps${preview ? ' (תצוגה מקדימה)' : ''}`);

  const tl = path.join(DIR, 'timeline.json'), music = path.join(DIR, 'music.wav');
  fs.writeFileSync(tl, JSON.stringify(TL, null, 1));
  execFileSync('python3', [path.join(DIR, 'make-music.py'), tl, music], { stdio: 'inherit' });
  // קריינות (אם יש): מערבבים מעל המוזיקה
  const nar = await page.evaluate(() => window.CONFIG.narration || []);
  let audio = music;
  if (nar.length && !args.includes('--no-voice')) {
    const nj = path.join(DIR, 'narration.json'), st = path.join(DIR, 'soundtrack.wav');
    fs.writeFileSync(nj, JSON.stringify(nar));
    execFileSync('python3', [path.join(DIR, 'make-voice.py'), tl, nj, music, st], { stdio: 'inherit' });
    audio = st;
  }

  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-ss', String(from), '-t', String(to - from), '-i', audio,
    '-c:v', 'libx264', '-preset', preview ? 'veryfast' : 'slow', '-crf', preview ? '23' : '17', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', OUT], { stdio: ['pipe', 'inherit', 'inherit'] });
  const frames = Math.round((to - from) * FPS);
  const t0 = Date.now();
  for (let f = 0; f < frames; f++) {
    const t = from + f / FPS;
    await page.evaluate((t) => window.renderFrame(t), t);
    const buf = await page.screenshot({ type: 'jpeg', quality: 94 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    if (f % (FPS * 5) === 0) process.stdout.write(`\r${Math.round((f / frames) * 100)}%  (${((Date.now() - t0) / 1000).toFixed(0)} שנ')   `);
  }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  await browser.close();
  console.log(`\nמוכן: ${OUT}`);
})();
