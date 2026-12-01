# שלב 1: קריינות בעברית (edge-tts) עם תזמון מילים -> out/vo/*.mp3 + out/vo/words.json
import asyncio, os, sys, json, subprocess, certifi
certifi.where = lambda: '/root/.ccr/ca-bundle.crt'
import edge_tts
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = sys.argv[1]
os.makedirs(f'{OUT}/vo', exist_ok=True)
S = json.load(open(f'{HERE}/script.json', encoding='utf-8'))
VOICE = {'N': ('he-IL-AvriNeural', '-6%', '-4Hz'),   # קריין
         'C': ('he-IL-AvriNeural', '+4%', '-15Hz'),  # מפקד
         'K': ('he-IL-HilaNeural', '+2%', '-2Hz'),   # נשקייה
         'G': ('he-IL-AvriNeural', '+12%', '+14Hz'), # רז גרבי - גולני
         'V': ('he-IL-AvriNeural', '+5%', '+4Hz')}   # אוהד חשטא - גבעתי
WORDS = {}
async def one(key, who, text):
    v, r, p = VOICE[who]
    for _ in range(5):
        try:
            words, audio = [], bytearray()
            c = edge_tts.Communicate(text, v, rate=r, pitch=p, boundary='WordBoundary', proxy=os.environ.get('HTTPS_PROXY'))
            async for ch in c.stream():
                if ch['type'] == 'audio': audio += ch['data']
                elif ch['type'] == 'WordBoundary': words.append([ch['text'], ch['offset'] / 1e7, ch['duration'] / 1e7])
            open(f'{OUT}/vo/{key}.mp3', 'wb').write(audio); WORDS[key] = words; return
        except Exception as e: err = e; await asyncio.sleep(2)
    print('FAILED', key, err)
async def main():
    await asyncio.gather(*(one(f'{k}_{i}', l[0], l[2] if len(l) > 2 else l[1]) for k, lines in S.items() for i, l in enumerate(lines)))
asyncio.run(main())
for k in WORDS:
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f'{OUT}/vo/{k}.mp3'], capture_output=True, text=True)
    WORDS[k] = {'dur': float(r.stdout), 'words': WORDS[k]}
json.dump(WORDS, open(f'{OUT}/vo/words.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print('ok', len(WORDS))
