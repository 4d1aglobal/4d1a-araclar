import { test, expect, Page } from '@playwright/test';
import { trackExternalRequests } from './helpers';

// Okuma motorunun zor koşulları (sahte taramalar: gerçek kâğıt testi yerine geçmez) ve puanlama/analiz eklemeleri.

type Cond = { light?: boolean; shade?: number; warp?: number; erase?: number; noise?: number; rot?: number; dbl?: boolean };

/** Sayfada kâğıt üretir, bozar ve okur. Döner: sessiz hata, kontrol sayısı, kalite ve silinti satırları. */
async function readStressed(page: Page, cond: Cond, seeds = [11, 22, 33]) {
  return page.evaluate(async ({ cond, seeds }) => {
    const O = await import('/optik-okuma/logic.js'), F = await import('/optik-okuma/form.js');
    let sessiz = 0, kontrol = 0, toplam = 0, silinti = 0, silintiDogru = 0, cift = 0; const kalite: any[] = [];
    for (const seed of seeds) {
      const R = F.rng(seed), n = 60, ch = 5, ppm = 150 / 25.4, W = Math.round(210 * ppm), H = Math.round(297 * ppm);
      const c = F.makeCanvas(W, H), x = c.getContext('2d')!;
      F.drawForm(x, n, ch, 'Motor', ppm, {});
      const truth: number[] = [], erased: number[] = [];
      const dot = (q: number, k: number, rad: number, al: number) => { const b = O.bubble(q, k, n); x.fillStyle = `rgba(55,57,62,${al})`; x.beginPath(); x.arc((b[0] + (R() - 0.5) * 0.5) * ppm, (b[1] + (R() - 0.5) * 0.5) * ppm, rad * ppm, 0, 7); x.fill(); };
      for (let q = 0; q < n; q++) {
        if (cond.dbl && q === 7) { dot(q, 1, 1.85, 0.85); dot(q, 3, 1.85, 0.85); truth.push(-2); continue; }
        const pick = R() < 0.85 ? Math.floor(R() * ch) : -1; truth.push(pick);
        if (pick < 0) continue;
        dot(q, pick, 1.7 + R() * 0.35, cond.light ? 0.32 + R() * 0.2 : 0.72 + R() * 0.23);
        if (cond.erase && R() < 0.3) { dot(q, (pick + 1 + Math.floor(R() * 4)) % ch, 1.8, cond.erase); erased.push(q); }
      }
      const out = F.makeCanvas(W, H), y = out.getContext('2d')!; y.fillStyle = '#fbfbf8'; y.fillRect(0, 0, W, H);
      y.save(); y.translate(W / 2, H / 2); y.rotate((cond.rot || 0) * Math.PI / 180); y.scale(0.97, 0.97);
      if (cond.warp) { const S = 60; for (let s = 0; s < S; s++) { const sx = s * W / S, dy = Math.sin(s / S * Math.PI) * cond.warp * ppm; y.drawImage(c, sx, 0, W / S + 1, H, -W / 2 + sx, -H / 2 + dy, W / S + 1, H); } }
      else y.drawImage(c, -W / 2, -H / 2);
      y.restore();
      const d = y.getImageData(0, 0, W, H).data, g = new Uint8Array(W * H);
      for (let i = 0, j = 0; i < d.length; i += 4, j++) {
        let v = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
        if (cond.shade) v = v * (1 - cond.shade * ((j % W) / W));
        if (cond.noise) v += (R() - 0.5) * cond.noise;
        g[j] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
      const r: any = O.readPage(g, W, H, null);
      if (!r.ok) return { hata: r.error };
      kalite.push(r.kalite);
      r.answers.forEach((a: any, i: number) => {
        toplam++;
        if (a.st === 'ok' || a.st === 'bos') { if (a.pick !== truth[i]) sessiz++; } else kontrol++;
        if (a.st === 'cift') cift++;
        if (a.why === 'silinti' && erased.includes(i)) { silinti++; if (a.pick === truth[i]) silintiDogru++; }
      });
    }
    return { sessiz, kontrol, toplam, silinti, silintiDogru, cift, kalite };
  }, { cond, seeds });
}

test.describe('Optik okuma motoru: zor taramalar', () => {
  test('açık renk (yumuşak) kalemle doldurulmuş kâğıt: eşik kâğıda göre iner, kontrole yığılmaz', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const r: any = await readStressed(page, { light: true });
    expect(r.hata).toBeUndefined();
    expect(r.sessiz).toBe(0);
    expect(r.kontrol).toBeLessThanOrEqual(3); // eski sabit eşikle 180 soruda ~70 soru kontrole düşüyordu
    for (const k of r.kalite) expect(k.esik).toBeLessThan(0.25);
  });

  test('gölgeli, kıvrık, gürültülü ve eğik tarama: sessiz hata yok, ince hizalama kaymayı bulur', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const r: any = await readStressed(page, { light: true, shade: 0.35, warp: 1.4, noise: 30, rot: 1.5 });
    expect(r.hata).toBeUndefined();
    expect(r.sessiz).toBe(0);
    expect(r.kalite.some((k: any) => k.kayma >= 0.5)).toBe(true);
    const k: any = await readStressed(page, { warp: 1.6 });
    expect(k.sessiz).toBe(0);
    expect(k.kontrol).toBe(0);
  });

  test('yarım silinmiş ikinci işaret çift sayılmaz, kontrole "silinti" olarak düşer; gerçek çift işaret çift kalır', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const r: any = await readStressed(page, { light: true, erase: 0.2, dbl: true });
    expect(r.sessiz).toBe(0);
    expect(r.silinti).toBeGreaterThan(5);
    expect(r.silintiDogru).toBe(r.silinti); // önerilen cevap öğrencinin asıl işareti
    expect(r.cift).toBe(3); // her kâğıtta 8. soru
  });

  test('temiz taramada her cevabın güveni yüksek, kontrol ekranında neden yazar', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const r = await page.evaluate(async () => {
      const O = await import('/optik-okuma/logic.js'), F = await import('/optik-okuma/form.js');
      const key = 'ABCDEEDCBAABCDEEDCBAABCDEEDCBAABCDEEDCBA';
      const s = F.sample(40, 5, key, 7, { faint: 5 }), c = s.canvas, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, g = new Uint8Array(c.width * c.height);
      for (let i = 0, j = 0; i < d.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      const p: any = O.readPage(g, c.width, c.height, null);
      const okG = p.answers.filter((a: any) => a.st === 'ok').map((a: any) => a.g);
      return { min: Math.min(...okG), faint: p.answers[5].st, why: O.why(p.answers[5]), g5: p.answers[5].g, wrong: p.answers.filter((a: any, i: number) => a.st !== 'supheli' && a.pick !== s.truth[i]).length };
    });
    expect(r.wrong).toBe(0);
    expect(r.min).toBeGreaterThan(0.3);
    expect(r.faint).toBe('supheli');
    expect(r.why).toBe('soluk işaret');
    expect(r.g5).toBe(0);
    const q = await page.evaluate(async () => { const O = await import('/optik-okuma/logic.js'); return [O.qualityNote({ kontrast: 200, kayma: 0.3 }), O.qualityNote({ kontrast: 200, kayma: 1.5 }), O.qualityNote({ kontrast: 60, kayma: 0 })]; });
    expect(q[0]).toBe(''); expect(q[1]).toContain('kıvrık'); expect(q[2]).toContain('soluk');
  });
});

