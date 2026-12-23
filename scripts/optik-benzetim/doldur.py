"""Test formlarını bilgisayarda kurşun kalemle doldurulmuş ve taranmış gibi bozar (benzetim).
python3 doldur.py <form klasörü> <çıktı klasörü> KIT... [--rastgele tohum]
Bütün parametreler okuma sonucuna bakılmadan önce yazıldı."""
import sys, json, subprocess, math, os, io
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
P = 300 / 25.4  # kâğıt üzerindeki çalışma çözünürlüğü (300 dpi)

# kalem: bas = grafit koyuluğu (0-1), dolu = yuvarlağın kapanma oranı, tasma = yarıçap çarpanı, sap = merkez kayması mm, aci, ara = tarama aralığı mm
KALEM = {
 'HB normal':        dict(bas=.62, dolu=.95, tasma=.92, sap=.22, ara=.34, uc=.55),
 'HB özenli':        dict(bas=.68, dolu=1.0, tasma=.95, sap=.12, ara=.28, uc=.50),
 '2B koyu':          dict(bas=.80, dolu=1.0, tasma=1.0, sap=.25, ara=.32, uc=.75, bulas=1),
 'H sert, açık':     dict(bas=.40, dolu=.90, tasma=.88, sap=.22, ara=.38, uc=.42),
 '2H çok açık':      dict(bas=.30, dolu=.88, tasma=.88, sap=.22, ara=.38, uc=.40),
 'aceleci, taşıran': dict(bas=.62, dolu=.85, tasma=1.25, sap=.50, ara=.55, uc=.55),
 'küçük dolduran':   dict(bas=.62, dolu=1.0, tasma=.58, sap=.35, ara=.30, uc=.50),
 'çizgi atan':       dict(bas=.66, dolu=1.0, tasma=1.0, sap=.30, ara=9., uc=.70),
 'kör uç':           dict(bas=.52, dolu=.95, tasma=1.05, sap=.30, ara=.45, uc=1.0),
}
# tarayici: dpi, egim derece, kivrim mm, golge oranı, gurultu, jpeg, gama (>1 açığı açar), beyaz (kırpma), bulanik px
TARA = {
 'ofis 200 dpi':         dict(dpi=200, egim=.4, kivrim=.2, golge=.03, gur=3, q=85, beyaz=.97, bul=.6),
 'ofis 300 dpi':         dict(dpi=300, egim=.3, kivrim=.2, golge=.02, gur=4, q=88, beyaz=.97, bul=.7),
 'hızlı besleyici':      dict(dpi=200, egim=1.6, kivrim=.6, golge=.05, gur=5, q=70, beyaz=.95, bul=.8, hiz=.006, serit=2),
 '150 dpi sıkıştırılmış':dict(dpi=150, egim=.8, kivrim=.3, golge=.05, gur=5, q=45, beyaz=.95, bul=.7),
 'beyazı patlatan':      dict(dpi=200, egim=.5, kivrim=.2, golge=.02, gur=3, q=80, beyaz=.84, bul=.6, gama=.85),
 'eski, gölgeli':        dict(dpi=200, egim=1.0, kivrim=.9, golge=.22, gur=9, q=75, beyaz=1.0, bul=1.1),
 'çok eğik':             dict(dpi=200, egim=3.2, kivrim=.4, golge=.05, gur=4, q=80, beyaz=.96, bul=.6),
 'ters konmuş':          dict(dpi=200, egim=.7, kivrim=.3, golge=.04, gur=4, q=80, beyaz=.96, bul=.6, ters=1),
 'buruşuk kâğıt':        dict(dpi=200, egim=.9, kivrim=1.4, golge=.10, gur=5, q=80, beyaz=.97, bul=.7, kat=1),
 'siyah beyaz 1 bit':    dict(dpi=300, egim=.5, kivrim=.2, golge=.03, gur=5, q=90, beyaz=.97, bul=.6, bit=1),
}
# 20 kâğıdın önceden belirlenmiş kalem × tarayıcı × baskı eşleşmesi
PLAN20 = [('HB normal','ofis 200 dpi',0),('HB özenli','ofis 300 dpi',0),('HB normal','hızlı besleyici',0),('HB normal','eski, gölgeli',1),
 ('2B koyu','ofis 200 dpi',0),('2B koyu','hızlı besleyici',1),('H sert, açık','ofis 200 dpi',0),('H sert, açık','beyazı patlatan',0),
 ('2H çok açık','ofis 300 dpi',0),('2H çok açık','eski, gölgeli',0),('aceleci, taşıran','ofis 200 dpi',0),('aceleci, taşıran','hızlı besleyici',1),
 ('küçük dolduran','ofis 200 dpi',0),('küçük dolduran','150 dpi sıkıştırılmış',0),('çizgi atan','ofis 200 dpi',0),('kör uç','ters konmuş',0),
 ('HB normal','çok eğik',0),('HB özenli','buruşuk kâğıt',0),('HB normal','siyah beyaz 1 bit',0),('kör uç','150 dpi sıkıştırılmış',1)]

