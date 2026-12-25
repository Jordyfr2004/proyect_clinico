// Etapa 7.2 · Evidencias clínicas contra el backend 3a383c2 AISLADO con un FTP DESECHABLE (pyftpdlib en el espacio de red
// del contenedor del backend; nunca el FTP real). Solo archivos y pacientes ficticios.
// Cubre: carga, consulta, descarga (bytes idénticos), edición, eliminación, permisos por rol, archivos inválidos y caída
// del FTP. La caída del FTP la provoca quien ejecuta (detener/arrancar el contenedor) entre las fases:
//   node e2e/etapa72-evidencias.api.cjs <salida.json> todo        → con el FTP en marcha
//   node e2e/etapa72-evidencias.api.cjs <salida.json> sin-ftp     → con el FTP detenido
// Requiere E2E_API_URL, E2E_BACKEND_DIR y E2E_PSQL (como el resto de E2E) y una base con el marcador desechable.
const fs = require('fs')
const crypto = require('crypto')
const { api, apiToken, assertDisposableEnvironment, inspectBackend, psql } = require('./lib.cjs')

const API = process.env.E2E_API_URL
const [out, phase = 'todo'] = process.argv.slice(2)
const results = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')).results : []
const check = (name, ok, detail = '') => { results.push({ phase, name, ok: Boolean(ok), detail }); console.log(`${ok ? 'OK  ' : 'FALLO'} ${name}${detail ? ` · ${detail}` : ''}`) }

// PNG 1×1 válido y PDF mínimo válido (ficticios, generados aquí).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 10 10]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n')
const sha = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex')

async function upload(token, fields, file, method = 'POST', path = '/evidencias-clinicas') {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.append(key, value)
  if (method !== 'POST') form.append('_method', method)
  if (file) form.append('archivo', new Blob([file.data], { type: file.type }), file.name)
  const response = await fetch(`${API}${path}`, { method: 'POST', headers: { Accept: 'application/json', Authorization: `Bearer ${token}` }, body: form })
  const text = await response.text()
  let data = null
  try { data = JSON.parse(text) } catch { data = text }
  return { status: response.status, data }
}
async function download(token, id) {
  const response = await fetch(`${API}/evidencias-clinicas/${id}/archivo`, { headers: { Authorization: `Bearer ${token}` } })
  return { status: response.status, type: response.headers.get('content-type') ?? '', body: Buffer.from(await response.arrayBuffer()) }
}
const unwrap = (data) => data?.data ?? data

