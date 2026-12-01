# שלב 3: פסקול – מוזיקה מקורית מסונתזת, אפקטים, קריינות, דאקינג ומאסטר -> out/audio.wav
import json, sys, subprocess, numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
OUT = sys.argv[1]
TL = json.load(open(f'{OUT}/timeline.json', encoding='utf-8')); M = TL['marks']; SC = {s['id']: s for s in TL['scenes']}
SR = 44100; N = int((TL['total'] + 1) * SR)
mus = np.zeros((N, 2)); sfx = np.zeros((N, 2)); vo = np.zeros((N, 2))
R = np.random.default_rng(3)
st = lambda k: SC[k]['start']; en = lambda k: SC[k]['start'] + SC[k]['dur']
tt = lambda d: np.arange(int(d * SR)) / SR
def put(buf, t0, x, g=1.0, pan=0.0):
    if x.ndim == 1: x = np.stack([x * np.sqrt(0.5 * (1 - pan)), x * np.sqrt(0.5 * (1 + pan))], 1)
    i = int(t0 * SR);
    if i < 0: x = x[-i:]; i = 0
    j = min(N, i + len(x)); buf[i:j] += x[: j - i] * g
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x)
def lp(x, f, o=2): return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)
def env(n, a, r):  # התקפה ושחרור בשניות
    e = np.ones(n); A = min(n, int(a * SR)); Rr = min(n - A, int(r * SR))
    if A: e[:A] = np.linspace(0, 1, A)
    if Rr: e[n - Rr:] = np.linspace(1, 0, Rr) ** 1.5
    return e
NOTE = lambda n: 440 * 2 ** ((n - 69) / 12)
def saw(f, d, bright=12, det=(0, -0.08, 0.07)):
    t = tt(d); y = np.zeros_like(t)
    for c in det:
        ff = f * 2 ** (c / 12); ph = R.random() * 6
        for k in range(1, bright + 1):
            if ff * k > 9000: break
            y += np.sin(2 * np.pi * ff * k * t + ph * k) / k
    return y / len(det)

# ---------- כלים ----------
def pad(t0, d, notes, g=0.05, bright=8, a=1.5, r=2.0):
    y = sum(saw(NOTE(n), d, bright) for n in notes); y = lp(y, 1800) * env(len(y), a, r)
    put(mus, t0, np.stack([y, np.roll(y, 400)], 1), g)
def drone(t0, d, n, g=0.08):
    y = saw(NOTE(n), d, 10) + 0.6 * saw(NOTE(n + 7), d, 8); y = lp(y, 500) * env(len(y), 2.5, 3)
    put(mus, t0, np.stack([y, np.roll(y, 600)], 1), g)
def pluck(t0, n, g=0.07, d=1.6, pan=0):
    t = tt(d); f = NOTE(n); y = (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t) + 0.12 * np.sin(6 * np.pi * f * t)) * np.exp(-t * 3.2)
    y *= np.minimum(1, t * 400); put(mus, t0, y, g, pan)
def boom(t0, g=0.6, f0=70, f1=32, d=2.5, buf=None):
    t = tt(d); f = f1 + (f0 - f1) * np.exp(-t * 6); y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.2)
    y += lp(R.standard_normal(len(t)), 900) * np.exp(-t * 18) * 0.5; put(mus if buf is None else buf, t0, y, g)
def braam(t0, g=0.32, d=4.5, root=26):
    t = tt(d); y = np.zeros_like(t)
    for n, a in [(root, 1), (root + 12, 0.8), (root + 19, 0.5), (root + 24, 0.35)]:
        f = NOTE(n)
        for k in range(1, 26):
            if f * k > 6000: break
            ek = np.clip((t * 9 - k * 0.12), 0, 1) * np.exp(-t * (0.5 + k * 0.05))
            y += a * np.sin(2 * np.pi * f * k * t * (1 + 0.002 * np.sin(t * 5 + k))) / k * ek
    y *= env(len(y), 0.02, 2.0); put(mus, t0, np.stack([y, np.roll(y, 300)], 1), g)
