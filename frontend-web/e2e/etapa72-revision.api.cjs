// Etapa 7.2 · comprobaciones de la revisión final contra el backend 3a383c2 AISLADO (datos ficticios):
// 1. Cierres: al modificar una actividad de un período ya cerrado, el cierre se recalcula; se registra qué fechas cambian
//    (cerrado_en/updated_at) para decidir si una etiqueta «recalculado» tendría respaldo en el contrato.
// 2. Actividades: total_precio es global al filtro (no de la página), filtros y páginas coherentes con la base,
//    y la página posterior al último registro queda vacía con last_page actualizado.
// Uso: node e2e/etapa72-revision.api.cjs <salida.json>
const fs = require('fs')
const { api, apiToken, assertDisposableEnvironment, inspectBackend, psql } = require('./lib.cjs')

const out = process.argv[2]
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok: Boolean(ok), detail }); console.log(`${ok ? 'OK  ' : 'FALLO'} ${name}${detail ? ` · ${detail}` : ''}`) }
const unwrap = (data) => data?.data ?? data
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const money = (value) => Number(value).toFixed(2)

async function main() {
  await assertDisposableEnvironment()
  const { env } = inspectBackend()
  const sql = (q) => psql(env, q)
  const doc = await apiToken('doctora')
  const code = sql("SELECT codigo_paciente FROM pacientes WHERE codigo_paciente IS NOT NULL ORDER BY created_at LIMIT 1")
  check('paciente ficticio con código disponible', Boolean(code))

  // ---- 1. Recalculo de un cierre diario pasado ----
  const day = '2026-11-10' // martes del mes anterior: su cierre diario ya existe o se crea al registrar.
  const created = await api('POST', '/actividades', { codigo_paciente: code, fecha: day, actividad: 'Actividad ficticia 7.2 (recálculo)', precio: '11.00' }, doc)
  const activity = unwrap(created.data)
  check('actividad ficticia en un día pasado registrada', created.status === 201 && activity?.id, `HTTP ${created.status}`)
  const closure = () => sql(`SELECT ingresos || '|' || cantidad_actividades || '|' || to_char(cerrado_en, 'YYYY-MM-DD"T"HH24:MI:SS.US') || '|' || to_char(updated_at, 'YYYY-MM-DD"T"HH24:MI:SS.US') FROM cierres_caja WHERE periodo = 'dia' AND desde = '${day}'`).split('|')
  const expected = () => sql(`SELECT coalesce(sum(precio), 0) FROM actividades WHERE fecha::date = '${day}'`)
  const [ingresos1, , cerrado1, updated1] = closure()
  check('el cierre diario del día pasado existe y coincide con la base', ingresos1 !== undefined && money(ingresos1) === money(expected()), `cierre ${ingresos1} · actividades ${expected()}`)
  await sleep(1500)
  const edited = await api('PUT', `/actividades/${activity.id}`, { codigo_paciente: code, fecha: day, actividad: 'Actividad ficticia 7.2 (recálculo)', precio: '17.00' }, doc)
  check('modificación del movimiento histórico aceptada', edited.status === 200, `HTTP ${edited.status}`)
  const [ingresos2, , cerrado2, updated2] = closure()
  check('el cierre se actualiza tras modificar el movimiento histórico', money(ingresos2) === money(expected()) && Number(ingresos2) - Number(ingresos1) === 6, `${ingresos1} → ${ingresos2}`)
  const api2 = await api('GET', '/reportes/cierres?periodo=dia&per_page=100', null, doc)
  const listed = (api2.data?.data ?? []).find((item) => String(item.desde).slice(0, 10) === day)
  check('GET /reportes/cierres devuelve el importe recalculado', listed && money(listed.ingresos) === money(ingresos2), `API ${listed?.ingresos}`)
  const bothMove = cerrado2 !== cerrado1 && updated2 !== updated1
  check('contrato: al recalcular cambian cerrado_en Y updated_at (no se puede distinguir un recálculo)', bothMove, `cerrado_en ${cerrado1} → ${cerrado2} · updated_at ${updated1} → ${updated2}`)
  check('contrato: la respuesta no expone updated_at ni un indicador de recálculo', listed && !('updated_at' in listed) && !Object.keys(listed).some((key) => /recalc/i.test(key)), `campos: ${listed ? Object.keys(listed).sort().join(',') : '-'}`)
  const removed = await api('DELETE', `/actividades/${activity.id}`, null, doc)
  const [ingresos3] = closure()
  check('al eliminar el movimiento el cierre vuelve al importe original', removed.status === 200 && money(ingresos3) === money(ingresos1), `${ingresos2} → ${ingresos3}`)

  // ---- 2. Actividades: total global, filtros y páginas ----
  const month = '2026-11'
  const [y, m] = month.split('-')
  const dbTotal = sql(`SELECT count(*) || '|' || coalesce(sum(precio), 0) FROM actividades WHERE extract(year FROM fecha) = ${y} AND extract(month FROM fecha) = ${Number(m)}`).split('|')
  const p1 = await api('GET', `/actividades?mes=${Number(m)}&anio=${y}&per_page=5&page=1`, null, doc)
  check('Actividades: total del filtro (mes) igual a la base', p1.status === 200 && p1.data.total === Number(dbTotal[0]), `API ${p1.data.total} · base ${dbTotal[0]}`)
  check('Actividades: total_precio global del filtro igual a la base (no de la página)', money(p1.data.total_precio) === money(dbTotal[1]), `API ${p1.data.total_precio} · base ${dbTotal[1]}`)
  const pageSum = (p1.data.data ?? []).reduce((sum, item) => sum + Number(item.precio), 0)
  check('Actividades: con más de una página, la suma de la página no es el total', p1.data.last_page < 2 || money(pageSum) !== money(p1.data.total_precio) || p1.data.total <= 5, `página ${money(pageSum)} · total ${p1.data.total_precio} · páginas ${p1.data.last_page}`)
  const last = await api('GET', `/actividades?mes=${Number(m)}&anio=${y}&per_page=5&page=${p1.data.last_page}`, null, doc)
  const beyond = await api('GET', `/actividades?mes=${Number(m)}&anio=${y}&per_page=5&page=${p1.data.last_page + 1}`, null, doc)
  check('Actividades: la última página tiene los registros restantes', last.data.data.length === p1.data.total - 5 * (p1.data.last_page - 1), `${last.data.data.length} filas`)
  check('Actividades: una página posterior a la última llega vacía con last_page real (la interfaz retrocede)', beyond.status === 200 && beyond.data.data.length === 0 && beyond.data.last_page === p1.data.last_page, `HTTP ${beyond.status} · last_page ${beyond.data.last_page}`)
  const byPatient = await api('GET', `/actividades?codigo_paciente=${encodeURIComponent(code)}&per_page=100`, null, doc)
  const dbPatient = sql(`SELECT count(*) FROM actividades a JOIN pacientes p ON p.id = a.paciente_id WHERE p.codigo_paciente = '${code}'`)
  check('Actividades: filtro por paciente coherente con la base', byPatient.data.total === Number(dbPatient), `API ${byPatient.data.total} · base ${dbPatient}`)
  const tooMany = await api('GET', '/actividades?per_page=101', null, doc)
  check('Actividades: per_page > 100 → 422 (la interfaz nunca lo supera)', tooMany.status === 422, `HTTP ${tooMany.status}`)
  fs.writeFileSync(out, JSON.stringify({ results }, null, 2))
}

main().then(() => { const failed = results.filter((r) => !r.ok).length; console.log(`\n${results.length - failed}/${results.length}`); process.exit(failed ? 1 : 0) }, (error) => { console.error(error.message); process.exit(2) })
