import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/** Sayfanın kendi üreticisiyle yapay taranmış kâğıt (PNG) üretir. */
async function paper(page: Page, n: number, key: string, no: string, seed: number) {
  const b64 = await page.evaluate(async ([n, key, no, seed]) => {
    const F = await import('/optik-okuma/form.js' as string);
    const { canvas } = F.sample(n, 5, key, seed, { no, name: 'Deneme Öğrenci', rot: 0.4 });
    return canvas.toDataURL('image/png').split(',')[1];
  }, [n, key, no, seed] as const);
  return { name: `k${seed}.png`, mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
}
const KEY20 = 'ABCDEABCDEABCDEABCDE';

test.describe('Optik Okuma tek sınav ekranı', () => {
  test('açılıştan örneklere ve kurum paneline ulaşılır, örnekler temizlenince durum yazısı da silinir', async ({ page }) => {
    await page.goto('/optik-okuma/');
    await expect(page.locator('.oo-start a')).toHaveAttribute('href', 'kurum/');
    await page.locator('#demo').click();
    await expect(page.locator('#rows tr')).toHaveCount(3);
    await expect(page.locator('#results-title')).toBeFocused();
    await expect(page.locator('#results-title')).toBeInViewport();
    await page.locator('#demo-clear').click();
    await expect(page.locator('#results')).toBeHidden();
    await expect(page.locator('#status')).toHaveText('');
  });

  test('anahtar kutusu numaralı yazımı çözer, eksik ve hatalı girişte uyarır', async ({ page }) => {
    await page.goto('/optik-okuma/');
    await page.locator('#opt-n').fill('300');
    await page.locator('#opt-n').blur();
    await expect(page.locator('#opt-n')).toHaveValue('120');
    await page.locator('#opt-n').fill('5');
    const key = page.locator('#opt-key'), info = page.locator('#key-info');
    await key.fill('1-A 2-B 3- 4-D 5-E');
    await expect(info).toContainText('5 soru girildi (1 iptal)');
    await expect(info).not.toHaveClass(/oo-warn/);
    await key.fill('ABC');
    await expect(info).toContainText('2 cevap eksik');
    await expect(info).toHaveClass(/oo-warn/);
    await key.fill('ABFCD');
    await expect(info).toContainText('Tanınmayan karakter atlandı: F');
    await page.locator('#opt-choices').selectOption('4');
    await key.fill('ABCDE');
    await expect(info).toContainText('Kâğıt 4 şıklı ama anahtarda E var (soru 5)');
  });

  test('anahtarsız okuma yönlendirir, aynı numara ve farklı soru sayısı uyarılır, ayrıntıda kâğıtlar arasında gezilir', async ({ page }) => {
    await page.goto('/optik-okuma/');
    const files = [await paper(page, 20, KEY20, '1042', 3), await paper(page, 20, KEY20, '1042', 4)];
    await page.locator('#drop input[type=file]').setInputFiles(files);
    await expect(page.locator('#status')).toContainText('2 sayfa okundu', { timeout: 30_000 });
    await expect(page.locator('#key-miss')).toBeVisible();
    await expect(page.locator('#queue-warn')).toContainText('Aynı numara birden çok kâğıtta: 1042');
    await page.locator('#key-go').click();
    await expect(page.locator('#opt-key')).toBeFocused();
    await page.locator('#opt-key').fill(KEY20.slice(0, 18));
    await expect(page.locator('#key-miss')).toBeHidden();
    await expect(page.locator('#key-info')).toContainText('Kâğıttaki soru sayısı: 20. 2 cevap eksik');
    await expect(page.locator('#queue-warn')).toContainText('2 kâğıdın soru sayısı');
    await page.locator('#opt-key').fill(KEY20);
    await expect(page.locator('#queue-warn')).not.toContainText('soru sayısı cevap anahtarının');

    await page.locator('#rows tr').first().focus();
    await page.keyboard.press(' ');
    await expect(page.locator('#detail-title')).toBeFocused();
    await expect(page.locator('#detail-prev')).toBeDisabled();
    await expect(page.locator('#detail-marks li')).toHaveCount(20);
    const wrong = Number(await page.locator('#rows tr').first().locator('td').nth(5).textContent());
    await expect(page.locator('#detail-marks .is-y')).toHaveCount(wrong);
    await page.locator('#detail-next').click();
    await expect(page.locator('#detail-title')).toContainText('k4.png');
    await expect(page.locator('#detail-next')).toBeDisabled();
    // numara düzeltilince uyarı kalkar, odak kutuda kalır
    const no = page.locator('#detail-booklet input');
    await no.fill('1043');
    await no.press('Enter');
    await expect(page.locator('#rows tr').nth(1).locator('td').nth(3)).toHaveText('1043');
    await expect(page.locator('#queue-warn')).not.toContainText('Aynı numara');
    await page.locator('#detail-close').click();
    await expect(page.locator('#detail')).toBeHidden();
    await expect(page.locator('#rows tr').nth(1)).toBeFocused();
  });

  test('okunan kâğıtlar tek basışla silinmez, indirilmeden kapatılırken tarayıcı sorar', async ({ page }) => {
    await page.goto('/optik-okuma/');
    await page.locator('#opt-key').fill(KEY20);
    await page.locator('#drop input[type=file]').setInputFiles([await paper(page, 20, KEY20, '1042', 5)]);
    await expect(page.locator('#rows tr')).toHaveCount(1, { timeout: 30_000 });
    const asks = () => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    expect(await asks()).toBe(true);
    await Promise.all([page.waitForEvent('download'), page.locator('#csv').click()]);
    expect(await asks()).toBe(false);
    await page.locator('#clear').click();
    await expect(page.locator('#clear')).toContainText('Evet');
    await expect(page.locator('#rows tr')).toHaveCount(1);
    await page.locator('#clear').click();
    await expect(page.locator('#results')).toBeHidden();
    await expect(page.locator('#clear')).toHaveText('Temizle');
  });

  test('tablo nete ve numaraya göre sıralanır, yalnızca kontrol gerekenler gösterilir; CSV aynı sırayla iner', async ({ page }) => {
    await page.goto('/optik-okuma/');
    await page.locator('#demo').click();
    await expect(page.locator('#rows tr')).toHaveCount(3);
    const nos = () => page.locator('#rows tr td:nth-child(4)').allTextContents();
    expect(await nos()).toEqual(['1042', '1057', '1063']);
    await page.locator('#view-sort').selectOption('net');
    expect(await nos()).toEqual(['1042', '1063', '1057']);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#csv').click()]);
    const csv = readFileSync((await dl.path())!, 'utf8').split('\r\n').slice(1).map((l) => l.split(';')[2]);
    expect(csv).toEqual(['1042', '1063', '1057']);
    await page.locator('#view-flag').check();
    expect(await nos()).toEqual(['1042', '1057']);
    // özet kutuları süzmeden etkilenmez
    await expect(page.locator('#t-count')).toHaveText('3');
    // gezinme görünen sırayı izler
    await page.locator('#rows tr').first().click();
    await page.locator('#detail-next').click();
    await expect(page.locator('#detail-title')).toContainText('Örnek kâğıt 2');
    await expect(page.locator('#detail-next')).toBeDisabled();
  });

  test('okunamayan sayfalar topluca, okunan kâğıt onayla listeden çıkarılır', async ({ page }) => {
    await page.goto('/optik-okuma/');
    await page.locator('#opt-key').fill(KEY20);
    const blank = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 850; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 850); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
    await page.locator('#drop input[type=file]').setInputFiles([await paper(page, 20, KEY20, '1', 6), { name: 'arka.png', mimeType: 'image/png', buffer: blank }, await paper(page, 20, KEY20, '2', 7)]);
    await expect(page.locator('#status')).toContainText('3 sayfa okundu', { timeout: 30_000 });
    await page.locator('#rows tr').nth(1).click();
    await expect(page.locator('#detail-info')).toContainText('Boş arka yüz');
    await page.locator('#drop-bad').click();
    await expect(page.locator('#rows tr')).toHaveCount(2);
    await expect(page.locator('#drop-bad')).toBeHidden();
    await expect(page.locator('#detail')).toBeHidden();
    await page.locator('#rows tr').first().click();
    await page.locator('#detail-remove').click();
    await expect(page.locator('#rows tr')).toHaveCount(2);
    await page.locator('#detail-remove').click();
    await expect(page.locator('#rows tr')).toHaveCount(1);
    await expect(page.locator('#detail-title')).toContainText('k7.png');
  });

  test('kontrol kuyruğunda görülmeyen soru karara bağlanmaz: basılı tutulan tuş, çift tıklama ve ayrıntıdan düzeltme', async ({ page }) => {
    await page.goto('/optik-okuma/');
    await page.locator('#opt-key').fill(KEY20);
    const files = await page.evaluate(async (key) => {
      const F = await import('/optik-okuma/form.js' as string);
      return [21, 22, 23].map((seed) => F.sample(20, 5, key, seed, { no: String(seed), dbl: 6 }).canvas.toDataURL('image/png').split(',')[1] as string);
    }, KEY20);
    await page.locator('#drop input[type=file]').setInputFiles(files.map((b, i) => ({ name: `c${i}.png`, mimeType: 'image/png', buffer: Buffer.from(b, 'base64') })));
    await expect(page.locator('#status')).toContainText('3 sayfa okundu', { timeout: 30_000 });
    const panel = page.locator('#review-panel'), info = page.locator('#rv-info');
    const ready = () => expect(panel).toHaveAttribute('aria-busy', 'false');
    await page.locator('#review').click();
    await expect(info).toContainText('3 soru kaldı');
    await ready();
    // C basılı tutulur: ilk basıştan sonraki yinelemeler sonraki kâğıtlara geçmez
    await page.keyboard.down('c');
    for (let i = 0; i < 8; i++) { await page.waitForTimeout(40); await page.keyboard.down('c'); }
    await page.keyboard.up('c');
    await expect(info).toContainText('2 soru kaldı');
    // satır çizilmeden gelen ikinci karar sayılmaz
    await ready();
    await page.evaluate(() => { const p = document.getElementById('review-panel')!; for (let i = 0; i < 2; i++) p.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true })); });
    await expect(info).toContainText('1 soru kaldı');
    await ready();
    await page.keyboard.press('ArrowLeft');
    await expect(info).toContainText('2 soru kaldı');
    await ready();
    // çift tıklama tek karar sayılır
    await page.waitForTimeout(600);
    await panel.getByRole('button', { name: 'C', exact: true }).dblclick({ delay: 60 });
    await page.waitForTimeout(200);
    await expect(info).toContainText('1 soru kaldı');
    // kuyruktaki soru kâğıt ayrıntısından düzeltilince panel eskimiş soruyu göstermez
    await page.locator('#rows tr').nth(2).click();
    await page.locator('#flags .oo-flag select').first().selectOption('0');
    await expect(info).toContainText('Kuyruk boş');
  });
});