def smooth(R, h, w, cell, amp):
    a = R.normal(0, 1, (max(3, int(h / cell)) + 2, max(3, int(w / cell)) + 2)).astype(np.float32)
    im = Image.fromarray(a).resize((w, h), Image.BICUBIC); return np.asarray(im) * amp
def blur(a, s):  # 0-1 aralığında; 8 bit yeterli
    return np.asarray(Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255)).filter(ImageFilter.GaussianBlur(s)), np.float32) / 255

def isaret(R, D, tooth, c, r, k, bas, kisim=None, aciS=0.):
    """D (grafit yoğunluğu) katmanına ileri geri taranmış tek yuvarlak çizer."""
    ss = 4; pad = r * 1.9 + 1.2; n = int(2 * pad * P); im = Image.new('L', (n * ss, n * ss)); d = ImageDraw.Draw(im); S = P * ss
    cx = pad + R.normal(0, k['sap']); cy = pad + R.normal(0, k['sap']); rad = r * k['tasma'] * R.uniform(.93, 1.05); aci = math.radians(aciS + R.normal(0, 9)); ca, sa = math.cos(aci), math.sin(aci)
    uc = k['uc'] * R.uniform(.85, 1.15); pts = []
    if k['ara'] > 5: L = [(-rad * 1.05, R.normal(0, .15)), (rad * 1.05, R.normal(0, .15))]; pts = L + [(-rad * .9, R.normal(0, .3))]
    else:
        rr = max(.15, rad - uc / 2); t = -rr; yon = 1
        while t <= rr:
            x = math.sqrt(max(0, rr * rr - t * t)) + R.normal(0, .12)
            if R.random() < k['dolu'] or len(pts) < 2: pts += [(-x * yon, t), (x * yon, t + k['ara'] * .3)]; yon = -yon
            t += k['ara'] * R.uniform(.75, 1.25)
    if kisim is not None:  # yarım doldurulmuş: taramanın yalnızca bir yarısı
        if k['ara'] > 5: pts = [(u if u * kisim > 0 else 0, v) for u, v in pts[:2]]  # çizgi atan: yarım çizgi
        else:
            y = [(u, v) for u, v in pts if v * kisim >= -.1]; pts = y if len(y) > 1 else [(-rad * .7, .4 * kisim), (rad * .7, .5 * kisim)]
    q = [((cx + u * ca - v * sa) * S, (cy + u * sa + v * ca) * S) for u, v in pts]
    d.line(q, fill=255, width=max(1, int(uc * S)), joint='curve')
    a = np.asarray(im.resize((n, n), Image.BOX), np.float32) / 255
    x0 = int((c[0] - pad) * P); y0 = int((c[1] - pad) * P); sl = np.s_[y0:y0 + n, x0:x0 + n]
    b = bas * R.uniform(.85, 1.12)
    yog = a * np.clip(b + tooth[sl] * .16, 0, 1)  # kâğıt dokusu: grafit çıkıntılara tutunur
    D[sl] = np.maximum(D[sl], yog) + np.minimum(D[sl], yog) * .25
    return sl
def sil(R, D, sl, kalan):
    """Silgi: grafitin çoğunu alır, kalanı yayar."""
    y, x = sl; e = int(1.2 * P); s2 = np.s_[y.start - e:y.stop + e, x.start - e:x.stop + e]
    a = D[s2]; m = blur(a, 5) * .35 + a * .65; h, w = a.shape
    D[s2] = m * kalan * (1 + smooth(R, h, w, 9, .35)).clip(.2, 2)
