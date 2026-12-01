# שלב 2: בונה ציר זמן אחיד לווידאו ולסאונד -> out/timeline.json
import json, sys, re, os
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = sys.argv[1]
S = json.load(open(f'{HERE}/script.json', encoding='utf-8'))
W = json.load(open(f'{OUT}/vo/words.json', encoding='utf-8'))
NIQ = re.compile('[֑-ׇ]')
plain = lambda s: re.sub(r'[^א-ת"״]', '', NIQ.sub('', s)).replace('״', '"')
# (לפני, בין שורות, אחרי) בשניות
PACE = {'title': (2.8, 1.3, 4.2), 'base': (1.2, 0, 1.4), 'meet': (3.2, 0.45, 1.0), 'order': (2.6, 0.35, 1.6),
        'golani': (1.0, 0.8, 1.8), 'givati': (1.0, 0.5, 3.6), 'journey': (1.0, 1.2, 1.8), 'cost': (0.6, 1.6, 2.6),
        'head': (0.8, 1.2, 2.2), 'system': (0.6, 0, 1.4), 'solution': (1.3, 0, 1.8), 'end': (1.2, 1.6, 7.0)}
scenes, t = [], 0.0
for sid, lines in S.items():
    pre, gap, post = PACE[sid]; sc = {'id': sid, 'start': round(t, 3), 'lines': []}; lt = t + pre
    for i, l in enumerate(lines):
        w = W[f'{sid}_{i}']; tw = [[plain(x[0]), round(lt + x[1], 3)] for x in w['words']]
        # כתוביות: חלוקה למשפטים, תזמון לפי מילים
        disp = l[1]; toks = disp.split(); real = [k for k in toks if plain(k)]
        if len(real) != len(tw): print('word mismatch', sid, i, len(real), len(tw))
        chunks, cur = [], []
        for k in toks:
            cur.append(k)
            if re.search(r'[.!?:]$|\.\.\.$', k) or (re.search(r'[,–]$', k) and len(' '.join(cur)) > 34): chunks.append(cur); cur = []
        if cur: chunks.append(cur)
        subs, wi = [], 0
        for c in chunks:
            n = len([k for k in c if plain(k)]); s0 = tw[min(wi, len(tw) - 1)][1]; wi += n
            subs.append({'t': s0, 'text': ' '.join(c).strip(' –')})
        for j, s in enumerate(subs): s['end'] = subs[j + 1]['t'] if j + 1 < len(subs) else round(lt + w['dur'] + 0.25, 3)
        sc['lines'].append({'who': l[0], 'start': round(lt, 3), 'dur': w['dur'], 'file': f'{sid}_{i}.mp3', 'words': tw, 'subs': subs})
        lt += w['dur'] + (gap if i < len(lines) - 1 else 0)
    t = lt + post; sc['dur'] = round(t - sc['start'], 3); scenes.append(sc)
total = round(t, 3)
SC = {s['id']: s for s in scenes}
def word(sid, li, sub, n=0):
    hits = [x[1] for x in SC[sid]['lines'][li]['words'] if sub in x[0]]
    if not hits: raise SystemExit(f'no word {sub} in {sid}/{li}')
    return hits[n]
def lend(sid, li): l = SC[sid]['lines'][li]; return round(l['start'] + l['dur'], 3)
st = lambda sid: SC[sid]['start']
L = lambda sid, i: SC[sid]['lines'][i]['start']
M = {  # רגעים מרכזיים: משותפים לתמונה ולסאונד
 'titleCard': lend('title', 1) + 0.35,
 'hud': st('base') + 0.8,
 'm_walk': st('meet'), 'm_meet': L('meet', 0) - 0.6, 'm_hug': lend('meet', 2) - 0.6,
 'o_steps': st('order') + 0.2, 'o_arrive': st('order') + 2.0, 'o_gun': word('order', 0, 'נשק'), 'o_helm': word('order', 0, 'קסדה'),
 'o_vest': word('order', 0, 'שכפ'), 'o_go': word('order', 0, 'זוזו'), 'o_yes': L('order', 1),
 'g_id': word('golani', 1, 'מספר'), 'g_sign': word('golani', 1, 'חתימה'), 'g_gun': word('golani', 1, 'נשק'),
 'g_helm': word('golani', 1, 'קסדה'), 'g_vest': word('golani', 1, 'שכפ'), 'g_seven': word('golani', 1, 'שבע'), 'g_ok': word('golani', 1, 'מוכן'),
 'v_ask': L('givati', 0), 'v_no': word('givati', 1, 'שלנו'), 'v_perm': word('givati', 1, 'הרשאה'), 'v_but': L('givati', 2),
 'v_front': word('givati', 2, 'מולך'), 'v_rules': L('givati', 3), 'v_stamp': lend('givati', 3) + 0.35,
 'j_bus1': word('journey', 0, 'אוטובוס'), 'j_cbs': word('journey', 0, 'המרכזית'), 'j_swap': word('journey', 0, 'החלפה'),
 'j_bus2': word('journey', 0, 'אוטובוס', 1), 'j_four': word('journey', 0, 'ארבע'), 'j_arrive': word('journey', 0, 'האם'),
 'j_sign': word('journey', 0, 'לחתם'), 'j_back': L('journey', 1), 'j_north': word('journey', 1, 'לצפון'),
 'c_day': word('cost', 0, 'יום'), 'c_km': word('cost', 0, 'מאות'), 'c_post': word('cost', 0, 'העמדה'), 'c_other': word('cost', 0, 'אחר'),
 'c_enemy': L('cost', 1), 'c_form': word('cost', 1, 'טפס'),
 'h_there': word('head', 0, 'שם'), 'h_2m': word('head', 0, 'מטרים'), 'h_short': word('head', 0, 'מחסור'), 'h_wall': word('head', 0, 'קיר'),
 'h_units': L('head', 1), 'h_rules': word('head', 1, 'נהלים'), 'h_noone': word('head', 1, 'אף'), 'h_head': word('head', 1, 'ראש'),
 's_daily': word('system', 0, 'יום'), 's_sector': word('system', 0, 'גזרה'), 's_k': word('system', 0, 'לאלפי'),
 'x_simple': word('solution', 0, 'פשוט'), 'x_1': word('solution', 0, 'מספר'), 'x_2': word('solution', 0, 'החתמה'), 'x_3': word('solution', 0, 'ונהל'),
 'e_no': L('end', 0), 'e_one': word('end', 0, 'צבא'), 'e_time': L('end', 1), 'e_help': word('end', 1, 'תעזר'),
 'e_card': lend('end', 1) + 0.5,
}
M = {k: round(v, 3) for k, v in M.items()}
json.dump({'total': total, 'fps': 25, 'scenes': scenes, 'marks': M}, open(f'{OUT}/timeline.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('total', total, 's'); [print(s['id'], s['start'], s['dur']) for s in scenes]
