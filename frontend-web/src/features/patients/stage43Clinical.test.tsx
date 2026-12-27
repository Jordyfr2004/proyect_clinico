import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccessibleDialog } from '../../components/ui/AccessibleDialog'
import { useConfirmDialog } from '../../components/ui/useConfirmDialog'
import { apiClient } from '../../services/apiClient'
import { AuthContext } from '../auth/authContext'
import { ClinicalHistorySection } from '../clinical-history/ClinicalHistorySection'
import { createClinicalHistory, getClinicalHistoryByPatient, updateClinicalHistory, type ClinicalHistory } from '../clinical-history/clinicalHistoryService'
import { PatientEvidenceSection } from '../evidence/PatientEvidenceSection'
import { createPatientEvidence, getPatientEvidence } from '../evidence/evidenceService'
import { DentalWorkspace } from './DentalWorkspace'
import { dentalDefaults, startDental, addDental, saveDental } from './dentalTestUtils'
import { confirmEvaluation } from './dentalEvaluation'
import { getPatientClinicalAppointments } from './patientAppointments'
import { toothName } from './odontogramDisplay'
import { getOdontogram, toothDrafts } from './odontogramService'
import { PatientDiagnosisSection } from './PatientDiagnosisSection'

vi.mock('./odontogramService', async (original) => ({ ...await original<typeof import('./odontogramService')>(), getOdontogram: vi.fn(), saveOdontogram: vi.fn(), deleteOdontogram: vi.fn() }))
vi.mock('../clinical-history/clinicalHistoryService', () => ({ getClinicalHistoryByPatient: vi.fn(), createClinicalHistory: vi.fn(), updateClinicalHistory: vi.fn() }))
vi.mock('../evidence/evidenceService', () => ({ getPatientEvidence: vi.fn(), createPatientEvidence: vi.fn(), updatePatientEvidence: vi.fn(), deletePatientEvidence: vi.fn(), getEvidenceFile: vi.fn() }))

const patientId = '11111111-1111-4111-8111-111111111111'
const patient = { id: patientId, codigo_paciente: '001', nombres: 'Paciente ficticio', cedula: '0999999999', telefono: null, direccion: null, fecha_nacimiento: null }
function withRole(node: React.ReactNode, role: 'doctora' | 'asistente' = 'doctora') {
  return render(<AuthContext.Provider value={{ status: 'authenticated', user: { id: 'u', name: 'Personal', username: 'personal', role, paciente_id: null, activo: true }, sessionError: null, login: async () => {}, logout: async () => {} }}><MemoryRouter><Routes><Route element={<Outlet context={patient}/>}><Route element={node} index/></Route></Routes></MemoryRouter></AuthContext.Provider>)
}
vi.mock('./dentalEvaluation',async (original)=>({...await original<typeof import('./dentalEvaluation')>(),getDentalHistory:vi.fn(),confirmEvaluation:vi.fn()}))
vi.mock('./patientAppointments',async (original)=>({...await original<typeof import('./patientAppointments')>(),getPatientClinicalAppointments:vi.fn()}))
beforeEach(() => { vi.resetAllMocks(); dentalDefaults(); apiClient.defaults.baseURL = 'http://api.test/api' })
afterEach(() => vi.restoreAllMocks())

describe('Etapa 4.3 · confirmación compartida', () => {
  function Harness({ onResult }: { onResult: (value: boolean) => void }) {
    const { confirm, dialog } = useConfirmDialog()
    const [open, setOpen] = useState(false)
    return <>
      <button onClick={() => setOpen(true)} type="button">Abrir formulario</button>
      {open ? <AccessibleDialog onClose={() => setOpen(false)} title="Formulario" titleId="form-title"><button onClick={() => { void confirm({ title: '¿Eliminar registro?', message: 'No se puede deshacer.', confirmLabel: 'Eliminar' }).then(onResult) }} type="button">Eliminar</button></AccessibleDialog> : null}
      {dialog}
    </>
  }

  it('enfoca la acción segura; Escape cancela solo el diálogo superior y nunca confirma', async () => {
    const onResult = vi.fn()
    render(<Harness onResult={onResult}/>)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir formulario' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Formulario' })).getByRole('button', { name: 'Eliminar' }))
    const confirmation = screen.getByRole('alertdialog', { name: '¿Eliminar registro?' })
    expect(within(confirmation).getByRole('button', { name: 'Cancelar' })).toHaveFocus()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Formulario' })).toBeInTheDocument()
  })

  it('resuelve true solo con la acción de confirmar', async () => {
    const onResult = vi.fn()
    render(<Harness onResult={onResult}/>)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir formulario' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar' }))
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true))
  })

  it('atrapa Tab en el diálogo superior (también con el foco fuera del panel) y devuelve el foco al cerrar cada capa', async () => {
    // jsdom no calcula el diseño: se simula que los controles son visibles.
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
    render(<Harness onResult={vi.fn()}/>)
    const opener = screen.getByRole('button', { name: 'Abrir formulario' })
    opener.focus(); fireEvent.click(opener)
    const form = screen.getByRole('dialog', { name: 'Formulario' })
    const trigger = within(form).getByRole('button', { name: 'Eliminar' })
    trigger.focus(); fireEvent.click(trigger)
    const confirmation = screen.getByRole('alertdialog', { name: '¿Eliminar registro?' })
    const [first, ...rest] = within(confirmation).getAllByRole('button')
    const last = rest[rest.length - 1]
    last.focus(); fireEvent.keyDown(document, { key: 'Tab' })
    expect(first).toHaveFocus()
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(last).toHaveFocus()
    ;(document.activeElement as HTMLElement).blur()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(confirmation).toContainElement(document.activeElement as HTMLElement)
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(trigger).toHaveFocus()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(opener).toHaveFocus()
  })
})

