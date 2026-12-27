import { useRef, useState } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import { isAxiosError } from 'axios'
import { Button } from '../../components/ui/Button'
import { Notice } from '../../components/ui/Notice'
import { ErrorState } from '../../components/states/ErrorState'
import { LoadingState } from '../../components/states/LoadingState'
import { useConfirmDialog, discardChangesOptions } from '../../components/ui/useConfirmDialog'
import { markClinicalQueriesStale, useClinicalQuery } from '../../services/clinicalQuery'
import { useAuth } from '../auth/authContext'
import { getOdontogram, type Odontogram, type JsonObject } from './odontogramService'
import { getPatientClinicalAppointments, patientAppointmentsKey } from './patientAppointments'
import { useClinicalUnsavedChanges } from './odontogramUnsavedChanges'
import { toothName } from './odontogramDisplay'
import type { Patient } from './patientService'
import { categories, conditionLabel, confirmEvaluation, dentalConditions, differences, findingDifferences, evaluationOf, getDentalHistory, getDentalRevision, quadrants, surfaces, wholeConditions, type Evaluation, type Finding } from './dentalEvaluation'
import { dentalDateLabel } from './dentalDates'
import './dentalWorkspace.css'

function ToothDrawing({ piece }: { piece: number }) {
  const n = piece % 10
  const type = n <= 2 ? 'incisivo' : n === 3 ? 'canino' : Math.floor(piece / 10) < 5 && n <= 5 ? 'premolar' : 'molar'
  const paths = { incisivo: 'M8 4h20v12l-6 17h-8L8 16Z', canino: 'M18 2 29 11 24 26 18 34 12 26 7 11Z', premolar: 'M7 5Q12 1 18 6Q24 1 29 5L26 19 23 33 18 23 13 33 10 19Z', molar: 'M5 5Q10 0 18 5Q26 0 31 5L29 22 25 33 20 24 16 24 11 33 7 22Z' }
  return <svg aria-hidden="true" viewBox="0 0 36 36" data-anatomy={type}><path d={paths[type]} fill="currentColor" fillOpacity=".12" stroke="currentColor" strokeWidth="1.6"/><path d={type === 'molar' ? 'M10 12h16M18 7v12' : type === 'premolar' ? 'M11 12h14' : 'M12 11h12'} fill="none" stroke="currentColor"/></svg>
}

function SurfaceDiagram({ piece, value, onChange }: { piece: number; value: string; onChange: (v: string) => void }) {
  const available = surfaces(piece)
  const mesialRight = [1, 4, 5, 8].includes(Math.floor(piece / 10))
  const regions = [
    { surface: 'vestibular', path: 'M5 5H95L70 30H30Z', x: 50, y: 18, letter: 'V' },
    { surface: available[4], path: 'M5 95H95L70 70H30Z', x: 50, y: 88, letter: available[4] === 'palatina' ? 'P' : 'L' },
    { surface: mesialRight ? 'distal' : 'mesial', path: 'M5 5V95L30 70V30Z', x: 16, y: 53, letter: mesialRight ? 'D' : 'M' },
    { surface: mesialRight ? 'mesial' : 'distal', path: 'M95 5V95L70 70V30Z', x: 84, y: 53, letter: mesialRight ? 'M' : 'D' },
    { surface: available[5], path: 'M30 30H70V70H30Z', x: 50, y: 53, letter: available[5] === 'incisal' ? 'I' : 'O' },
  ]
  return <svg className="dental-surface-map dental-no-print" viewBox="0 0 100 100" aria-label="Esquema de superficies">
    {regions.map((region) => <g role="button" aria-label={'Superficie ' + region.surface} aria-pressed={value === region.surface} tabIndex={0} key={region.surface} onClick={() => onChange(region.surface)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onChange(region.surface) } }}>
      <path d={region.path}/><text x={region.x} y={region.y} textAnchor="middle">{region.letter}</text>
    </g>)}
  </svg>
}

function Findings({ tooth }: { tooth?: Evaluation['teeth'][string] }) {
  return <><ul>{tooth?.findings.map((f) => <li key={f.id}><strong>{conditionLabel(f.condition)}</strong> · {f.surface} · {categories[f.category]}</li>)}</ul>{tooth?.note ? <p className="dental-note">{tooth.note}</p> : null}</>
}