def riser(t1, d=2.5, g=0.18):
    t = tt(d); n = R.standard_normal(len(t)); y = np.zeros_like(t); seg = SR // 20
    for i in range(0, len(t), seg):
        k = i / len(t); y[i:i + seg] = bp(n[i:i + seg + 2000], 300 + 5000 * k ** 2, 600 + 9000 * k ** 2)[:len(y[i:i + seg])]
    y *= (t / d) ** 2.5; put(mus, t1 - d, y, g)
def tom(t0, g=0.25, f=90):
    t = tt(0.6); y = np.sin(2 * np.pi * np.cumsum(f * (1 + np.exp(-t * 25))) / SR) * np.exp(-t * 7) + lp(R.standard_normal(len(t)), 2500) * np.exp(-t * 30) * 0.3
    put(mus, t0, y, g)
def tick(t0, g=0.08, f=3200):
    t = tt(0.04); put(sfx, t0, bp(R.standard_normal(len(t)), f, f * 1.5) * np.exp(-t * 160), g, 0.3)

# ---------- מוזיקה ----------
Dm, Bb, F, C, Gm, A, Dmaj = [50, 53, 57], [46, 50, 53], [45, 48, 53], [43, 48, 52], [43, 46, 50], [45, 49, 52], [50, 54, 57]
# פתיחה: דרון אפל, ריזר ובום לכותרת
drone(0.5, M['titleCard'] + 6, 26, 0.10); pad(3.0, M['titleCard'] - 2.5, [38, 45, 50, 53], 0.035, 6, 3, 2)
riser(M['titleCard'], 3.2, 0.16); boom(M['titleCard'], 0.75); braam(M['titleCard'], 0.18, 5, 38)
# בוקר בבסיס + המפגש: חם ואנושי
prog = [Dm, Bb, F, C]; t = st('base') - 0.5; i = 0
while t < st('order') - 0.5:
    ch = prog[i % 4]; pad(t, 4.6, [n + 12 for n in ch] + [ch[0]], 0.028, 6, 1.2, 1.4)
    for j, n in enumerate([ch[0] + 24, ch[1] + 24, ch[2] + 24, ch[1] + 24, ch[2] + 24, ch[0] + 36]):
        if t + j * 0.66 < st('order') - 0.3: pluck(t + j * 0.66, n, 0.045, 1.6, (j % 3 - 1) * 0.4)
    t += 4; i += 1
# המפקד: תופים צבאיים
bt = 60 / 104; t = M['o_steps']
while t < en('order') - 0.5:
    tom(t, 0.22, 85); tom(t + bt * 1.5, 0.12, 120); tom(t + bt * 2, 0.16, 85); t += bt * 4
