# מלחין פסקול מקורי ומרגש, מסונכרן לציר הזמן של הסרטון (timeline.json):
# פסנתר עדין בפתיחה ← מיתרים ← דופק לב ← שקט עם נר ← שיא חגיגי. בלי זכויות יוצרים.
# הרצה: python3 make-music.py timeline.json music.wav
import sys, json, wave, numpy as np

TL = json.load(open(sys.argv[1]))
OUT = sys.argv[2]
SR = 44100
TOTAL = TL['total'] + 0.5
S = TL['scenes']
N = int(TOTAL * SR)
mix = {k: np.zeros(N) for k in ('piano', 'pad', 'bass', 'perc', 'fx', 'bell')}
rng = np.random.default_rng(7)

def hz(m): return 440 * 2 ** ((m - 69) / 12)
def put(bus, start, sig):
    i = int(start * SR)
    if i >= N: return
    sig = sig[: N - i]; mix[bus][i:i + len(sig)] += sig

def piano(m, t0, vel=0.25, dur=3.0):
    t = np.arange(int(dur * SR)) / SR; f = hz(m); s = np.zeros_like(t)
    for h in range(1, 8):
        fh = f * h * (1 + 0.0004 * h * h)
        s += np.sin(2 * np.pi * fh * t) * (1 / h ** 1.4) * np.exp(-t * (0.9 + 0.7 * h))
    s *= np.minimum(1, t / 0.004) * vel
    put('piano', t0, s)

def pad(ms, t0, dur, vel=0.08):
    t = np.arange(int((dur + 1.2) * SR)) / SR
    e = np.minimum(1, t / 0.9) * np.clip((dur + 1.2 - t) / 1.2, 0, 1)
    s = np.zeros_like(t)
    for m in ms:
        for det in (-0.12, 0, 0.11):
            f = hz(m + det)
            for h in range(1, 6):
                s += np.sin(2 * np.pi * f * h * t + rng.random() * 6) * (1 / h ** 1.6)
    s *= e * vel * (1 + 0.15 * np.sin(2 * np.pi * 0.25 * t)) / len(ms)
    put('pad', t0, s)

def bass(m, t0, dur, vel=0.22):
    t = np.arange(int(dur * SR)) / SR
    s = (np.sin(2 * np.pi * hz(m) * t) + 0.3 * np.sin(4 * np.pi * hz(m) * t)) * np.minimum(1, t / 0.03) * np.exp(-t * 0.5) * vel
    put('bass', t0, s * np.clip((dur - t) / 0.2, 0, 1))

def kick(t0, vel=0.5):
    t = np.arange(int(0.6 * SR)) / SR
    f = 45 + 80 * np.exp(-t * 30)
    put('perc', t0, np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7) * vel)

def boom(t0, vel=0.9):
    t = np.arange(int(4 * SR)) / SR
    f = 32 + 60 * np.exp(-t * 6)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.4)
    n = rng.standard_normal(len(t)); n = np.convolve(n, np.ones(40) / 40, 'same') * np.exp(-t * 3) * 0.6
    put('fx', t0, (s + n) * vel)

def riser(t_end, dur=2.5, vel=0.25):
    t = np.arange(int(dur * SR)) / SR; k = t / dur
    n = rng.standard_normal(len(t)); n = n - np.convolve(n, np.ones(9) / 9, 'same')
    tone = np.sin(2 * np.pi * np.cumsum(200 + 1400 * k ** 2) / SR) * 0.25
    put('fx', t_end - dur, (n * 0.5 + tone) * k ** 2.5 * vel)

def bell(m, t0, vel=0.08):
    t = np.arange(int(2.5 * SR)) / SR; f = hz(m)
    s = (np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 3)) * np.exp(-t * 1.6)
    put('bell', t0, s * vel)