describe('Etapa 4.3 · odontograma, regresiones migradas al editor único profesional', () => {
  it('interpreta observaciones nulas y conserva el antecedente al iniciar evaluación', async () => {
    const datos = {frontend_web_v1:{teeth:{'16':{condition:'caries',note:null},'26':{condition:'restauracion',note:'Resina'}}}}
    expect(toothDrafts(datos)).toEqual({'16':{condition:'caries',note:''},'26':{condition:'restauracion',note:'Resina'}})
    vi.mocked(getOdontogram).mockResolvedValue({id:'o',paciente_id:patientId,datos})
    withRole(<DentalWorkspace/>)
    fireEvent.click(await screen.findByRole('button',{name:'Pieza 16'}))
    expect(screen.getByLabelText('Observación de la pieza')).toHaveValue('')
    expect(screen.getByRole('complementary')).toHaveTextContent('Caries')
    await startDental()
    expect(screen.getByLabelText('Observación de la pieza')).toBeEnabled()
    expect(screen.getByText(/Antecedente del formato anterior/)).toBeInTheDocument()
  })
  it('avisa del conflicto sin sobrescribir la evaluación ni perder los cambios locales', async () => {
    vi.mocked(getOdontogram).mockResolvedValue({id:'o',paciente_id:patientId,datos:{frontend_web_v1:{teeth:{'16':{condition:'caries',note:null}}}},revision:'r1'})
    vi.mocked(confirmEvaluation).mockRejectedValue({isAxiosError:true,response:{status:409}})
    withRole(<DentalWorkspace/>)
    await startDental(); addDental('restauracion','Borrador ficticio'); await saveDental()
    expect(await screen.findByRole('alert')).toHaveTextContent('Conflicto de revisión')
    expect(screen.getByLabelText('Observación de la pieza')).toHaveValue('Borrador ficticio')
    expect(screen.getByRole('button',{name:'Confirmar y guardar evaluación'})).toBeEnabled()
  })
  it('nombra las piezas FDI y conserva flechas verticales, Home y End en el editor principal', async () => {
    expect(toothName(16)).toBe('Primer molar superior derecho')
    expect(toothName(38)).toBe('Tercer molar inferior izquierdo')
    expect(toothName(41)).toBe('Incisivo central inferior derecho')
    vi.mocked(getOdontogram).mockResolvedValue(null)
    withRole(<DentalWorkspace/>)
    const start = await screen.findByRole('button',{name:'Pieza 11'})
    expect(start).toHaveAttribute('tabindex','0')
    fireEvent.keyDown(start,{key:'ArrowRight'})
    expect(screen.getByRole('button',{name:'Pieza 21'})).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('button',{name:'Pieza 21'}),{key:'ArrowDown'})
    expect(screen.getByRole('button',{name:'Pieza 31'})).toHaveAttribute('aria-pressed','true')
    fireEvent.keyDown(screen.getByRole('button',{name:'Pieza 31'}),{key:'End'})
    expect(screen.getByRole('complementary',{name:'Detalle de la pieza 38'})).toHaveTextContent('Tercer molar inferior izquierdo')
    fireEvent.keyDown(screen.getByRole('button',{name:'Pieza 38'}),{key:'Home'})
    expect(screen.getByRole('button',{name:'Pieza 48'})).toHaveAttribute('aria-pressed','true')
  })
  it('descarta cambios solo tras confirmar y muestra las piezas modificadas', async () => {
    const nativeConfirm = vi.spyOn(window,'confirm')
    vi.mocked(getOdontogram).mockResolvedValue(null)
    withRole(<DentalWorkspace/>)
    await startDental(); addDental()
    fireEvent.click(screen.getByRole('button',{name:'Pieza 12'})); addDental('ausente')
    expect(screen.getByText(/Pieza 11 · 0 → 1/)).toBeInTheDocument()
    expect(screen.getByText(/Pieza 12 · 0 → 1/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Descartar y consultar actual'}))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Seguir editando'}))
    await waitFor(()=>expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button',{name:'Pieza 12'})).toHaveAttribute('data-marked','true')
    fireEvent.click(screen.getByRole('button',{name:'Descartar y consultar actual'}))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Descartar cambios'}))
    expect(await screen.findByRole('button',{name:'Nueva evaluación'})).toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Pieza 12'})).toHaveAttribute('data-marked','false')
    expect(confirmEvaluation).not.toHaveBeenCalled()
    expect(nativeConfirm).not.toHaveBeenCalled()
  })
  it('marca las piezas confirmadas y muestra un aviso descartable', async () => {
    vi.mocked(getOdontogram).mockResolvedValue(null)
    vi.mocked(confirmEvaluation).mockImplementation(async (_id,datos)=>({id:'o',paciente_id:patientId,datos,revision:'r2',updated_at:'2026-12-26T18:00:00Z',actualizado_por:{name:'D'}}))
    withRole(<DentalWorkspace/>)
    await startDental(); addDental('sano'); await saveDental()
    expect(await screen.findByText('Evaluación confirmada e incorporada al historial.')).toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Pieza 11'})).toHaveAttribute('data-marked','true')
    expect(screen.queryByRole('button',{name:'Agregar hallazgo'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Cerrar aviso'}))
    expect(screen.queryByText('Evaluación confirmada e incorporada al historial.')).not.toBeInTheDocument()
  })
})

describe('Etapa 4.3 · historial clínico', () => {
  const history: ClinicalHistory = { id: 'h', paciente_id: patientId, sexo: 'Femenino', lugar_nacimiento: null, antecedentes_enfermedades: 'Dato ficticio', cirugias: null, medicacion_actual: '  ' }

  it('muestra el estado, los apartados con contenido real y no repite la identidad del paciente', async () => {
    vi.mocked(getClinicalHistoryByPatient).mockResolvedValue(history)
    withRole(<ClinicalHistorySection/>)
    expect(await screen.findByText('2 de 5 apartados con información registrada.')).toBeInTheDocument()
    expect(screen.getByText('Registrado')).toBeInTheDocument()
    const aside = screen.getByRole('complementary', { name: 'Datos generales del paciente' })
    expect(aside).not.toHaveTextContent('0999999999')
    expect(within(screen.getByRole('region', { name: 'Medicación actual' })).getByText('No registrado')).toBeInTheDocument()
  })

  it('guarda con Ctrl + Enter sin enviar dos veces', async () => {
    vi.mocked(getClinicalHistoryByPatient).mockResolvedValue(history)
    let resolveUpdate: (value: typeof history) => void = () => {}
    vi.mocked(updateClinicalHistory).mockReturnValue(new Promise((resolveFn) => { resolveUpdate = resolveFn }))
    withRole(<ClinicalHistorySection/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Editar historial' }))
    const form = screen.getByRole('form', { name: 'Editar historial clínico' })
    const field = within(form).getByLabelText('Cirugías')
    fireEvent.change(field, { target: { value: 'Extracción ficticia' } })
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true })
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true })
    await waitFor(() => expect(updateClinicalHistory).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(form).toHaveAttribute('aria-busy', 'true'))
    expect(field).toHaveAttribute('readonly')
    await act(async () => { resolveUpdate({ ...history, cirugias: 'Extracción ficticia' }) })
    expect(await screen.findByText('Historial clínico actualizado.')).toBeInTheDocument()
    expect(createClinicalHistory).not.toHaveBeenCalled()
  })
})