drone(st('order'), SC['order']['dur'] + 1, 26, 0.07); pad(st('order') + 1, SC['order']['dur'], [38, 45, 50, 55], 0.03, 7, 2, 1.5)
for m in ['o_gun', 'o_helm', 'o_vest']: boom(M[m], 0.25, 110, 50, 0.8)
# רז בנשקייה: קליל
pad(st('golani'), SC['golani']['dur'] + 0.5, [50, 57, 62, 66], 0.03, 6, 1, 1.5)
for k in range(int((M['g_ok'] - st('golani')) / 0.33)): pluck(st('golani') + 0.6 + k * 0.33, [74, 69, 66, 69][k % 4], 0.03, 0.6, 0.2)
pluck(M['g_ok'], 81, 0.07, 2.5); pluck(M['g_ok'] + 0.12, 86, 0.06, 2.5)
# אוהד בנשקייה: מתח מצטבר עד החותמת
drone(st('givati'), M['v_stamp'] - st('givati') + 1, 26, 0.09)
pad(st('givati') + 1.5, M['v_stamp'] - st('givati') - 1.5, [50, 51, 57], 0.03, 9, 4, 0.3)
t = M['v_ask']
while t < M['v_stamp'] - 0.2: k = (t - M['v_ask']) / (M['v_stamp'] - M['v_ask']); tom(t, 0.08 + 0.12 * k, 70); t += 0.75 - 0.35 * k
riser(M['v_stamp'], 3.0, 0.2); braam(M['v_stamp'], 0.42, 6); boom(M['v_stamp'], 0.85, 80, 28, 3.5)
# המסע: אוסטינטו מניע
bt = 60 / 112 / 2; t = st('journey') + 0.3; seq = [38, 38, 50, 38, 45, 38, 50, 41]
while t < M['c_enemy'] - 0.3:
    k = int((t - st('journey')) / bt); n = seq[k % 8] + (3 if (k // 32) % 2 else 0)
    ln = tt(bt * 0.9); y = saw(NOTE(n), bt * 0.9, 9, (0, 0.05)); y = lp(y, 900 + 500 * np.sin(k / 6)) * np.exp(-ln * 7)
    put(mus, t, y, 0.11); t += bt
for c0 in np.arange(st('journey'), M['c_enemy'] - 3, 4 * 8 * bt): pad(c0, 4 * 8 * bt + 0.5, [n + 12 for n in [Dm, Bb, Gm, A][int((c0 - st('journey')) / (32 * bt)) % 4]], 0.028, 8, 0.8, 0.8)
riser(M['j_four'], 1.5, 0.08); boom(M['j_back'], 0.4)
# המחיר: לב פועם ואז "רק טופס"
for m in ['c_day', 'c_km', 'c_post', 'c_other']: boom(M[m], 0.3, 90, 40, 1.2)
drone(M['c_enemy'] - 0.5, en('cost') - M['c_enemy'] + 2, 26, 0.08)
t = M['c_enemy']
while t < en('cost') + 0.5: boom(t, 0.35, 55, 38, 0.5); boom(t + 0.28, 0.22, 50, 36, 0.5); t += 1.05
braam(M['c_form'], 0.26, 4, 26)
# קיר וצבא בלי ראש: אפל
drone(st('head'), SC['head']['dur'] + 2, 26, 0.09); pad(st('head') + 0.5, SC['head']['dur'], [38, 41, 45, 50], 0.035, 7, 3, 2)
braam(M['h_wall'], 0.3, 5); boom(M['h_head'], 0.6, 70, 28, 3); braam(M['h_head'], 0.22, 5, 31)
# כל יום בכל גזרה: פולסים
t = st('system')
while t < en('system'): tom(t, 0.1, 60); t += 0.5
riser(st('solution') + 0.3, 3, 0.12)
# הפתרון: מעבר למז'ור, תקווה
for k, ch in enumerate([F, C, Dm, Bb]):
    t0 = st('solution') + k * SC['solution']['dur'] / 4
    pad(t0, SC['solution']['dur'] / 4 + 1.0, [n + 12 for n in ch] + [ch[0] - 12], 0.035, 8, 0.8, 1.2)
    for j in range(8): pluck(t0 + j * 0.5, [ch[0] + 24, ch[1] + 24, ch[2] + 24, ch[0] + 36][j % 4], 0.04, 1.4, (j % 2 - 0.5) * 0.6)
for m in ['x_1', 'x_2', 'x_3']: pluck(M[m], 86, 0.06, 2); pluck(M[m] + 0.08, 93, 0.04, 2)
# סיום: אקורד גדול
boom(M['e_one'], 0.6); pad(st('end'), M['e_time'] - st('end') + 1, [n + 12 for n in Bb] + [34], 0.04, 8, 1, 1.5)
pad(M['e_time'] - 0.3, M['e_help'] - M['e_time'] + 0.6, [n + 12 for n in C] + [36], 0.04, 8, 0.5, 0.6)
riser(M['e_help'], 2.0, 0.12); boom(M['e_help'], 0.7, 75, 30, 4)
pad(M['e_help'], TL['total'] - M['e_help'] + 0.5, [38, 45, 50, 54, 57, 62], 0.05, 10, 0.3, 5); braam(M['e_help'], 0.2, 7, 38)
for j, n in enumerate([62, 66, 69, 74, 78, 81]): pluck(M['e_help'] + 0.3 + j * 0.22, n, 0.05, 3)

# ---------- אפקטים ----------
def noise(d): return R.standard_normal(int(d * SR))
def wind(t0, d, g=0.06):
    n = noise(d); y = bp(n, 150, 900) * (0.6 + 0.4 * np.sin(tt(d) * 0.7 + 1) * np.sin(tt(d) * 0.23))
    put(sfx, t0, np.stack([y, np.roll(y, 2000)], 1) * env(len(y), 2, 2)[:, None], g)
def whoosh(t0, g=0.12, d=1.1):
    n = noise(d); t = tt(d); y = np.zeros_like(n); seg = SR // 25
    for i in range(0, len(n), seg):
        k = np.sin(np.pi * i / len(n)); y[i:i + seg] = bp(n[i:i + seg + 1500], 200 + 2500 * k, 600 + 5000 * k)[:len(y[i:i + seg])]
    y *= np.sin(np.pi * t / d) ** 2; pan = np.linspace(-0.7, 0.7, len(y))
    put(sfx, t0 - d / 2, np.stack([y * np.sqrt(0.5 * (1 - pan)), y * np.sqrt(0.5 * (1 + pan))], 1), g)
def step(t0, g=0.09, pan=0):
    t = tt(0.12); y = lp(noise(0.12), 700) * np.exp(-t * 45) + bp(noise(0.12), 2000, 5000) * np.exp(-t * 90) * 0.25
    put(sfx, t0, y, g, pan)
def steps(t0, t1, g=0.09, pan=0):
    t = t0 + 0.05
    while t < t1: step(t, g * (0.8 + 0.4 * R.random()), pan); t += np.pi / 9
def beep(t0, f=1250, d=0.12, g=0.06): t = tt(d); put(sfx, t0, np.sin(2 * np.pi * f * t) * env(len(t), 0.005, 0.02), g)
def scribble(t0, d=0.7, g=0.07): t = tt(d); y = bp(noise(d), 2500, 7000) * (0.5 + 0.5 * np.sin(t * 2 * np.pi * 11) ** 2) * env(len(t), 0.03, 0.1); put(sfx, t0, y, g)
def clack(t0, g=0.14):
    t = tt(0.5); y = hp(noise(0.5), 1500) * np.exp(-t * 60) + (np.sin(2 * np.pi * 1870 * t) + 0.6 * np.sin(2 * np.pi * 2730 * t)) * np.exp(-t * 14) * 0.25 + lp(noise(0.5), 300) * np.exp(-t * 25)
    put(sfx, t0, y, g)
def buzzer(t0, d=0.55, g=0.06): t = tt(d); y = np.sign(np.sin(2 * np.pi * 150 * t)) * (0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 12 * t))); put(sfx, t0, lp(y, 2500) * env(len(t), 0.01, 0.05), g)
def stamp(t0, g=0.5):
    t = tt(1.2); y = np.sin(2 * np.pi * np.cumsum(60 + 90 * np.exp(-t * 30)) / SR) * np.exp(-t * 9) + lp(noise(1.2), 1800) * np.exp(-t * 40) * 0.8 + hp(noise(1.2), 3000) * np.exp(-t * 120) * 0.3
    put(sfx, t0, y, g)