test.describe('Optik okuma motoru: kurşun kalem benzetiminde bulunanlar', () => {
  /** 40 soruluk kâğıt: tek işaretler koyu, verilen sorular çok açık; karekodlu, isteğe göre üst kenarı kaymış ve gürültülü. */
  const run = (page: Page, o: { al: number; noise?: number; bitShift?: number; bw?: boolean }) => page.evaluate(async (o) => {
    const O = await import('/optik-okuma/logic.js'), F = await import('/optik-okuma/form.js'), K = await import('/optik-okuma/okuyucu.js');
    const R = F.rng(5), n = 40, ppm = 170 / 25.4, W = Math.round(210 * ppm), H = Math.round(297 * ppm), c = F.makeCanvas(W, H), x = c.getContext('2d')!;
    F.drawForm(x, n, 5, 'Motor', ppm, { student: { name: 'Deneme', qrm: await F.qrModules(O.qrText({ exam: 'abc123', no: '42' })) } });
    if (o.bitShift) { // buruşma: ayar kareleri aşağı kaymış
      const y0 = Math.round(8.6 * ppm), h = Math.round(6 * ppm), x0 = Math.round(38 * ppm), w = Math.round(62 * ppm), id = x.getImageData(x0, y0, w, h);
      x.fillStyle = '#fff'; x.fillRect(x0, y0, w, h); x.putImageData(id, x0, y0 + Math.round(o.bitShift * ppm));
    }
    const dot = (q: number, k: number, al: number) => { const b = O.bubble(q, k, n); x.fillStyle = `rgba(60,60,64,${al})`; x.beginPath(); x.arc(b[0] * ppm, b[1] * ppm, 1.8 * ppm, 0, 7); x.fill(); };
    const faint = [4, 13, 22, 31], blank = [2, 9, 17, 26, 38];
    for (let q = 0; q < n; q++) if (!blank.includes(q)) dot(q, q % 5, faint.includes(q) ? o.al : 0.8);
    const id = x.getImageData(0, 0, W, H);
    for (let i = 0; i < id.data.length; i += 4) { let v = id.data[i] * (o.bw ? 1 : 0.86) + (o.bw ? 0 : 25) + (R() + R() - 1) * (o.noise || 0); if (o.bw) v = v < 150 ? 0 : 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; }
    x.putImageData(id, 0, 0);
    const s: any = await K.readCanvas(c, null);
    return { ok: s.ok, n: s.n, choices: s.choices, qr: s.qr && s.qr.no, note: O.qualityNote(s.kalite), faint: faint.map((q) => [s.answers[q].st, s.answers[q].pick === q % 5]), blank: blank.map((q) => s.answers[q].st), rest: s.answers.filter((a: any, q: number) => !faint.includes(q) && !blank.includes(q) && (a.st !== 'ok' || a.pick !== q % 5)).length };
  }, o);

  test('koyu işaretli kâğıtta çok açık işaret sessizce boş sayılmaz, kontrole düşer; boş soru boş kalır', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const r = await run(page, { al: 0.1, noise: 12 });
    expect(r.faint).toEqual(Array(4).fill(['supheli', true]));
    expect(r.blank).toEqual(Array(5).fill('bos'));
    expect(r.rest).toBe(0);
    expect(r.note).toBe('');
  });

  test('ayar kareleri kaymış, gürültülü kâğıt doğru düzenle ve karekoduyla okunur', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const r = await run(page, { al: 0.8, noise: 60, bitShift: 1.7 });
    expect([r.ok, r.n, r.choices, r.qr]).toEqual([true, 40, 5, '42']);
    expect(r.rest).toBe(0);
  });

  test('siyah beyaz taramada gri ton uyarısı çıkar', async ({ page }) => {
    await page.goto('/optik-okuma/');
    expect((await run(page, { al: 0.8, bw: true })).note).toContain('gri tona alın');
  });
});

