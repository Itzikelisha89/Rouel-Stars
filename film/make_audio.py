# קריינות (edge-tts) + מוזיקה ואפקטים מסונתזים
import asyncio, os, sys, json, subprocess, certifi
certifi.where = lambda: '/root/.ccr/ca-bundle.crt'
import edge_tts
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = sys.argv[1]
os.makedirs(f'{OUT}/vo', exist_ok=True)
S = json.load(open(f'{HERE}/script.json', encoding='utf-8'))
VOICE = {'N': ('he-IL-AvriNeural', '-6%', '-4Hz'), 'C': ('he-IL-AvriNeural', '+6%', '-12Hz'), 'K': ('he-IL-HilaNeural', '+4%', '+0Hz')}
async def one(fn, who, text):
    v, r, p = VOICE[who]
    for _ in range(5):
        try:
            await edge_tts.Communicate(text, v, rate=r, pitch=p, proxy=os.environ.get('HTTPS_PROXY')).save(fn); return
        except Exception as e: err = e; await asyncio.sleep(2)
    print('FAILED', fn, err)
async def main():
    jobs = []
    for k, lines in S.items():
        for i, l in enumerate(lines):
            fn = f'{OUT}/vo/{k}_{i}.mp3'
            if not os.path.exists(fn): jobs.append(one(fn, l[0], l[2] if len(l) > 2 else l[1]))
    await asyncio.gather(*jobs)
asyncio.run(main())
dur = {}
for k, lines in S.items():
    dur[k] = []
    for i in range(len(lines)):
        r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f'{OUT}/vo/{k}_{i}.mp3'], capture_output=True, text=True)
        dur[k].append(float(r.stdout.strip()))
json.dump(dur, open(f'{OUT}/vo/durations.json', 'w'), indent=1)
print(json.dumps(dur)); print('total', round(sum(sum(v) for v in dur.values()), 1))