# התקדמות אקורדים: Am – F – C – G (רגשית), אקורד כל 2 שניות
PROG = [(57, [57, 60, 64]), (53, [53, 57, 60]), (48, [55, 60, 64]), (55, [55, 59, 62])]
LIFT = [(53, [53, 57, 60]), (55, [55, 59, 62]), (48, [52, 55, 60]), (57, [57, 60, 64])]  # סיום: F G C Am
ARP = [0, 7, 12, 16, 19, 16, 12, 7]
fa, fam, fb = S['family']['a'], S['family']['a'], S['family']['b']
fin = S['finale']['a']
t, i = 0.0, 0
while t < TOTAL - 2:
    final = t >= fin
    root, ch = (LIFT if final else PROG)[i % 4]
    in_family = fa <= t < fb
    # פסנתר: ארפג'ו בשמיניות (בפתיחה ובמשפחה – רק חצי, יותר שקט)
    for j, iv in enumerate(ARP):
        if (t < S['title']['a'] or in_family) and j % 2: continue
        vel = 0.16 if in_family else (0.13 if t < S['title']['a'] else 0.2)
        piano(root + 12 + iv, t + j * 0.25, vel)
    if t >= S['title']['a']:
        vel = 0.05 if in_family else (0.13 if final else 0.09)
        pad([m + 12 for m in ch] + [ch[0] + 24], t, 2.0, vel)
    if S['globe']['a'] <= t and not in_family:
        bass(root - 12, t, 2.0, 0.3 if final else 0.22)
    # דופק: כמו לב, בתמונות ובברכות; בסיום – חגיגי
    if S['photos']['a'] <= t < fa:
        for b in (0, 1): kick(t + b, 0.32); kick(t + b + 0.22, 0.18)
    if final and t < TOTAL - 4:
        for b in range(4): kick(t + b * 0.5, 0.5)
        for j, iv in enumerate([24, 28, 31, 36]): bell(root + iv + (12 if root < 50 else 0), t + j * 0.5, 0.06)
    t += 2.0; i += 1
# אקורד אחרון ארוך
piano(48 + 12, TOTAL - 3.5, 0.25, 3.4); piano(52 + 12, TOTAL - 3.5, 0.2, 3.4); piano(55 + 12, TOTAL - 3.5, 0.2, 3.4); piano(60 + 12, TOTAL - 3.5, 0.2, 3.4)

for h in TL['hits']: boom(h, 0.9 if h >= fin else 0.6)
riser(TL['hits'][0], 2.5); riser(fin, 3.5, 0.32)

# מיקס + ריוורב (קונבולוציה עם תגובת אולם סינתטית)
dry = mix['piano'] * 1.0 + mix['pad'] * 1.0 + mix['bass'] * 0.9 + mix['perc'] * 0.8 + mix['fx'] * 0.8 + mix['bell'] * 1.0
irt = np.arange(int(3.2 * SR)) / SR
def ir(seed):
    r = np.random.default_rng(seed).standard_normal(len(irt)) * np.exp(-irt * 2.1)
    return np.convolve(r, np.ones(6) / 6, 'same')
send = mix['piano'] * 0.7 + mix['pad'] * 0.8 + mix['bell'] * 0.9 + mix['fx'] * 0.3
L_, R_ = [], []
nfft = 1 << int(np.ceil(np.log2(N + len(irt))))
SF = np.fft.rfft(send, nfft)
for seed, arr in ((1, L_), (2, R_)):
    wet = np.fft.irfft(SF * np.fft.rfft(ir(seed), nfft), nfft)[:N]
    arr.append(dry + wet / np.max(np.abs(wet) + 1e-9) * np.max(np.abs(send)) * 0.55)
st = np.stack([L_[0], R_[0]], 1)
fade = np.ones(N); fl = int(2.5 * SR); fade[-fl:] = np.linspace(1, 0, fl)
st *= fade[:, None]
st = np.tanh(st / np.max(np.abs(st)) * 1.4) * 0.89  # ליטוש עדין
with wave.open(OUT, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((st * 32767).astype('<i2').tobytes())
print('music', OUT, round(TOTAL, 1), 's')