describe('Etapa 4.3 · evaluación clínica', () => {
  it('ordena los registros del más reciente al más antiguo y diferencia la observación', async () => {
    const base = { paciente_id: patientId, tipo: 'cita_medica', tratamiento: null }
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { data: [
      { ...base, id: 'a', fecha: '2026-10-01', hora_inicio: '09:00:00', diagnostico: 'Diagnóstico antiguo', observacion: null },
      { ...base, id: 'b', fecha: '2026-11-20', hora_inicio: '10:30:00', diagnostico: 'Diagnóstico reciente', observacion: 'Control en 15 días' },
    ] } })
    vi.mocked(getPatientClinicalAppointments).mockImplementation((id, signal) => vi.importActual<typeof import('./patientAppointments')>('./patientAppointments').then((actual) => actual.getPatientClinicalAppointments(id, signal)))
    const view = render(<AuthContext.Provider value={{ status: 'authenticated', user: { id: 'u', name: 'D', username: 'd', role: 'doctora', paciente_id: null, activo: true }, sessionError: null, login: async () => {}, logout: async () => {} }}><MemoryRouter initialEntries={['/?apartado=diagnostico']}><Routes><Route element={<Outlet context={patient}/>}><Route element={<PatientDiagnosisSection/>} index/></Route></Routes></MemoryRouter></AuthContext.Provider>)
    const list = await screen.findByRole('list', { name: 'Historial de diagnósticos' })
    const items = within(list).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Diagnóstico reciente')
    expect(items[0]).toHaveTextContent('10:30')
    expect(items[1]).toHaveTextContent('Diagnóstico antiguo')
    expect(view.container.querySelector('.clinical-observation')).toHaveTextContent('Observación: Control en 15 días')
    expect(screen.getByText('2 registros de las citas médicas de este paciente, del más reciente al más antiguo.')).toBeInTheDocument()
  })
})