export function DentalWorkspace() {
  const patient = useOutletContext<Patient>()
  const query = useClinicalQuery(['odontogram', patient.id], (signal) => getOdontogram(patient.id, signal))
  if (query.isError) return <ErrorState description="No fue posible consultar el odontograma." onRetry={() => { void query.refetch() }}/>
  if (query.data === undefined) return <LoadingState label="Cargando odontograma…" rows={5}/>
  return <DentalEditor chart={query.data} key={patient.id} patient={patient}/>
}

function DentalEditor({ chart: initial, patient }: { chart: Odontogram | null; patient: Patient }) {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const historicalId = params.get('revision')
  const [chart, setChart] = useState(initial)
  const [draft, setDraft] = useState(() => evaluationOf(initial?.datos ?? {}))
  const [baseline, setBaseline] = useState(() => JSON.stringify(evaluationOf(initial?.datos ?? {})))
  const [editing, setEditing] = useState(false)
  const [selection, setSelection] = useState<{ piece: number; surface: string; context: string } | null>(null)
  const [condition, setCondition] = useState<string>('caries')
  const [category, setCategory] = useState<Finding['category']>('hallazgo')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [pieceHistory, setPieceHistory] = useState(false)
  const [compareA, setCompareA] = useState('')
  const [compareB, setCompareB] = useState('')
  const [cita, setCita] = useState('')
  const pending = useRef(false)
  const request = useRef<{ fingerprint: string; id: string } | null>(null)
  const { confirm, dialog } = useConfirmDialog()
  const historical = useClinicalQuery(['dental-revision', patient.id, historicalId], (signal) => getDentalRevision(patient.id, historicalId!, signal), { enabled: Boolean(historicalId) })
  const first = useClinicalQuery(['dental-revision', patient.id, compareA], (signal) => getDentalRevision(patient.id, compareA, signal), { enabled: Boolean(compareA) })
  const second = useClinicalQuery(['dental-revision', patient.id, compareB], (signal) => getDentalRevision(patient.id, compareB, signal), { enabled: Boolean(compareB) })
  const appointments = useClinicalQuery(patientAppointmentsKey(patient.id), (signal) => getPatientClinicalAppointments(patient.id, signal), { enabled: editing && user?.role === 'doctora' })
  const dirty = JSON.stringify(draft) !== baseline
  const [lastInput, setLastInput] = useState(initial)
  if (lastInput !== initial) {
    setLastInput(initial)
    if (!editing && !dirty && !busy) {
      const next = evaluationOf(initial?.datos ?? {})
      setChart(initial); setDraft(next); setBaseline(JSON.stringify(next)); setSelection(null)
    }
  }
  useClinicalUnsavedChanges(dirty || busy)
  const sourceData = historicalId && historical.data ? historical.data.datos : chart?.datos
  const view = historicalId && historical.data ? evaluationOf(historical.data.datos) : draft
  const editable = editing && !historicalId && !busy && user?.role === 'doctora'
  const groups = quadrants(view.dentition)
  const order = groups.flatMap((group) => group.pieces)
  const selectionContext = (historicalId ?? 'actual') + ':' + view.dentition
  const validSelection = selection?.context === selectionContext && order.includes(selection.piece)
  const selected = validSelection ? selection.piece : view.dentition === 'temporal' ? 51 : 11
  const surface = validSelection && surfaces(selected).includes(selection.surface) ? selection.surface : 'pieza'
  const setSurface = (value: string) => {
    if (order.includes(selected) && surfaces(selected).includes(value)) setSelection({ piece: selected, surface: value, context: selectionContext })
  }
  const tooth = view.teeth[selected] ?? { note: '', findings: [] }
  const history = useClinicalQuery(['dental-history', patient.id, page, pieceHistory ? selected : null], (signal) => getDentalHistory(patient.id, page, pieceHistory ? selected : undefined, signal))
  const evaluated = Object.values(view.teeth).filter((t) => t.findings.some((f) => f.condition !== 'pendiente')).length
  const date = historicalId ? historical.data?.evaluada_en : chart?.updated_at
  const author = historicalId ? historical.data?.profesional_nombre : chart?.actualizado_por?.name
  const changed = differences(JSON.parse(baseline) as Evaluation, draft)
  const revisionOptions = [...new Map([...(history.data?.data ?? []), ...(first.data ? [first.data] : []), ...(second.data ? [second.data] : [])].map((r) => [r.id, r])).values()]

  const updateTooth = (next: Evaluation['teeth'][string]) => {
    if (!editable || !order.includes(selected)) return
    setSuccess(null); setError(null)
    setDraft((previous) => ({ ...previous, teeth: { ...previous.teeth, [selected]: next } }))
  }
  const chooseTooth = (piece: number) => { if (!order.includes(piece)) return; setSelection({ piece, surface: 'pieza', context: selectionContext }); setPage(1) }
  const openRevision = async (id: string) => {
    if (pending.current || (dirty && !(await confirm(discardChangesOptions())))) return
    setDraft(JSON.parse(baseline) as Evaluation); setEditing(false)
    setSelection(null); setPage(1)
    setParams(id ? { revision: id } : {})
  }
  const save = async () => {
    if (pending.current || !dirty || !editable) return
    pending.current = true
    try {
      if (!(await confirm({ title: 'Confirmar evaluación dental', message: 'Se incorporará una revisión permanente al historial del paciente. Revisa las piezas, superficies y observaciones registradas.', confirmLabel: 'Confirmar evaluación', tone: 'primary' }))) return
      setBusy(true); setError(null); setSuccess(null)
      const datos: JsonObject = { ...(Array.isArray(chart?.datos) ? { formato_anterior: chart.datos } : chart?.datos ?? {}), dental_v2: draft }
      const fingerprint = JSON.stringify([datos, cita])
      if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, id: crypto.randomUUID() }
      const saved = await confirmEvaluation(patient.id, datos, chart?.revision ?? (chart ? 'anterior' : 'nuevo'), request.current.id, cita.trim() || null)
      setChart(saved); setDraft(evaluationOf(saved.datos)); setBaseline(JSON.stringify(evaluationOf(saved.datos))); setEditing(false)
      setSuccess('Evaluación confirmada e incorporada al historial.')
      void markClinicalQueriesStale(['odontogram', patient.id])
      void markClinicalQueriesStale(['dental-history', patient.id])
      await history.refetch()
    } catch (cause) {
      const validation = isAxiosError(cause) && cause.response?.status === 422
        ? Object.values((cause.response.data as { errors?: Record<string, string[]> }).errors ?? {}).flat()[0] : null
      setError(isAxiosError(cause) && cause.response?.status === 409 ? 'Conflicto de revisión. Otra evaluación ya fue confirmada. Tu borrador se conserva; consulta la versión actual antes de conciliarlo.' : validation ?? 'No se pudo confirmar la evaluación. El borrador se conserva. Revisa la conexión y los datos antes de reintentar.')
    } finally { pending.current = false; setBusy(false) }
  }
  const reload = async () => {
    if (pending.current || (dirty && !(await confirm(discardChangesOptions('Se descartará el borrador al consultar la versión actual.'))))) return
    try {
      setBusy(true)
      const next = await getOdontogram(patient.id)
      setChart(next); const evaluation = evaluationOf(next?.datos ?? {})
      setDraft(evaluation); setBaseline(JSON.stringify(evaluation)); setEditing(false); setError(null); setSelection(null)
    } catch { setError('No fue posible consultar la versión actual. El borrador permanece disponible.') }
    finally { setBusy(false) }
  }
  if (historicalId && historical.isError) return <ErrorState description="No fue posible consultar esta revisión del paciente." onRetry={() => { void historical.refetch() }}/>
  if (historicalId && !historical.data) return <LoadingState label="Consultando revisión…" rows={4}/>

  return <section className="dental-workspace admin-surface" aria-label="Odontograma e historial dental">
    <header className="dental-header">
      <div><p className="admin-kicker">Expediente · {patient.codigo_paciente}</p><h2 className="admin-card-title">Evaluación clínica</h2><p>{patient.nombres} · Odontograma FDI</p><p className="admin-meta">{dentalDateLabel(date)}{author ? ' · ' + author : ''}</p></div>
      <div className="dental-controls">
        {historicalId ? <Button onClick={() => { void openRevision('') }} variant="secondary">Volver al actual</Button> : user?.role === 'doctora' && !editing ? <Button onClick={() => { setEditing(true); setSuccess(null) }}>Nueva evaluación</Button> : null}
        <Button disabled={busy || dirty} onClick={() => window.print()} variant="secondary">Imprimir odontograma</Button>

      </div>
    </header>
    {!Array.isArray(chart?.datos) && chart?.datos && !chart.datos.dental_v2 ? <Notice>Datos del formato anterior. Las nuevas evaluaciones conservan este contenido.</Notice> : null}
    {historicalId ? <Notice>Revisión histórica · {historical.data?.origen === 'registro_anterior' ? 'Registro anterior conservado con sus datos disponibles' : 'Evaluación confirmada'}</Notice> : null}
    {success ? <Notice onDismiss={() => setSuccess(null)} tone="success">{success}</Notice> : null}
    {error ? <Notice tone="error">{error}</Notice> : null}
    <div className="dental-controls dental-no-print">
      <label>Dentición<select className="admin-input" disabled={!editable} value={view.dentition} onChange={(event) => { const dentition = event.target.value as Evaluation['dentition']; setDraft((value) => ({ ...value, dentition })); setSelection(null); setPage(1) }}><option value="permanente">Permanente · 32 piezas</option><option value="temporal">Temporal · 20 piezas</option><option value="mixta">Mixta · ambas denticiones</option></select></label>
      <p role="status">{busy ? 'Guardando evaluación…' : dirty ? 'Borrador · cambios pendientes' : editing ? 'Evaluación sin modificaciones' : 'Consulta del odontograma'} · {evaluated} piezas evaluadas</p>
    </div>
    <div className="dental-layout">
      <div>
        <p className="admin-meta">Derecha del paciente ← · → Izquierda del paciente</p>
        <div className="dental-quadrants">{groups.map(({ q, pieces }) => <div className="dental-quadrant" role="group" aria-label={'Cuadrante ' + q} key={q}>
          <p>Cuadrante {q} · {[1, 2, 5, 6].includes(q) ? 'Superior' : 'Inferior'} · {q > 4 ? 'Temporal' : 'Permanente'}</p>
          <div className="dental-teeth">{pieces.map((piece) => {
            const findings = view.teeth[piece]?.findings ?? []
            return <button className="dental-tooth" data-marked={findings.length > 0} aria-pressed={selected === piece} aria-label={'Pieza ' + piece} title={toothName(piece)} key={piece} type="button" tabIndex={selected === piece || !order.includes(selected) ? 0 : -1} onClick={() => chooseTooth(piece)} onKeyDown={(event) => {
              const index = order.indexOf(piece)
              const rows = Array.from({ length: Math.ceil(groups.length / 2) }, (_, row) => groups.slice(row * 2, row * 2 + 2).flatMap((g) => g.pieces))
              const rowIndex = rows.findIndex((row) => row.includes(piece))
              const row = rows[rowIndex]
              const column = row.indexOf(piece)
              const adjacent = event.key === 'ArrowDown' ? rows[rowIndex + 1] : event.key === 'ArrowUp' ? rows[rowIndex - 1] : undefined
              const target = event.key === 'ArrowRight' ? order[(index + 1) % order.length] : event.key === 'ArrowLeft' ? order[(index - 1 + order.length) % order.length] : event.key === 'Home' ? row[0] : event.key === 'End' ? row[row.length - 1] : adjacent?.[Math.min(column, adjacent.length - 1)]
              if (target) { event.preventDefault(); chooseTooth(target); event.currentTarget.closest('.dental-quadrants')?.querySelector<HTMLButtonElement>('[aria-label="Pieza ' + target + '"]')?.focus() }
            }}><ToothDrawing piece={piece}/><strong>{piece}</strong><span>{findings.length ? findings.map((f) => dentalConditions.find((c) => c[0] === f.condition)?.[2] ?? '?').join(' · ') : '—'}</span></button>
          })}</div>
        </div>)}</div>
        <details className="dental-legend" open><summary>Leyenda de condiciones</summary><ul>{dentalConditions.map(([id, label, symbol]) => <li key={id}><strong>{symbol}</strong> · {label}</li>)}</ul><p>— · Sin evaluación. Las categorías distinguen hallazgos, tratamientos existentes y propuestas.</p></details>
        <label className="dental-no-print">Observaciones de la evaluación<textarea className="admin-input" rows={3} maxLength={5000} disabled={!editable} value={view.note} onChange={(event) => setDraft((value) => ({ ...value, note: event.target.value }))}/></label>
        {view.note ? <p className="dental-note dental-print-only">{view.note}</p> : null}
      </div>
      <aside className="dental-piece" aria-label={'Detalle de la pieza ' + selected}>
        <h3>Pieza {selected}</h3><p>{toothName(selected)}</p>
        <p className="admin-meta">{tooth.findings.length ? 'Hallazgos documentados en esta evaluación' : 'Sin evaluación registrada'}</p>
        <SurfaceDiagram piece={selected} value={surface} onChange={setSurface}/>
        <div className="dental-surfaces dental-no-print" role="group" aria-label="Superficies dentales">{surfaces(selected).map((value) => <button className="notification-action" aria-pressed={surface === value} onClick={() => setSurface(value)} key={value} type="button">{value}</button>)}</div>
        {editable ? <div className="dental-no-print">
          <label>Condición<select className="admin-input" value={condition} onChange={(event) => setCondition(event.target.value)}>{dentalConditions.map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
          <label>Tipo de registro<select className="admin-input" value={category} onChange={(event) => setCategory(event.target.value as Finding['category'])}>{Object.entries(categories).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
          <Button disabled={wholeConditions.includes(condition) && surface !== 'pieza'} onClick={() => {
            if (!editable || !order.includes(selected)) return
            if (tooth.findings.some((f) => f.surface === surface && f.category === category && f.condition !== condition && (f.condition === 'sano' || condition === 'sano'))) {
              setError('Retira la condición sana de esta superficie antes de registrar otra condición en el mismo tipo de registro.')
              return
            }
            if (!tooth.findings.some((f) => f.surface === surface && f.category === category && f.condition === condition)) updateTooth({ ...tooth, findings: [...tooth.findings, { id: crypto.randomUUID(), surface, category, condition }] })
          }}>Agregar hallazgo</Button>
          {wholeConditions.includes(condition) && surface !== 'pieza' ? <p>Selecciona la pieza completa para esta condición.</p> : null}
        </div> : null}
        <ul className="dental-findings">{tooth.findings.map((f) => <li key={f.id}><strong>{conditionLabel(f.condition)}</strong><span>{f.surface} · {categories[f.category]}</span>{editable ? <Button size="sm" variant="ghost" onClick={() => updateTooth({ ...tooth, findings: tooth.findings.filter((item) => item.id !== f.id) })}>Retirar {conditionLabel(f.condition)}</Button> : null}</li>)}</ul>
        <label>Observación de la pieza<textarea className="admin-input dental-no-print" maxLength={2000} rows={3} disabled={!editable} value={tooth.note} onChange={(event) => updateTooth({ ...tooth, note: event.target.value })}/></label>
        <p className="dental-print-only dental-note">{tooth.note}</p>
        <Button className="dental-no-print" size="sm" variant="secondary" onClick={() => { setPieceHistory((value) => !value); setPage(1) }}>{pieceHistory ? 'Ver historial completo' : 'Historial de esta pieza'}</Button>
      </aside>
    </div>
    {editing && !historicalId ? <div className="dental-review dental-no-print"><h3>Revisar cambios</h3><ul>{changed.map((item) => <li key={item.piece}>Pieza {item.piece} · {item.before?.findings.length ?? 0} → {item.after?.findings.length ?? 0} hallazgos<Findings tooth={item.after}/></li>)}</ul><label>Cita relacionada · opcional<select className="admin-input" value={cita} disabled={busy || appointments.isPending} onChange={(event) => setCita(event.target.value)}><option value="">Sin vincular una cita</option>{appointments.data?.filter((entry) => entry.estado === "programada" || entry.estado === "completada").map((entry) => <option key={entry.id} value={entry.id}>{entry.fecha} · {entry.hora_inicio?.slice(0,5)} · {entry.estado}</option>)}</select></label>{appointments.isError ? <p role="alert">No fue posible consultar las citas. La evaluación puede guardarse sin vincular una cita.</p> : null}<div className="dental-controls"><Button disabled={!dirty || busy} onClick={() => { void save() }}>Confirmar y guardar evaluación</Button><Button disabled={busy} variant="secondary" onClick={() => { void reload() }}>Descartar y consultar actual</Button></div></div> : null}
    {sourceData && (Array.isArray(sourceData) || Object.keys(sourceData).some((key) => !["dental_v2", "frontend_web_v1"].includes(key))) ? <details className="dental-no-print"><summary>Consultar datos de otros formatos</summary><pre className="dental-note">{JSON.stringify(sourceData, null, 2)}</pre></details> : null}
    {sourceData && !Array.isArray(sourceData) && sourceData.frontend_web_v1 ? <details className="dental-no-print"><summary>Antecedente del formato anterior · solo consulta</summary><p>Contenido conservado del formato anterior. No representa una evaluación profesional posterior ni reemplaza el estado mostrado arriba.</p><pre className="dental-note">{JSON.stringify(sourceData.frontend_web_v1, null, 2)}</pre></details> : null}
    <div className="dental-print-only"><h3>Registro completo de piezas y superficies</h3>{Object.entries(view.teeth).map(([piece, value]) => <article key={piece}><h4>Pieza {piece} · {toothName(Number(piece))}</h4><Findings tooth={value}/></article>)}</div>
    <section className="dental-history dental-no-print" aria-label="Historial dental">
      <div className="dental-controls"><h3>{pieceHistory ? 'Evolución de la pieza ' + selected : 'Historial dental'}</h3><Button variant="ghost" disabled={busy} onClick={() => { void reload(); void history.refetch() }}>Consultar actual e historial</Button></div>
      {history.isError ? <ErrorState description="No fue posible consultar el historial dental." onRetry={() => { void history.refetch() }}/> : !history.data ? <p role="status">Consultando revisiones…</p> : <>
        {!history.data.total ? <p>Sin revisiones históricas registradas.</p> : <ol>{history.data.data.map((r) => <li key={r.id}><Button variant="ghost" onClick={() => { void openRevision(r.id) }}>{dentalDateLabel(r.evaluada_en)} · {r.profesional_nombre ?? 'Profesional no registrado'} · {r.origen === 'registro_anterior' ? 'Registro anterior' : 'Evaluación confirmada'}</Button>{r.orden_documentado === false ? <span>Orden anterior no documentado</span> : null}{r.cita_id ? <Link to={'/citas-medicas?cita=' + r.cita_id}>Consultar cita</Link> : null}</li>)}</ol>}
        <div className="dental-controls"><Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Revisiones anteriores de la lista</Button><span>Página {page} de {history.data.last_page}</span><Button variant="secondary" disabled={page >= history.data.last_page} onClick={() => setPage((p) => p + 1)}>Más revisiones</Button></div>
        <div className="dental-controls">{[['Comparar revisión inicial', compareA, setCompareA], ['Con revisión final', compareB, setCompareB]].map(([label, value, setter]) => <label key={String(label)}>{String(label)}<select className="admin-input" value={String(value)} onChange={(event) => (setter as (v: string) => void)(event.target.value)}><option value="">Seleccionar revisión</option>{revisionOptions.map((r) => <option key={r.id} value={r.id}>{dentalDateLabel(r.evaluada_en)} · {r.profesional_nombre ?? 'Sin autor'}</option>)}</select></label>)}</div>
      </>}
      {first.isError || second.isError ? <Notice tone="error">No fue posible recuperar las revisiones para comparar.</Notice> : null}
      {first.data && second.data ? <div className="dental-comparison"><h3>Diferencias documentadas</h3><p>{dentalDateLabel(first.data.evaluada_en)} · {first.data.profesional_nombre} → {dentalDateLabel(second.data.evaluada_en)} · {second.data.profesional_nombre}</p><p>Dentición · {evaluationOf(first.data.datos).dentition} → {evaluationOf(second.data.datos).dentition}</p><p>Observación inicial · {evaluationOf(first.data.datos).note || 'Sin observación'}</p><p>Observación final · {evaluationOf(second.data.datos).note || 'Sin observación'}</p>{differences(evaluationOf(first.data.datos), evaluationOf(second.data.datos)).map((item) => <article key={item.piece}><h4>Pieza {item.piece}</h4><ul>{findingDifferences(item.before?.findings, item.after?.findings).map((change) => <li key={change.id}><strong>{change.status}</strong> · {[change.previous, change.next].filter((entry): entry is Finding => Boolean(entry)).map((entry) => conditionLabel(entry.condition) + ' · ' + entry.surface + ' · ' + categories[entry.category]).join(' → ')}</li>)}</ul>{item.before?.note !== item.after?.note ? <p>Observación de la pieza modificada.</p> : null}<div className="dental-diff"><div><strong>Antes · registro completo</strong><Findings tooth={item.before}/></div><div><strong>Después · registro completo</strong><Findings tooth={item.after}/></div></div></article>)}</div> : null}
    </section>
    {dialog}
  </section>
}
