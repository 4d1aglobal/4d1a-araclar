"""formlar-hepsi.mjs planlarını çizer, kurşun kalemle doldurulmuş ve taranmış gibi bozar: python3 hepsi.py <klasör> <tohum>"""
import sys, json, os, glob
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import doldur as B
P = B.P; FONT = next(f for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf') if os.path.exists(f))

def ciz(prims, yol):
    W, H = int(210 * P), int(297 * P); im = Image.new('L', (W * 2, H * 2), 255); d = ImageDraw.Draw(im); S = P * 2; F = {}
    ton = lambda c: int(c[1:3], 16) if len(c) == 7 else int(c[1] * 2, 16)
    for p in prims:
        if p['t'] == 'rect':
            q = [p['x'] * S, p['y'] * S, (p['x'] + p['w']) * S, (p['y'] + p['h']) * S]
            d.rectangle(q, fill=ton(p['fill']) if p.get('fill') else None, outline=ton(p['stroke']) if p.get('stroke') else None, width=max(1, int(p.get('sw', .2) * S)))
        elif p['t'] == 'circle':
            r = p['r'] + p.get('sw', 0) / 2; q = [(p['cx'] - r) * S, (p['cy'] - r) * S, (p['cx'] + r) * S, (p['cy'] + r) * S]
            d.ellipse(q, fill=ton(p['fill']) if p.get('fill') else None, outline=ton(p['stroke']) if p.get('stroke') else None, width=max(1, int(p.get('sw', .2) * S)))
        else:
            z = int(p['size'] * S * .95); F[z] = F.get(z) or ImageFont.truetype(FONT, z)
            d.text((p['x'] * S, p['y'] * S), p['s'], fill=ton(p.get('color', '#000')), font=F[z], anchor={'middle': 'ms', 'end': 'rs'}.get(p.get('anchor'), 'ls'))
    im.resize((W, H), Image.BOX).save(yol)
def bir(a):
    B.kagit(a); im = Image.open(a[6]); s = min(1, 2000 / max(im.size)) # tarayıcıdaki okuma hattı da görüntüyü 2000 piksele indirir
    if s < 1: im = im.resize((round(im.width * s), round(im.height * s)), Image.BILINEAR)
    im.save(a[6][:-3] + 'pgm')

if __name__ == '__main__':
    kl, tohum = sys.argv[1], int(sys.argv[2]); isler, kos = [], {}; no = 0
    for f in sorted(glob.glob(kl + '/*.json')):
        if f.endswith('kosullar.json'): continue
        F = json.load(open(f)); ad = F['ad']; yol = f'{kl}/{ad}-form.png'; ciz(F['prims'], yol)
        Image.open(yol).resize((1680, 2376), Image.BILINEAR).save(f'{kl}/{ad}-bos.pgm')
        for i, pl in enumerate(F['planlar'], 1):
            R = np.random.default_rng(tohum * 100003 + no); kal, tar, foto = str(R.choice(list(B.KALEM))), str(R.choice(list(B.TARA))), int(R.random() < .25)
            isler.append((yol, pl, kal, tar, foto, tohum * 7919 + no * 17, f'{kl}/{ad}-{i}.jpg', 0)); kos[f'{ad}-{i}'] = dict(kalem=kal, tarayici=tar, fotokopi=foto); no += 1
    with Pool(4) as p: p.map(bir, isler, chunksize=1)
    json.dump(kos, open(kl + '/kosullar.json', 'w'), ensure_ascii=False)
