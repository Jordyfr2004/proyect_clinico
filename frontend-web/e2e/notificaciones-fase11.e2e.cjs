const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { assertDisposableEnvironment, psql, launch, login, outputPath, runAxe, api, apiToken } = require('./lib.cjs')

async function main() {
  const { env } = await assertDisposableEnvironment()
  const seeded = Number(psql(env, "SELECT count(*) FROM notificaciones_clinica WHERE titulo LIKE 'Notificacion ficticia%'").trim())
  for (let i = seeded; i < 45; i++) {
    const id = randomUUID()
    psql(env, "INSERT INTO notificaciones_clinica (id, evento_id, tipo, titulo, mensaje, created_at, updated_at) VALUES ('" + id + "', '" + randomUUID() + "', 'solicitud', 'Notificacion ficticia " + id + "', 'Dato ficticio de prueba', NOW() - INTERVAL '" + i + " minutes', NOW())")
  }
  psql(env, "UPDATE notificaciones_clinica SET leida_en = NULL WHERE titulo LIKE 'Notificacion ficticia%'")
  const token = await apiToken('doctora')
  const initial = await api('GET', '/notificaciones', null, token)
  assert.equal(initial.status, 200)
  assert.ok(initial.data.total >= 45)
  const browser = await launch()
  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await login(page, 'doctora')
    await page.getByRole('button', { name: /^Notificaciones/ }).click()
    const panel = page.getByRole('dialog', { name: 'Notificaciones clínicas' })
    await panel.getByRole('listitem').first().waitFor()
    assert.equal(await panel.getByRole('listitem').count(), 20)
    for (let pageNumber = 2; pageNumber <= initial.data.last_page; pageNumber++) {
      await panel.getByRole('button', { name: 'Cargar más', exact: true }).click()
      await page.waitForFunction((count) => document.querySelectorAll('.notification-item').length === count, Math.min(initial.data.total, pageNumber * 20))
    }
    assert.equal(await panel.getByRole('listitem').count(), initial.data.total)
    const titles = await panel.locator('.notification-item-title').allTextContents()
    assert.equal(new Set(titles).size, titles.length)
    await panel.getByRole('button', { name: 'Sin leer', exact: true }).click()
    await page.waitForFunction(() => !document.querySelector('.notification-panel [aria-label="Actualizar notificaciones"]')?.disabled)
    await panel.getByRole('button', { name: 'Marcar como leída', exact: true }).first().click()
    await panel.getByText('Notificación marcada como leída.', { exact: true }).waitFor()
    for (const width of [390, 768, 1366]) {
      await page.setViewportSize({ width, height: 900 })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
      assert.deepEqual(await runAxe(page), [])
      await page.screenshot({ path: outputPath('notificaciones-' + width + '.png') })
    }
    await panel.getByRole('button', { name: 'Marcar todas como leídas' }).click()
    const confirm = page.getByRole('alertdialog')
    await confirm.getByRole('button', { name: 'Marcar todas', exact: true }).click()
    await panel.getByText('No hay notificaciones sin leer.', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Notificaciones, ninguna sin leer' }).waitFor()
    const final = await api('GET', '/notificaciones', null, token)
    assert.equal(final.data.no_leidas, 0)
    await page.keyboard.press('Escape')
    const assistant = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const ap = await assistant.newPage()
    await login(ap, 'asistente')
    await ap.getByRole('button', { name: 'Notificaciones, ninguna sin leer' }).click()
    await ap.getByRole('button', { name: 'Sin leer', exact: true }).click()
    await ap.getByText('No hay notificaciones sin leer.', { exact: true }).waitFor()
    assert.deepEqual(errors, [])
    console.log('Notificaciones: todas las páginas, filtro, marcado individual y masivo compartido, contador, teclado, axe y 390/768/1366 px aprobados.')
  } finally { await browser.close() }
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
