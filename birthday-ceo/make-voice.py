# קריינות בעברית: מייצר כל שורה (קול Avri), מציב אותה בזמן הנכון,
# ומערבב מעל המוזיקה עם "דאקינג" (המוזיקה יורדת כשהקריין מדבר).
# הרצה: python3 make-voice.py timeline.json narration.json music.wav soundtrack.wav
import asyncio, os, sys, json, subprocess, hashlib, numpy as np, wave
import certifi
certifi.where = lambda: '/root/.ccr/ca-bundle.crt' if os.path.exists('/root/.ccr/ca-bundle.crt') else certifi.where()
import edge_tts

TL = json.load(open(sys.argv[1])); NAR = json.load(open(sys.argv[2]))
MUSIC, OUT = sys.argv[3], sys.argv[4]
VOICE, RATE, PITCH = os.environ.get('VOICE', 'he-IL-AvriNeural'), '-6%', '-6Hz'
SR = 44100
D = os.path.join(os.path.dirname(os.path.abspath(OUT)), 'vo'); os.makedirs(D, exist_ok=True)

def key(n): return hashlib.md5((VOICE + RATE + PITCH + n.get('say', n['text'])).encode()).hexdigest()[:10]

async def tts(n):
    f = os.path.join(D, key(n) + '.mp3')
    if os.path.exists(f) and os.path.getsize(f) > 1000: return f
    for _ in range(4):
        try:
            await edge_tts.Communicate(n.get('say', n['text']), VOICE, rate=RATE, pitch=PITCH, proxy=os.environ.get('HTTPS_PROXY')).save(f); return f
        except Exception as e: err = e; await asyncio.sleep(1.5)
    raise SystemExit(f'TTS failed: {n["text"]}: {err}')

async def main(): return await asyncio.gather(*(tts(n) for n in NAR))
files = asyncio.run(main())

def load(f):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-f', 's16le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
    return np.frombuffer(raw, '<i2').astype(np.float64) / 32768

with wave.open(MUSIC) as w:
    mus = np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(np.float64).reshape(-1, 2) / 32768
N = len(mus); vo = np.zeros(N)
items = sorted(((TL['scenes'][n['scene']]['a'] + n['at'], n, f) for n, f in zip(NAR, files)), key=lambda x: x[0])
print('קריינות:')
for i, (t, n, f) in enumerate(items):
    a = load(f)
    # חיתוך שקט בהתחלה
    nz = np.nonzero(np.abs(a) > 0.01)[0]; a = a[max(0, nz[0] - 400):] if len(nz) else a
    end = t + len(a) / SR
    nxt = items[i + 1][0] if i + 1 < len(items) else TL['total']
    warn = '  ⚠ חופף לשורה הבאה!' if end > nxt - 0.15 else ''
    print(f'  {t:6.1f}–{end:6.1f}  {n["text"]}{warn}')
    s = int(t * SR); a = a[: max(0, N - s)]; vo[s:s + len(a)] += a

# ריוורב קטן לקול (חדר חם)
irt = np.arange(int(0.9 * SR)) / SR
ir = np.random.default_rng(3).standard_normal(len(irt)) * np.exp(-irt * 7); ir[0] = 0
nfft = 1 << int(np.ceil(np.log2(N + len(ir))))
wet = np.fft.irfft(np.fft.rfft(vo, nfft) * np.fft.rfft(ir, nfft), nfft)[:N]
vo = vo + wet / (np.max(np.abs(wet)) + 1e-9) * np.max(np.abs(vo)) * 0.12
vo = vo / (np.max(np.abs(vo)) + 1e-9) * 0.82

# דאקינג: מעטפת הקול, מוחלקת (עלייה מהירה, שחרור איטי)
envr = np.abs(vo) > 0.02
hop = 441; blocks = envr[: N // hop * hop].reshape(-1, hop).any(1).astype(float)
sm = np.zeros_like(blocks); g = 0
for i, b in enumerate(blocks):
    g = g + (b - g) * (0.35 if b > g else 0.04); sm[i] = g
duck = 1 - 0.55 * np.repeat(sm, hop); duck = np.concatenate([duck, np.full(N - len(duck), duck[-1] if len(duck) else 1)])
mix = mus * duck[:, None] + vo[:, None] * np.array([1.0, 1.0])
mix = np.tanh(mix / max(1e-9, np.max(np.abs(mix))) * 1.3) * 0.9
with wave.open(OUT, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype('<i2').tobytes())
json.dump([{'t': t, 'text': n['text'], 'file': f} for t, n, f in items], open(os.path.join(D, 'index.json'), 'w'), ensure_ascii=False)
print('פסקול עם קריינות:', OUT)
