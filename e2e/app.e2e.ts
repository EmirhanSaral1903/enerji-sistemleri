import { expect, test, type Page } from '@playwright/test'
import { ms } from './slow'

/*
 * Uçtan uca arayüz testleri: tanıtım turu, enerji ışınlama, eğime göre rota planlama, su üretim istasyonu,
 * görev raporu, Mars iniş adayları ve çevrimdışı çalışma. Yayın derlemesi üzerinde koşar (playwright.config.ts).
 */

const panel = (page: Page) => page.locator('aside.panel')

/** Sahne ve NASA verisi yüklenene kadar bekler (üç boyutlu tuval + kutup verisi) */
async function ready(page: Page) {
  await expect(page.locator('canvas').first()).toBeVisible()
  await expect(page.getByText('Ay & Mars Enerji Atlası')).toBeVisible()
}

/** Arka plan işçisindeki hesaplar bitene kadar bekler (workerClient <html data-busy> işaretler) */
async function idle(page: Page, timeout = ms(60_000)) {
  await expect(page.locator('html')).not.toHaveAttribute('data-busy', /.*/, { timeout })
}

test.describe('tanıtım turu', () => {
  test('ilk ziyarette tur önerilir, adımlar arasında ilerlenir ve tur biter', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto('./')
    await ready(page)
    const offer = page.locator('.tour.offer')
    await expect(offer).toBeVisible()
    await offer.getByRole('button', { name: /Turu başlat/ }).click()

    const tour = page.getByRole('dialog', { name: 'Tanıtım turu' })
    await expect(tour).toBeVisible()
    const count = tour.locator('.tour-count')
    await expect(count).toHaveText(/^1 \/ \d+$/)
    const total = Number((await count.textContent())!.split('/')[1])
    expect(total).toBeGreaterThanOrEqual(8)

    // Güney kutbu adımı analiz panelini açar
    await tour.getByRole('button', { name: /İleri/ }).click()
    await expect(tour.locator('b')).toHaveText('Ay’ın güney kutbu')
    await expect(panel(page)).toBeVisible()

    // Işınlama adımına atla: ışınlama paneli açılır ve senaryo sonucu görünür
    const beamStep = await tour.locator('.tour-dots button').count()
    expect(beamStep).toBe(total)
    for (let i = 2; i < total; i++) {
      await tour.getByRole('button', { name: /İleri/ }).click()
      const title = await tour.locator('b').textContent()
      if (title === 'Gölgeye enerji ışınla') {
        await expect(panel(page).getByRole('heading', { name: 'Enerji ışınlama' })).toBeVisible()
        await expect(panel(page).locator('.los.ok').first()).toBeVisible()
      }
      if (title === 'Mars’ta su buzu ve insanlı iniş') {
        await expect(panel(page).getByRole('heading', { name: /İnsanlı iniş bölgesi adayları/ })).toBeVisible()
      }
    }
    await expect(count).toHaveText(`${total} / ${total}`)
    await tour.getByRole('button', { name: /Bitir/ }).click()
    await expect(tour).toBeHidden()
    // Tur görüldü olarak işaretlenir: yeniden yüklemede öneri çıkmaz
    await page.goto('./')
    await ready(page)
    await expect(page.locator('.tour.offer')).toBeHidden()
    expect(errors).toEqual([])
  })
})

test.describe('enerji ışınlama', () => {
  test('hazır senaryo kenardan krater tabanına açık görüş hattı ve güç bütçesi verir', async ({ page }) => {
    await page.goto('./?b=moon&mode=beam')
    await ready(page)
    const p = panel(page)
    await expect(p.getByRole('heading', { name: 'Enerji ışınlama' })).toBeVisible()
    await p.getByRole('button', { name: /Shackleton kenarı → krater tabanı/ }).click()
    await expect(p.locator('.los.ok').first()).toContainText('Görüş hattı açık')
    await expect(page).toHaveURL(/tx=-?\d/)
    await expect(page).toHaveURL(/rx=-?\d/)
    // Kule alçaltılınca ışın araziye çarpabilir; sonuç kutusu her durumda bir karar verir
    await expect(p.locator('.los').first()).toHaveText(/Görüş hattı açık|araziye çarpıyor/)
  })

  test('paylaşılan bağlantı ışınlama durumunu geri kurar', async ({ page }) => {
    await page.goto('./?b=moon&mode=beam&tx=-89.4700,-138.0400&rx=-89.5276,-148.7070&tech=lazer&tower=50')
    await ready(page)
    await expect(panel(page).locator('.los.ok').first()).toContainText('Görüş hattı açık')
  })
})