def yazi(R, D, tooth, x, y, w):
    im = Image.new('L', (D.shape[1], D.shape[0])); d = ImageDraw.Draw(im); px = x
    while px < x + w:
        pts = [(px + i * .55 + R.normal(0, .25), y - (i % 2) * R.uniform(1.5, 3.6) + R.normal(0, .3)) for i in range(5)]
        d.line([(a * P, b * P) for a, b in pts], fill=255, width=int(.45 * P)); px += 3.4 + (R.random() < .2) * 3
    D += np.asarray(im, np.float32) / 255 * np.clip(.55 + tooth * .16, 0, 1)

def kagit(arg):
    form, plan, kal, tar, foto, seed, out, tdisi = arg
    R = np.random.default_rng(seed); k = dict(KALEM[kal]); t = dict(TARA[tar])
    a = np.asarray(Image.open(form).convert('L'), np.float32) / 255; H, W = a.shape
    if foto:  # fotokopi: kontrast artar, çizgiler kalınlaşıp yer yer kopar, benek düşer
        a = np.clip((blur(a, 1.4) - .5 + smooth(R, H, W, 6, .06)) * 3 + .45, 0, 1); ys, xs = R.integers(3, H - 3, 260), R.integers(3, W - 3, 260)
        for y, x in zip(ys, xs): a[y:y + R.integers(1, 4), x:x + R.integers(1, 4)] = .2
    a = blur(a, .8); ink = 1 - a * 1.0
    tooth = R.normal(0, 1, (H, W)).astype(np.float32); tooth = (np.asarray(Image.fromarray(np.uint8(np.clip(tooth * 40 + 128, 0, 255))).filter(ImageFilter.GaussianBlur(1.1)), np.float32) - 128) / 14
    D = np.zeros((H, W), np.float32); r = plan['r']; aciS = R.uniform(-60, 60); bas = k['bas']
    # silinenler önce çizilir: silgi komşu sorunun daha sonra atılan işaretini götürmesin
    for it, pos in zip(plan['items'], plan['pos']):
        if it['kind'] == 'silinti': sl = isaret(R, D, tooth, pos[it['alt']], r, k, bas, None, aciS); sil(R, D, sl, R.uniform(.08, .30))
    for it, pos in zip(plan['items'], plan['pos']):
        kd = it['kind']
        if kd == 'bos':
            if R.random() < .15: # kararsız öğrencinin kalem ucuyla dokunduğu nokta
                isaret(R, D, tooth, pos[R.integers(len(pos))], .35, dict(k, tasma=1, sap=.6, ara=.3), bas * .7)
            continue
        if kd == 'soluk': isaret(R, D, tooth, pos[it['pick']], r, k, bas * R.uniform(.38, .55), None, aciS)
        elif kd == 'yarim': isaret(R, D, tooth, pos[it['pick']], r, k, bas, R.choice([-1, 1]), aciS)
        else: isaret(R, D, tooth, pos[it['pick']], r, k, bas, None, aciS)
        if kd == 'cift': isaret(R, D, tooth, pos[it['alt']], r, k, bas, None, aciS)
    for c in plan['noPos']: isaret(R, D, tooth, c, plan.get('noR', 1.9), k, bas, None, aciS)
    if plan.get('bkPos'): isaret(R, D, tooth, plan['bkPos'], plan.get('bkR', 2.2), k, bas, None, aciS)
    yazi(R, D, tooth, *plan.get('yazi', (72, 56, 34)))
    if k.get('bulas'):  # el sürtmesi
        D += blur(D, 14) * .5
        for _ in range(3):
            y = int(R.uniform(100, 260) * P); D[y:y + int(12 * P)] += blur(np.roll(D[y:y + int(12 * P)], int(3 * P), 1), 12) * .35
    D = np.clip(D, 0, 1)
    paper = .955 + smooth(R, H, W, 500, .006) + tooth * .004
    grafit = 1 - .80 * D                               # grafit parlar: en koyusu bile toner kadar siyah değil
    yan = paper * np.minimum(grafit, 1) * (1 - ink * .88)
    # tarayıcı geometrisi: çıktı pikselinden kâğıda
    dpi = t['dpi']; ow, oh = int(210 / 25.4 * dpi), int(297 / 25.4 * dpi); s = P * 25.4 / dpi
    if s > 1: yan = blur(yan, .45 * s)
    yy, xx = np.mgrid[0:oh, 0:ow].astype(np.float32); th = math.radians(t['egim'] * R.choice([-1, 1]) * R.uniform(.7, 1.15) + (180 if t.get('ters') else 0))
    cx, cy = ow / 2 + R.normal(0, 1.0) * dpi / 25.4, oh / 2 + R.normal(0, 1.0) * dpi / 25.4; u, v = xx - cx, yy - cy
    X = (math.cos(th) * u + math.sin(th) * v) * s + W / 2; Y = (-math.sin(th) * u + math.cos(th) * v) * s * (1 + R.normal(0, 1) * t.get('hiz', .001)) + H / 2
    kv = t['kivrim'] * P; f1, f2 = R.uniform(0, 6.28, 2)
    X += kv * .5 * np.sin(Y / H * 5 + f1); Y += kv * np.sin(X / W * 4 + f2)
    if t.get('kat'): X += smooth(R, oh, ow, 260, .5 * P); Y += smooth(R, oh, ow, 260, .5 * P)
    xi = np.floor(X).astype(np.int32); yi = np.floor(Y).astype(np.int32); fx, fy = X - xi, Y - yi; ok = (xi >= 0) & (yi >= 0) & (xi < W - 1) & (yi < H - 1); xi = xi.clip(0, W - 2); yi = yi.clip(0, H - 2)
    g = (yan[yi, xi] * (1 - fx) + yan[yi, xi + 1] * fx) * (1 - fy) + (yan[yi + 1, xi] * (1 - fx) + yan[yi + 1, xi + 1] * fx) * fy
    g = np.where(ok, g, .93)
    if t.get('kat'):
        for _ in range(4): # kırışık gölgesi
            m, b, q = R.normal(0, .5), R.uniform(0, oh), R.uniform(.05, .12); g *= 1 - q * np.exp(-((yy - m * xx - b) / (dpi * .03)) ** 2)
    g *= 1 - t['golge'] * (xx / ow if R.random() < .5 else 1 - xx / ow)
    for _ in range(t.get('serit', 0)): x = R.integers(20, ow - 20); g[:, x:x + 2] *= R.uniform(.72, .88) # camda toz: boydan boya ince çizgi
    g = blur(g, t['bul']); g = np.clip(g / t['beyaz'], 0, 1) ** t.get('gama', 1)
    g = g * 255 + R.normal(0, t['gur'], g.shape)
    if t.get('bit'): g = np.where(g < 150, 0, 255)
    img = Image.fromarray(np.uint8(np.clip(g, 0, 255))); img.save(out, 'JPEG', quality=t['q'], dpi=(dpi, dpi)); return out

