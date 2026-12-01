// שלב 4: מצלם את הסצנות פריים-אחר-פריים ומקודד וידאו (בלי סאונד)
// node render.js OUT [--preview t1,t2,...]
'use strict';
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const { chromium } = require('playwright');
const OUT = path.resolve(process.argv[2]);
const TLJ = fs.readFileSync(path.join(OUT, 'timeline.json'), 'utf8');
fs.writeFileSync(path.join(__dirname, 'scene/timeline.js'), 'window.TL = ' + TLJ + ';\n');
const TL = JSON.parse(TLJ);
(async () => {
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
  await page.goto('file://' + path.join(__dirname, 'scene/index.html'));
  await page.evaluate(() => window.ready);
  const pi = process.argv.indexOf('--preview');
  if (pi > 0) {
    fs.mkdirSync(path.join(OUT, 'preview'), { recursive: true });
    for (const t of process.argv[pi + 1].split(',').map(Number)) {
      await page.evaluate((t) => window.renderAt(t), t);
      await page.screenshot({ path: path.join(OUT, 'preview', `t${String(t).padStart(6, '0')}.jpg`), type: 'jpeg', quality: 80 });
    }
    await browser.close(); return;
  }
  const fps = TL.fps, n = Math.ceil(TL.total * fps);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', path.join(OUT, 'video.mp4')], { stdio: ['pipe', 'inherit', 'inherit'] });
  const t0 = Date.now();
  for (let i = 0; i < n; i++) {
    await page.evaluate((t) => window.renderAt(t), i / fps);
    const buf = await page.screenshot({ type: 'jpeg', quality: 93 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    if (i % 250 === 0) console.log(`frame ${i}/${n}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r));
  await browser.close(); console.log('done', ((Date.now() - t0) / 1000).toFixed(0), 's');
})();