test.describe('Puanlama ve analiz: birden çok doğru, güvenirlik, nokta çift serili', () => {
  test('birden çok doğru: çözülür, öğrencinin anahtarı, net, döküm ve analiz aynı sonucu verir (saf işlevler)', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const A = await import('/optik-okuma/kurum/analiz.js'), D = await import('/optik-okuma/kurum/dokum.js'), B = await import('/optik-okuma/kurum/defter.js');
      const p = A.parseAlt('3=AC, 5 = B/D\nB: 2=AE', 10, 2, 5), bad = A.parseAlt('3=AF, 12=AB, x', 10, 0, 5);
      const ex: any = { n: 10, choices: 5, penalty: 4, booklet: true, books: 2, keyA: 'ABCDEABCDE', keyB: 'EDCBAEDCBA', alt: p.map };
      const a1 = { no: '1', booklet: 'A', answers: 'ABADBABCDE' }; // 3. soruda A (kabul), 5. soruda B (kabul)
      const b1 = { no: '2', booklet: 'B', answers: 'EECBAEDCBA' }; // B kitapçığı 2. soruda E (kabul)
      const ev1 = A.evaluate(ex, a1, null), ev2 = A.evaluate(ex, b1, null);
      const key1 = A.keyOf(ex, a1), dk = D.breakdown(ex, { ...a1, key: key1 }).slice(0, 5).map((x: any) => x.sonuc);
      const wb = B.wrongBook(ex, a1, null).items.length;
      const inA = A.rowsInA({ ...ex, booklet: false }, [{ ...a1, ev: ev1 }])[0].answers;
      return { map: p.map, errors: p.errors, bad: bad.errors.length, ev1: [ev1.D, ev1.Y], ev2: [ev2.D, ev2.Y], key1, dk, wb, inA };
    });
    expect(r.map).toEqual({ A: { 3: 'AC', 5: 'BD' }, B: { 2: 'AE' } });
    expect(r.errors).toEqual([]);
    expect(r.bad).toBe(3);
    expect(r.ev1).toEqual([10, 0]);
    expect(r.ev2).toEqual([10, 0]);
    expect(r.key1).toBe('ABADBABCDE');
    expect(r.dk).toEqual(['Doğru', 'Doğru', 'Doğru', 'Doğru', 'Doğru']);
    expect(r.wb).toBe(0);
    expect(r.inA).toBe('ABCDEABCDE'); // analizde kabul edilen şık anahtar şıkkına çevrilir
  });

  test('KR-20, standart sapma ve ölçme hatası elle hesapla aynı; anahtar hatası nokta çift serili ve üst grup çeldiricisiyle yakalanır', async ({ page }) => {
    await page.goto('/optik-okuma/kurum/');
    const r = await page.evaluate(async () => {
      const A = await import('/optik-okuma/kurum/analiz.js');
      // 12 öğrenci, 10 soru; 10. sorunun anahtarı yanlış girilmiş (doğrusu B, anahtarda A)
      const key = 'ABCDEABCDA', ex: any = { n: 10, choices: 5, penalty: 0, keyA: key };
      const rows = Array.from({ length: 12 }, (_, s) => {
        const k = 12 - s; // başarı sırası
        let a = ''; for (let q = 0; q < 9; q++) a += (q + s) % 12 < k - 1 ? key[q] : 'E';
        a += s < 6 ? 'B' : 'A'; // başarılılar B, zayıflar A işaretliyor
        const x: any = { no: String(s + 1), answers: a }; x.ev = A.evaluate(ex, x, null); return x;
      });
      const ts = A.testStats(ex, rows), it = A.itemAnalysis(ex, rows);
      // elle: doğru sayıları, p·q, varyans (N'ye bölünmüş)
      const tot = rows.map((x: any) => [...x.answers].filter((c: string, q: number) => c === key[q]).length), N = tot.length, m = tot.reduce((a: number, b: number) => a + b, 0) / N;
      const vr = tot.reduce((a: number, t: number) => a + (t - m) ** 2, 0) / N;
      let pq = 0; for (let q = 0; q < 10; q++) { const p = rows.filter((x: any) => x.answers[q] === key[q]).length / N; pq += p * (1 - p); }
      const kr = (10 / 9) * (1 - pq / vr);
      return { ts, kr, ss: Math.sqrt(vr), m, q10: { rpb: it[9].rpb, ust: it[9].ustCeldirici }, q1: it[0].rpb, few: A.testStats(ex, rows.slice(0, 3)).kr20 };
    });
    expect(r.ts.kr20).toBeCloseTo(r.kr, 9);
    expect(r.ts.ss).toBeCloseTo(r.ss, 9);
    expect(r.ts.ort).toBeCloseTo(r.m, 9);
    expect(r.ts.sem).toBeCloseTo(r.ss * Math.sqrt(1 - r.kr), 9);
    expect(r.q10.rpb).toBeLessThan(0);
    expect(r.q10.ust).toBe('B');
    expect(r.q1).toBeGreaterThan(0);
    expect(r.few).toBeNull();
  });

  test('panel: birden çok doğru alanı kaydedilir, Analiz sekmesinde güvenirlik ve nokta çift serili görünür', async ({ page }) => {
    const external = trackExternalRequests(page);
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#kg-hide').click();
    await page.locator('#tab-sinav').click();
    await page.locator('#ex-new').click();
    await page.locator('#ex-ad').fill('Deneme'); await page.locator('#ex-n').fill('10');
    await page.locator('#ex-keyA').fill('ABCDEABCDE');
    await page.locator('#ex-more-iptal summary').click();
    await page.locator('#ex-alt').fill('3=AC');
    await expect(page.locator('#ex-alt-info')).toContainText('3. soru A ya da C');
    await page.locator('#ex-form button[type=submit]').click();
    await expect(page.locator('#kp-status')).toContainText('kaydedildi');
    await page.evaluate(async () => {
      const DB = await import('/optik-okuma/kurum/db.js');
      const ex = (await DB.all('sinav')).find((e: any) => e.ad === 'Deneme');
      const rows = ['ABADEABCDE', 'ABCDEABCDE', 'ABCDEABC  ', 'ABCDEA    ', 'ABCD      ', 'AB        ', 'ABCDEABCEE', 'A  DEABCDE'];
      await DB.putMany('sonuc', rows.map((a, i) => ({ sinavId: ex.id, no: String(100 + i), booklet: '', answers: a, kontrol: [], kaynak: 't', tarih: new Date().toISOString() })));
      window.dispatchEvent(new CustomEvent('kp-reload'));
    });
    await page.locator('#tab-analiz').click();
    await expect(page.locator('#an-test-stats')).toContainText('Güvenirlik (KR-20)');
    await expect(page.locator('#an-item-head')).toContainText('Nokta çift serili');
    // 3. soruda A işaretleyen öğrenci (kabul edilen ikinci cevap) doğru sayılır: 8 kâğıttan 2'si boş, 6 doğru → %75, A sütunu 0
    await expect(page.locator('#an-item-rows tr').nth(2).locator('td').nth(3)).toHaveText('%75');
    await expect(page.locator('#an-item-rows tr').nth(2).locator('td').nth(4)).toHaveText('0');
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });
});

test.describe('Optik okuma erişilebilirlik', () => {
  test('dar ekranda tablolar klavyeyle kaydırılabilir bölge; doğruluk kitinde konum bağlantıları okunur renkte', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/optik-okuma/kurum/');
    await page.locator('#kg-hide').click();
    const w = page.locator('#p-sinav .kp-tablewrap').first();
    await expect(w).toHaveAttribute('tabindex', '0');
    await expect(w).toHaveAttribute('role', 'region');
    expect(await w.locator('table').evaluate((t) => getComputedStyle(t).display)).toBe('table');
    // sonradan eklenen tablo kutusu da odaklanabilir olur
    const added = await page.evaluate(async () => { const d = document.createElement('div'); d.className = 'kp-tablewrap'; document.querySelector('#p-sinav')!.append(d); await new Promise((r) => setTimeout(r, 0)); return d.tabIndex; });
    expect(added).toBe(0);
    await page.goto('/optik-okuma/dogruluk/');
    const col = await page.locator('.ba-crumb a').first().evaluate((a) => getComputedStyle(a).color);
    expect(col).not.toBe('rgb(201, 210, 238)');
  });
});