def main():
    fd, od, *ks = sys.argv[1:]; rast = None
    if '--rastgele' in ks: i = ks.index('--rastgele'); rast = int(ks[i + 1]); ks = ks[:i]
    os.makedirs(od, exist_ok=True); isler, kay = [], []; no = 0
    for kit in ks:
        subprocess.run(['pdftoppm', '-r', '300', '-gray', f'{fd}/{kit}.pdf', f'{fd}/{kit}'], check=True)
        fs = sorted(f for f in os.listdir(fd) if f.startswith(kit + '-') and f.endswith('.pgm'))
        for f, pl in zip(fs, json.load(open(f'{fd}/{kit}.json'))):
            sd = (rast or 0) * 100003 + no * 17 + 5
            if rast is None: kal, tar, foto = PLAN20[no % 20]
            else:
                RR = np.random.default_rng(sd + 1); kal = str(RR.choice(list(KALEM))); tar = str(RR.choice(list(TARA))); foto = int(RR.random() < .25)
            o = f'{od}/{no + 1:03d}-{kit}-{pl["idx"]}.jpg'; isler.append((f'{fd}/{f}', pl, kal, tar, foto, sd, o, 0)); kay.append(dict(sira=no + 1, kit=kit, kagit=pl['idx'], n=pl['n'], kalem=kal, tarayici=tar, fotokopi=foto)); no += 1
    with Pool(4) as p: p.map(kagit, isler, chunksize=1)
    json.dump(kay, open(f'{od}/kosullar.json', 'w'), ensure_ascii=False, indent=1)
if __name__ == '__main__': main()
