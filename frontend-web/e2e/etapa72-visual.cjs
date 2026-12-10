// Etapa 7.2 · inspección visual medida de la integración 7.1 (campana, panel, cierres, agenda) con Google Chrome:
// ambos roles × 375/768/1024/1280/1440/1920 px × texto al 100 % y 200 %. Guarda capturas y una tabla de medidas.
// Uso: E2E_BASE_URL=… E2E_API_URL=… node e2e/etapa72-visual.cjs <carpeta>
const fs = require('fs')
const path = require('path')
const { BASE, authenticate, launch, settle } = require('./lib.cjs')

const out = process.argv[2]
const WIDTHS = [375, 768, 1024, 1280, 1440, 1920]
const ZOOM_200 = 'html { font-size: 200% !important; }'

async function measure(page) {
  return page.evaluate(() => {
    const rect = (el) => el && el.getBoundingClientRect()
    const header = rect(document.querySelector('.admin-header'))
    const bell = rect(document.querySelector('.notification-trigger'))
    const others = [...document.querySelectorAll('.admin-header button, .admin-header a')].filter((el) => !el.closest('.notification-root') && el.getBoundingClientRect().width > 0)
    const overlaps = bell ? others.filter((el) => { const r = el.getBoundingClientRect(); return r.left < bell.right - 0.5 && r.right > bell.left + 0.5 && r.top < bell.bottom - 0.5 && r.bottom > bell.top + 0.5 }).length : null
    return {
      desbordeDoc: document.documentElement.scrollWidth > window.innerWidth + 1,
      campana: bell ? { visible: bell.width >= 24 && bell.left >= 0 && bell.right <= window.innerWidth + 0.5, tam: `${Math.round(bell.width)}×${Math.round(bell.height)}` } : null,
      solapes: overlaps,
      altoCabecera: header ? Math.round(header.height) : null,
    }
  })
}

async function panelMeasure(page) {
  return page.evaluate(() => {
    const panel = document.querySelector('.notification-panel')?.getBoundingClientRect()
    const header = document.querySelector('.admin-header')?.getBoundingClientRect()
    if (!panel) return { panel: false }
    return { panel: true, dentro: panel.left >= -0.5 && panel.right <= window.innerWidth + 0.5 && panel.bottom <= window.innerHeight + 0.5, tapaCabecera: header ? panel.top < header.bottom - 1 : null, ancho: Math.round(panel.width) }
  })
}

;(async () => {
  fs.mkdirSync(out, { recursive: true })
  const browser = await launch()
  const rows = []
  for (const role of ['doctora', 'asistente']) {
    for (const width of WIDTHS) {
      const context = await browser.newContext({ viewport: { width, height: width < 768 ? 740 : 900 } })
      await authenticate(context, role)
      const page = await context.newPage()
      await page.goto(`${BASE}/dashboard`); await page.locator('main h1').first().waitFor(); await settle(page, 600)
      for (const zoom of [100, 200]) {
        if (zoom === 200) { await page.addStyleTag({ content: ZOOM_200 }); await settle(page, 400) }
        const base = await measure(page)
        await page.locator('.notification-trigger').click()
        await page.getByRole('dialog', { name: 'Notificaciones clínicas' }).waitFor()
        await settle(page, 400)
        const panel = await panelMeasure(page)
        await page.screenshot({ path: path.join(out, `campana-${role}-${width}-${zoom}.png`) })
        await page.keyboard.press('Escape')
        const focusBack = await page.evaluate(() => document.activeElement?.classList.contains('notification-trigger'))
        rows.push({ role, width, zoom, ...base, campana: JSON.stringify(base.campana), ...panel, focoVuelve: focusBack })
      }
      if (role === 'doctora' && [375, 1280].includes(width)) {
        await page.goto(`${BASE}/caja`); await page.getByRole('region', { name: 'Cierres de caja' }).waitFor(); await settle(page, 800)
        await page.getByRole('region', { name: 'Cierres de caja' }).screenshot({ path: path.join(out, `cierres-${width}.png`) })
        rows.push({ role, width, zoom: 'caja', desbordeDoc: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1) })
      }
      if ([375, 1280].includes(width)) {
        await page.goto(`${BASE}/agenda`); await page.locator('main h1').first().waitFor(); await settle(page, 800)
        await page.screenshot({ path: path.join(out, `agenda-${role}-${width}.png`) })
        rows.push({ role, width, zoom: 'agenda', desbordeDoc: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1) })
      }
      await context.close()
    }
  }
  await browser.close()
  fs.writeFileSync(path.join(out, 'medidas.json'), JSON.stringify(rows, null, 2))
  const bad = rows.filter((r) => r.desbordeDoc || r.solapes > 0 || r.dentro === false || r.tapaCabecera === true || r.focoVuelve === false || (r.campana && !JSON.parse(r.campana)?.visible))
  console.log(`${rows.length} medidas · ${bad.length} con defecto`)
  for (const r of bad) console.log(JSON.stringify(r))
  process.exit(bad.length ? 1 : 0)
})().catch((error) => { console.error(error); process.exit(2) })