test.describe('rota planlama', () => {
  test('örnek rota eğime ve ışına göre yeniden planlanır, kapsama artar ve geri alınabilir', async ({ page }) => {
    await page.goto('./?b=moon&mode=beam')
    await ready(page)
    const p = panel(page)
    await p.getByRole('button', { name: /Shackleton kenarı → krater tabanı/ }).click()
    await p.getByRole('button', { name: /^Örnek:/ }).click()
    const coverage = p.locator('.stat', { hasText: 'rotanın ışın alan kısmı' }).locator('span')
    await expect(coverage).toHaveText(/%\d+/)
    const before = Number((await coverage.textContent())!.replace(/\D/g, ''))

    await p.getByRole('button', { name: /Eğime ve ışına göre planla/ }).click()
    const result = p.locator('.los', { hasText: /Rota .*yeniden çizildi|bacakta/ })
    await expect(result).toBeVisible({ timeout: ms(60_000) })
    await expect(result).toContainText('yeniden çizildi')
    await expect(page).toHaveURL(/r=-?\d/)
    const after = Number((await coverage.textContent())!.replace(/\D/g, ''))
    expect(after).toBeGreaterThanOrEqual(before)

    await result.getByRole('button', { name: /geri al/i }).click()
    await expect(result).toBeHidden()
    await expect(coverage).toHaveText(`%${before}`)
  })
})

test.describe('su üretim istasyonu', () => {
  test('kenar kulesi analizinde yıllık su üretimi hesaplanır ve ışınlama modunda açılır', async ({ page }) => {
    await page.goto('./?b=moon&p=-89.47,-138.04&h=10&panel=dikey')
    await ready(page)
    const p = panel(page)
    await expect(p.getByRole('heading', { name: /Su üretim istasyonu/ })).toBeVisible({ timeout: ms(40_000) })
    await idle(page)
    await expect(p.locator('.los.ok', { hasText: /Yılda [\d,]+ t su/ })).toBeVisible({ timeout: ms(40_000) })
    // Başa baş: istasyon kütlesi ve su olarak geri ödeme süresi
    const pay = p.locator('.payback')
    await expect(pay).toContainText('Başa baş')
    await expect(pay.locator('.stat', { hasText: 'su olarak başa baş' }).locator('span')).toHaveText(/\d+ (hafta|ay|yıl)/)
    await p.getByRole('button', { name: /Işınlama modunda aç/ }).click()
    await expect(p.getByRole('heading', { name: 'Enerji ışınlama' })).toBeVisible()
    await expect(page).toHaveURL(/mode=beam.*r=/)
  })

  test('görev raporu açılır, PDF olarak indirilir', async ({ page }) => {
    await page.goto('./?b=moon&p=-89.47,-138.04&h=10&panel=dikey')
    await ready(page)
    const p = panel(page)
    await expect(p.getByRole('heading', { name: /Su üretim istasyonu/ })).toBeVisible({ timeout: ms(40_000) })
    await idle(page)
    await p.getByRole('button', { name: /Görev raporu|tek sayfalık rapor/ }).click()
    const dialog = page.locator('.report-box')
    await expect(dialog.locator('.report-page img')).toBeVisible({ timeout: ms(60_000) })
    const pdf = dialog.getByRole('button', { name: /PDF/ })
    await expect(pdf).toBeEnabled()
    const [download] = await Promise.all([page.waitForEvent('download'), pdf.click()])
    expect(download.suggestedFilename()).toMatch(/^gorev-raporu-moon-.*\.pdf$/)
    await dialog.getByRole('button', { name: /Kapat|×/ }).click()
    await expect(dialog).toHaveCount(0)
  })
})

test.describe('Mars su buzu', () => {
  test('iniş adayları SWIM ile puanlanır, buz ovaları gezgin bölgelerinin önünde', async ({ page }) => {
    await page.goto('./?b=mars&mode=landing')
    await ready(page)
    const p = panel(page)
    await expect(p.getByRole('heading', { name: /İnsanlı iniş bölgesi adayları/ })).toBeVisible()
    const cards = p.locator('.site-list > li')
    await expect(cards).toHaveCount(9)
    const names = await cards.locator('.site-head > b:first-of-type').allTextContents()
    expect(names.indexOf('Arcadia Ovası')).toBeLessThan(names.indexOf('Jezero krateri'))
    await cards.filter({ hasText: 'Arcadia Ovası' }).getByRole('button', { name: 'İncele' }).click()
    await expect(p.getByRole('heading', { name: 'Arcadia Ovası' })).toBeVisible()
    await expect(p.getByRole('heading', { name: /NASA SWIM/ })).toBeVisible()
    await expect(p.getByText(/Bu noktada buz tutarlılığı/)).toBeVisible()
  })
})