def paper(t0, d=0.35, g=0.06): t = tt(d); y = bp(noise(d), 1500, 8000) * np.abs(np.sin(t * 2 * np.pi * 7)) * env(len(t), 0.01, 0.12); put(sfx, t0, y, g, R.random() - 0.5)
def engine(t0, d, g=0.09):
    t = tt(d); f = 42 + 3 * np.sin(t * 0.4)
    ph = 2 * np.pi * np.cumsum(f) / SR; y = sum(np.sin(ph * k) / k for k in range(1, 12)) + lp(noise(d), 400) * 0.8
    y = lp(y, 700) * env(len(t), 0.8, 1.2) * (1 + 0.15 * np.sin(t * 31)); put(sfx, t0, np.stack([y, np.roll(y, 900)], 1), g)
def hiss(t0, d=0.8, g=0.08): t = tt(d); put(sfx, t0, hp(noise(d), 3000) * env(len(t), 0.01, 0.5), g)
def chime(t0, g=0.06): pluck(t0, 86, g, 2); pluck(t0 + 0.1, 93, g * 0.7, 2)

wind(0, en('order') + 1, 0.05); wind(st('title'), M['titleCard'] + 3, 0.03)
for s in TL['scenes'][1:]: whoosh(s['start'], 0.10)
for k in range(40): tick(M['hud'] + k / 26, 0.05, 2600 + R.random() * 1500)
# המפגש: צעדים משני הצדדים
steps(st('meet'), M['m_meet'], 0.08, -0.5); steps(st('meet') + 0.15, M['m_meet'], 0.08, 0.5)
steps(st('order') + 0.1, M['o_arrive'], 0.11, 0.6)
leave = M['o_yes'] + 1.1; steps(leave, leave + 2.6, 0.07, -0.3); steps(leave + 0.15, leave + 2.7, 0.07, -0.1)
for s in ['golani', 'givati']: steps(st(s) - 0.4, st(s) + 0.8, 0.10, -0.3)
# נשקייה
beep(M['g_id']); scribble(M['g_sign']); [clack(M[m] + 0.2) for m in ['g_gun', 'g_helm', 'g_vest']]
for k in range(int((M['g_seven'] - M['g_id']) * 8)): tick(M['g_id'] + k / 8, 0.035)
stamp(M['g_ok'], 0.25); chime(M['g_ok'] + 0.05, 0.05)
beep(M['v_ask'] + 0.8); beep(M['v_ask'] + 1.0, 1250); buzzer(M['v_no']); buzzer(M['v_perm'] + 0.1, 0.4, 0.05)
stamp(M['v_stamp'], 0.7)
# המסע
engine(st('journey') - 0.3, M['j_four'] - st('journey') + 1.0, 0.10); hiss(M['j_swap'], 0.9, 0.09)
for k in range(int((en('journey') - M['j_bus1']) * 4)): tick(M['j_bus1'] + k / 4, 0.045, 2400)
# המחיר והקיר
paper(M['c_enemy'] + 0.1, 0.6, 0.07); paper(M['c_form'] - 0.2, 0.4, 0.05)
for i in range(12): paper(M['h_wall'] - 0.5 + i * 0.12 + 0.3, 0.18, 0.05); step(M['h_wall'] - 0.5 + i * 0.12 + 0.33, 0.06)
for k in range(30): beep(M['s_daily'] - 0.5 + k * (en('system') - M['s_daily']) / 30 + R.random() * 0.2, 880 + R.integers(0, 3) * 220, 0.08, 0.02)
for m in ['x_1', 'x_2', 'x_3']: whoosh(M[m], 0.05, 0.6)