async function main() {
  await assertDisposableEnvironment()
  const { env } = inspectBackend()
  const sql = (q) => psql(env, q)
  const doc = await apiToken('doctora')
  const asis = await apiToken('asistente')
  const patientId = sql("SELECT id FROM pacientes WHERE cedula = 'QA-EVID-0072' LIMIT 1") || null
  let pid = patientId
  if (!pid) {
    const created = await api('POST', '/pacientes', { nombres: 'Tomás Ficticio Evidencias', cedula: 'QA-EVID-0072', telefono: '0990000072', direccion: 'Dirección ficticia 72', fecha_nacimiento: '1990-01-01' }, doc)
    pid = unwrap(created.data)?.id
    check('paciente ficticio creado para las evidencias', created.status === 201 && pid, `HTTP ${created.status}`)
  }
  const count = () => Number(sql(`SELECT count(*) FROM evidencias_clinicas WHERE paciente_id = '${pid}'`).split('\n')[0] || 0)

  if (phase === 'sin-ftp') {
    const before = count()
    const failed = await upload(doc, { paciente_id: pid, tipo: 'rx', descripcion: 'Subida con el FTP detenido' }, { data: PNG, type: 'image/png', name: 'rx-sin-ftp.png' })
    check('FTP caído: la subida falla con un error de servidor (no 2xx)', failed.status >= 500 && failed.status < 600, `HTTP ${failed.status} · ${typeof failed.data === 'object' ? failed.data?.message ?? '' : ''}`.slice(0, 160))
    check('FTP caído: no queda una evidencia huérfana en la base', count() === before, `antes ${before} · después ${count()}`)
    const existing = sql(`SELECT id FROM evidencias_clinicas WHERE paciente_id = '${pid}' LIMIT 1`)
    if (existing) {
      const file = await download(doc, existing)
      check('FTP caído: la descarga falla con un error (no devuelve un archivo vacío como válido)', file.status >= 400, `HTTP ${file.status} · ${file.body.length} bytes`)
      const listed = await api('GET', `/evidencias-clinicas/paciente/${pid}`, null, doc)
      check('FTP caído: la consulta de metadatos sigue respondiendo (no depende del FTP)', listed.status === 200, `HTTP ${listed.status}`)
    } else check('FTP caído: hay una evidencia previa para probar la descarga', false, 'ejecuta antes la fase «todo»')
    fs.writeFileSync(out, JSON.stringify({ results }, null, 2))
    return
  }

  const initial = count()
  // Archivos inválidos: tipo, extensión falsa, tamaño, sin archivo, tipo de evidencia desconocido.
  const badMime = await upload(doc, { paciente_id: pid, tipo: 'rx' }, { data: Buffer.from('texto plano ficticio'), type: 'text/plain', name: 'nota.txt' })
  check('inválido: .txt rechazado con 422', badMime.status === 422 && badMime.data?.errors?.archivo, `HTTP ${badMime.status}`)
  const fake = await upload(doc, { paciente_id: pid, tipo: 'rx' }, { data: Buffer.from('MZ ejecutable ficticio'), type: 'image/png', name: 'falso.png' })
  check('inválido: contenido que no es imagen con extensión .png rechazado con 422', fake.status === 422, `HTTP ${fake.status}`)
  const big = await upload(doc, { paciente_id: pid, tipo: 'documento' }, { data: Buffer.concat([PDF, Buffer.alloc(21 * 1024 * 1024 - PDF.length, 0x20)]), type: 'application/pdf', name: 'grande.pdf' })
  check('inválido: PDF de 21 MB rechazado (422 o 413)', big.status === 422 || big.status === 413, `HTTP ${big.status}`)
  const none = await upload(doc, { paciente_id: pid, tipo: 'rx' }, null)
  check('inválido: sin archivo rechazado con 422', none.status === 422, `HTTP ${none.status}`)
  const badType = await upload(doc, { paciente_id: pid, tipo: 'otro' }, { data: PNG, type: 'image/png', name: 'rx.png' })
  check('inválido: tipo de evidencia desconocido rechazado con 422', badType.status === 422, `HTTP ${badType.status}`)
  check('inválido: ninguna evidencia creada por los rechazos', count() === initial, `${initial} → ${count()}`)

  // Permisos: la asistente consulta pero no registra, edita ni elimina (role:doctora en store/update/destroy).
  const asisUpload = await upload(asis, { paciente_id: pid, tipo: 'rx' }, { data: PNG, type: 'image/png', name: 'rx-asistente.png' })
  check('permisos: la asistente no puede registrar (403)', asisUpload.status === 403, `HTTP ${asisUpload.status}`)
  const anon = await upload('token-invalido', { paciente_id: pid, tipo: 'rx' }, { data: PNG, type: 'image/png', name: 'rx.png' })
  check('permisos: sin sesión válida → 401', anon.status === 401, `HTTP ${anon.status}`)

  // Carga real al FTP desechable.
  const created = await upload(doc, { paciente_id: pid, tipo: 'rx', descripcion: 'Radiografía ficticia 7.2' }, { data: PNG, type: 'image/png', name: 'rx-ficticia-72.png' })
  const evidence = unwrap(created.data)
  check('carga: PNG válido registrado (201) en el FTP desechable', created.status === 201 && evidence?.id, `HTTP ${created.status}`)
  check('carga: una sola evidencia nueva en la base', count() === initial + 1, `${initial} → ${count()}`)
  const id = evidence?.id
  const pdf = await upload(doc, { paciente_id: pid, tipo: 'documento', descripcion: 'Documento ficticio 7.2' }, { data: PDF, type: 'application/pdf', name: 'documento-ficticio-72.pdf' })
  check('carga: PDF válido registrado (201)', pdf.status === 201, `HTTP ${pdf.status}`)

  // Consulta (ambos roles) y descarga con bytes idénticos.
  const listDoc = await api('GET', `/evidencias-clinicas/paciente/${pid}`, null, doc)
  const listAsis = await api('GET', `/evidencias-clinicas/paciente/${pid}`, null, asis)
  const ids = (data) => (Array.isArray(data) ? data : data?.data ?? []).map((item) => item.id)
  check('consulta: la doctora ve la evidencia nueva', listDoc.status === 200 && ids(listDoc.data).includes(id), `HTTP ${listDoc.status}`)
  check('consulta: la asistente puede consultar (role:doctora,asistente)', listAsis.status === 200 && ids(listAsis.data).includes(id), `HTTP ${listAsis.status}`)
  const fileDoc = await download(doc, id)
  check('descarga: bytes idénticos a los subidos (SHA-256)', fileDoc.status === 200 && sha(fileDoc.body) === sha(PNG), `HTTP ${fileDoc.status} · ${fileDoc.type}`)
  const fileAsis = await download(asis, id)
  check('descarga: la asistente también puede descargar (ruta del grupo de consulta)', fileAsis.status === 200 && sha(fileAsis.body) === sha(PNG), `HTTP ${fileAsis.status}`)
  const missing = await download(doc, '00000000-0000-4000-8000-000000000000')
  check('descarga: evidencia inexistente → 404', missing.status === 404, `HTTP ${missing.status}`)

  // Edición: descripción y tipo; la asistente no puede.
  const asisEdit = await api('PUT', `/evidencias-clinicas/${id}`, { descripcion: 'Edición de la asistente' }, asis)
  check('permisos: la asistente no puede editar (403)', asisEdit.status === 403, `HTTP ${asisEdit.status}`)
  const edited = await api('PUT', `/evidencias-clinicas/${id}`, { tipo: 'caso_clinico', descripcion: 'Descripción ficticia editada' }, doc)
  check('edición: la doctora cambia tipo y descripción (200)', edited.status === 200 && unwrap(edited.data)?.descripcion === 'Descripción ficticia editada' && unwrap(edited.data)?.tipo === 'caso_clinico', `HTTP ${edited.status}`)
  const badEdit = await api('PUT', `/evidencias-clinicas/${id}`, { tipo: 'otro' }, doc)
  check('edición: tipo inválido → 422 sin cambiar el registro', badEdit.status === 422 && sql(`SELECT tipo FROM evidencias_clinicas WHERE id = '${id}'`) === 'caso_clinico', `HTTP ${badEdit.status}`)

  // Eliminación: la asistente no puede; la doctora sí y el archivo deja de servirse.
  const asisDelete = await api('DELETE', `/evidencias-clinicas/${id}`, null, asis)
  check('permisos: la asistente no puede eliminar (403)', asisDelete.status === 403 && count() === initial + 2, `HTTP ${asisDelete.status}`)
  const removed = await api('DELETE', `/evidencias-clinicas/${id}`, null, doc)
  check('eliminación: la doctora elimina (200/204)', removed.status === 200 || removed.status === 204, `HTTP ${removed.status}`)
  check('eliminación: ya no figura entre las evidencias del paciente', !ids((await api('GET', `/evidencias-clinicas/paciente/${pid}`, null, doc)).data).includes(id))
  const after = await download(doc, id)
  check('eliminación: su archivo ya no se sirve (404)', after.status === 404, `HTTP ${after.status}`)
  fs.writeFileSync(out, JSON.stringify({ results }, null, 2))
}

main().then(() => { const failed = results.filter((r) => r.phase === phase && !r.ok).length; console.log(`\n${phase}: ${results.filter((r) => r.phase === phase).length - failed}/${results.filter((r) => r.phase === phase).length}`); process.exit(failed ? 1 : 0) }, (error) => { console.error(error.message); process.exit(2) })