test.describe('küre üzerinde buz katmanı', () => {
  test('Mars ve Ay’da su buzu katmanı açılır, Mars’ta derinlik seçilir', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto('./?b=mars')
    await ready(page)
    const btn = page.locator('.toolbar button', { hasText: /❄/ })
    await expect(btn).toBeEnabled({ timeout: ms(40_000) })
    await btn.click()
    const legend = page.locator('.legend', { hasText: 'NASA SWIM' })
    await expect(legend).toBeVisible()
    await legend.getByRole('button', { name: '0–1 m' }).click()
    await expect(legend.getByRole('button', { name: '0–1 m' })).toHaveClass(/on/)
    await btn.click()
    await expect(legend).toBeHidden()

    await page.goto('./?b=moon')
    await ready(page)
    await expect(btn).toBeEnabled({ timeout: ms(40_000) })
    await btn.click()
    await expect(page.locator('.legend', { hasText: 'LRO Diviner' })).toBeVisible()
    expect(errors).toEqual([])
  })
})

test.describe('Artemis başa baş', () => {
  test('ışınla buza ulaşılan bölgelerde su istasyonu başa baş süresi gösterilir', async ({ page }) => {
    await page.goto('./?b=moon&mode=artemis')
    await ready(page)
    const p = panel(page)
    await expect(p.getByRole('heading', { name: /Artemis III aday bölgeleri/ })).toBeVisible()
    await expect(p.getByText(/10 kW lazerli su istasyonu/).first()).toBeVisible({ timeout: ms(60_000) })
    await expect(p.getByText(/başa baş \d+ (hafta|ay|yıl)/).first()).toBeVisible()
  })
})

test.describe('çevrimdışı çalışma', () => {
  test('service worker kurulduktan sonra bağlantı olmadan site ve NASA verisi açılır', async ({ page, context }) => {
    await page.goto('./?b=moon&p=-89.47,-138.04&h=10&panel=dikey')
    await ready(page)
    // Kurulum sırasında sayfa, veri ve kod önbelleğe alınır
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready
      if (!reg.active) throw new Error('etkin service worker yok')
    })
    // Kurulum bitince sayfa, NASA verisi ve kutup/Diviner dosyaları önbellekte olmalı
    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            const names = ['./', 'data/moon_elev.bin', 'data/moon_dem_s.bin', 'data/moon_ice_s.bin', 'data/mars_ice_0_1.bin']
            const hits = await Promise.all(names.map(async (n) => !!(await caches.match(new URL(n, document.baseURI).href, { ignoreSearch: true })) || !!(await caches.match(new URL(n + '.dz', document.baseURI).href))))
            return hits.every(Boolean)
          }),
        { timeout: ms(60_000) },
      )
      .toBe(true)

    await context.setOffline(true)
    await page.reload()
    await ready(page)
    const p = panel(page)
    await expect(p.getByText('LOLA rakımı:')).toBeVisible()
    await expect(p.getByText('NASA verisi').first()).toBeVisible()
    // Kutup verisi (ufuk, Diviner buzu) de önbellekten gelir
    await expect(p.getByRole('heading', { name: /Su buzu ve yerinde üretim/ })).toBeVisible({ timeout: ms(40_000) })
    await context.setOffline(false)
  })
})

test.describe('telefon görünümü', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('alt panel tutamaçla küçülür, sürüklenerek tam açılır ve sayfa yana taşmaz', async ({ page }) => {
    await page.goto('./?b=moon&p=-89.47,-138.04')
    await ready(page)
    await expect(panel(page)).toBeVisible()
    const height = async () => Math.round((await panel(page).boundingBox())!.height)
    await expect.poll(height).toBeGreaterThan(400)

    const handle = page.locator('.sheet-handle')
    await handle.tap()
    await expect.poll(height).toBeLessThan(120)
    await expect(handle).toHaveAttribute('aria-expanded', 'false')

    // Tutamaç yukarı sürüklenince panel en yakın durağa (tam) oturur
    const box = (await handle.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + 18)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, 300, { steps: 4 })
    await page.mouse.move(box.x + box.width / 2, 120, { steps: 4 })
    await page.mouse.up()
    await expect.poll(height).toBeGreaterThan(690)

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
})