describe('Etapa 4.3 · evidencias', () => {
  const evidence = { id: 'e1', paciente_id: patientId, tipo: 'rx' as const, nombre_archivo: 'rx-ficticia.png', mime_type: 'image/png', tamano: 2048, descripcion: null, fecha: '2026-11-02' }

  it('valida el archivo al seleccionarlo, acepta arrastrar y soltar y no envía nada inválido', async () => {
    vi.mocked(getPatientEvidence).mockResolvedValue([])
    withRole(<PatientEvidenceSection/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar evidencia' }))
    const dialog = screen.getByRole('dialog', { name: 'Registrar evidencia clínica' })
    fireEvent.change(within(dialog).getByLabelText('Archivo'), { target: { files: [new File(['x'], 'nota.png', { type: 'text/plain' })] } })
    expect(within(dialog).getByRole('alert')).toHaveTextContent('JPG, PNG, WebP o PDF')
    const zone = within(dialog).getByText('Arrastra el archivo aquí o selecciónalo').closest('label') as HTMLElement
    fireEvent.dragOver(zone)
    expect(zone).toHaveClass('is-dragging')
    fireEvent.drop(zone, { dataTransfer: { files: [new File(['dato'], 'radiografia.pdf', { type: 'application/pdf' })] } })
    expect(within(dialog).getByText('radiografia.pdf')).toBeInTheDocument()
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Quitar radiografia.pdf' }))
    expect(within(dialog).queryByText('radiografia.pdf')).not.toBeInTheDocument()
    expect(createPatientEvidence).not.toHaveBeenCalled()
  })

  it('muestra el progreso real de la subida y bloquea el diálogo mientras se procesa', async () => {
    vi.mocked(getPatientEvidence).mockResolvedValue([])
    let progress: ((fraction: number) => void) | undefined
    vi.mocked(createPatientEvidence).mockImplementation((_values, onProgress) => { progress = onProgress; return new Promise(() => {}) })
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    withRole(<PatientEvidenceSection/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar evidencia' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Archivo'), { target: { files: [new File(['dato'], 'rx.png', { type: 'image/png' })] } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar evidencia' }))
    await waitFor(() => expect(progress).toBeTypeOf('function'))
    act(() => progress?.(0.45))
    expect(within(dialog).getByRole('progressbar', { name: 'Progreso de la subida' })).toHaveAttribute('aria-valuenow', '45')
    act(() => progress?.(1))
    expect(within(dialog).getByText('Archivo enviado. Procesando en el servidor…')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Cerrar diálogo' })).toBeDisabled()
    expect(setItem).not.toHaveBeenCalled()
  })

  it('filtra la galería por tipo sin nuevas peticiones', async () => {
    vi.mocked(getPatientEvidence).mockResolvedValue([evidence, { ...evidence, id: 'e2', tipo: 'documento', nombre_archivo: 'consentimiento-ficticio.pdf', mime_type: 'application/pdf' }])
    withRole(<PatientEvidenceSection/>, 'asistente')
    const filters = await screen.findByRole('group', { name: 'Filtrar evidencias por tipo' })
    fireEvent.click(within(filters).getByRole('button', { name: /Documento/ }))
    const gallery = screen.getByRole('list', { name: 'Evidencias del paciente' })
    expect(within(gallery).getAllByRole('listitem')).toHaveLength(1)
    expect(gallery).toHaveTextContent('consentimiento-ficticio.pdf')
    expect(getPatientEvidence).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Eliminar evidencia' })).not.toBeInTheDocument()
  })
})

describe('Etapa 4.3 · estilos', () => {
  it('clinical.css solo declara clases .clinical-* (y .odontogram-chart, que usan las pruebas)', () => {
    const css = readFileSync(resolve('src/features/patients/clinical.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
    const selectors = [...css.matchAll(/(^|})\s*([^@{}][^{}]*?)\s*\{/g)].map((match) => match[2].trim()).filter((selector) => !selector.startsWith('@'))
    expect(selectors.length).toBeGreaterThan(60)
    for (const rule of selectors) for (const part of rule.split(',')) expect(part.trim()).toMatch(/^\.(clinical-|odontogram-chart)/)
  })
})