# ---------- קריינות ----------
for s in TL['scenes']:
    for l in s['lines']:
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f"{OUT}/vo/{l['file']}", '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
        y = np.frombuffer(raw, np.float32).astype(np.float64)
        y = hp(y, 80); y = y / (np.abs(y).max() + 1e-9) * 0.9
        pan = {'G': -0.18, 'V': 0.18, 'C': 0.12, 'K': 0.1}.get(l['who'], 0)
        put(vo, l['start'], y, 1.0 if l['who'] == 'N' else 0.92, pan)

# ---------- ריוורב, דאקינג, מאסטר ----------
def reverb(x, d=2.6, wet=0.25, pre=0.02):
    t = tt(d); ir = R.standard_normal((len(t), 2)) * np.exp(-t * 6.9 / d)[:, None]; ir[: int(pre * SR)] = 0; ir = lp(ir.T, 6000).T
    out = np.stack([fftconvolve(x[:, c], ir[:, c])[: len(x)] for c in range(2)], 1); out /= np.abs(out).max() + 1e-9
    return x + out * wet * np.abs(x).max()
mus = reverb(mus, 3.2, 0.45); sfx = reverb(sfx, 1.6, 0.2); vo = reverb(vo, 0.9, 0.06)
envv = np.abs(vo).mean(1); k = int(0.25 * SR); cs = np.concatenate([[0], np.cumsum(envv)]); envv = (cs[np.minimum(np.arange(N) + k // 2, N)] - cs[np.maximum(np.arange(N) - k // 2, 0)]) / k; envv = np.clip(envv / (envv.max() * 0.15), 0, 1)
duck = 1 - 0.5 * envv
mus /= np.abs(mus).max() + 1e-9; sfx /= np.abs(sfx).max() + 1e-9; vo /= np.abs(vo).max() + 1e-9
mix = mus[:, :] * 0.40 * duck[:, None] + sfx * 0.32 + vo * 0.95
mix = np.tanh(mix * 1.1) / np.tanh(1.1); mix /= np.abs(mix).max() / 0.95
wavfile.write(f'{OUT}/audio.wav', SR, (mix * 32767).astype(np.int16))
print('audio ok', round(len(mix) / SR, 1), 's')
