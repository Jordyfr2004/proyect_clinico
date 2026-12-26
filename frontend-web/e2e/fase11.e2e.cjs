const assert = require('node:assert/strict')
const { BASE, assertDisposableEnvironment, launch, login, outputPath } = require('./lib.cjs')

async function main() {
  await assertDisposableEnvironment()
  const browser = await launch()
  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await login(page, 'doctora')
    await page.goto(BASE + '/')
    const panel = page.getByRole('region', { name: 'Solicitudes pendientes' })
    await panel.getByRole('link', { name: 'Ver citas médicas' }).click()
    const pending = page.getByRole('tab', { name: /Solicitudes pendientes/ })
    assert.equal(await pending.getAttribute('aria-selected'), 'true')
    assert.equal(new URL(page.url()).searchParams.get('tab'), 'solicitudes')
    await page.reload()
    assert.equal(await pending.getAttribute('aria-selected'), 'true')
    await page.getByRole('tab', { name: /Citas registradas/ }).click()
    assert.equal(new URL(page.url()).searchParams.get('tab'), null)
    await page.goBack()
    assert.equal(await pending.getAttribute('aria-selected'), 'true')
    await page.goForward()
    assert.equal(await page.getByRole('tab', { name: /Citas registradas/ }).getAttribute('aria-selected'), 'true')
    await page.goto(BASE + '/citas-medicas?tab=solicitudes&solicitud=00000000-0000-4000-8000-000000000000')
    await page.getByText(/La solicitud de la notificación ya no está pendiente/).waitFor()
    await page.reload()
    await page.getByText(/La solicitud de la notificación ya no está pendiente/).waitFor()
    await page.screenshot({ path: outputPath('fase11-solicitudes.png') })
    await page.setViewportSize({ width: 390, height: 844 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
    assert.deepEqual(errors, [])
    console.log('Fase 1.1 aprobada: Dashboard, URL, recarga, atrás, adelante, notificación y 390 px.')
  } finally { await browser.close() }
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
