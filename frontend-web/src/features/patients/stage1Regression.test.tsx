import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../auth/authContext'
import { renderDental, dentalDefaults, startDental, addDental, saveDental } from './dentalTestUtils'
import { confirmEvaluation } from './dentalEvaluation'
import { PatientsPage } from './PatientsPage'
import { PatientWorkspace } from './PatientWorkspace'
import { getOdontogram } from './odontogramService'
import { createPatient, getPatient, getPatients, updatePatient } from './patientService'

vi.mock('./patientService', () => ({ getPatients: vi.fn(), getPatient: vi.fn(), createPatient: vi.fn(), updatePatient: vi.fn() }))
vi.mock('./odontogramService', async (original) => ({ ...await original<typeof import('./odontogramService')>(), getOdontogram: vi.fn(), saveOdontogram: vi.fn(), deleteOdontogram: vi.fn() }))

vi.mock('./dentalEvaluation',async (original)=>({...await original<typeof import('./dentalEvaluation')>(),getDentalHistory:vi.fn(),confirmEvaluation:vi.fn()}))
vi.mock('./patientAppointments',async (original)=>({...await original<typeof import('./patientAppointments')>(),getPatientClinicalAppointments:vi.fn()}))

const patient = { id: 'patient-id', codigo_paciente: '001', nombres: 'Paciente Ficticio', cedula: '0919999995', telefono: null, direccion: null, fecha_nacimiento: '1990-01-01' }
const pageOf = (data: typeof patient[], total = data.length) => ({ data, current_page: 1, last_page: 1, per_page: 20, total, next_page_url: null, prev_page_url: null })
const http422 = (errors: Record<string, string[]>, message = 'Ya existe un paciente registrado con esta cédula.') => ({ isAxiosError: true, response: { status: 422, data: { message, errors } } })

function withAuth(children: React.ReactNode, role: 'doctora' | 'asistente' = 'doctora') {
  return <AuthContext.Provider value={{ status: 'authenticated', user: { id: 'u', name: 'Personal', username: 'personal', role, paciente_id: null, activo: true }, sessionError: null, login: async () => {}, logout: async () => {} }}>{children}</AuthContext.Provider>
}

beforeEach(() => { vi.resetAllMocks(); dentalDefaults() })

describe('FUN-05 · errores 422 asociados al campo', () => {
  it('marks the rejected field on creation, focuses it and keeps the typed values', async () => {
    vi.mocked(getPatients).mockResolvedValue(pageOf([]))
    vi.mocked(createPatient).mockRejectedValue(http422({ cedula: ['Ya existe un paciente registrado con esta cédula.'] }))
    render(<MemoryRouter><PatientsPage/></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Registrar paciente' }))
    const form = screen.getByRole('form', { name: 'Datos del nuevo paciente' })
    fireEvent.change(within(form).getByLabelText(/Nombres/), { target: { value: 'Paciente Duplicado' } })
    fireEvent.change(within(form).getByLabelText(/Cédula/), { target: { value: '0919910000' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Guardar paciente' }))

    const cedula = within(form).getByLabelText(/Cédula/)
    expect(await within(form).findByText('Ya existe un paciente registrado con esta cédula.')).toHaveAttribute('id', 'new-patient-cedula-error')
    expect(cedula).toHaveAttribute('aria-invalid', 'true')
    expect(cedula).toHaveAttribute('aria-describedby', 'new-patient-cedula-error')
    expect(cedula).toHaveFocus()
    expect(within(form).getByRole('alert')).toHaveTextContent('Revisa los campos marcados.')
    expect(cedula).toHaveValue('0919910000')
    expect(within(form).getByLabelText(/Nombres/)).toHaveValue('Paciente Duplicado')
  })

  it('keeps the server summary when an error does not belong to a visible field', async () => {
    vi.mocked(getPatients).mockResolvedValue(pageOf([]))
    vi.mocked(createPatient).mockRejectedValue(http422({ cedula: ['Cédula duplicada.'], paciente_id: ['Paciente bloqueado.'] }, 'Datos inválidos.'))
    render(<MemoryRouter><PatientsPage/></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Registrar paciente' }))
    const form = screen.getByRole('form', { name: 'Datos del nuevo paciente' })
    fireEvent.change(within(form).getByLabelText(/Nombres/), { target: { value: 'Paciente' } })
    fireEvent.change(within(form).getByLabelText(/Cédula/), { target: { value: '0919910000' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Guardar paciente' }))

    expect(await within(form).findByText('Cédula duplicada.')).toBeInTheDocument()
    expect(within(form).getByRole('alert')).toHaveTextContent('Datos inválidos.')
  })

  it('does not keep stale server errors after closing and reopening the dialog', async () => {
    vi.mocked(getPatients).mockResolvedValue(pageOf([]))
    vi.mocked(createPatient).mockRejectedValue(http422({ cedula: ['Cédula duplicada.'] }))
    render(<MemoryRouter><PatientsPage/></MemoryRouter>)
    const trigger = screen.getByRole('button', { name: 'Registrar paciente' })
    fireEvent.click(trigger)
    let form = screen.getByRole('form', { name: 'Datos del nuevo paciente' })
    fireEvent.change(within(form).getByLabelText(/Nombres/), { target: { value: 'Paciente' } })
    fireEvent.change(within(form).getByLabelText(/Cédula/), { target: { value: '0919910000' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Guardar paciente' }))
    expect(await within(form).findByText('Cédula duplicada.')).toBeInTheDocument()

    fireEvent.click(within(form).getByRole('button', { name: /Cancelar|Cerrar y conservar borrador/ }))
    fireEvent.click(trigger)
    form = screen.getByRole('form', { name: 'Datos del nuevo paciente' })
    expect(within(form).queryByText('Cédula duplicada.')).not.toBeInTheDocument()
    expect(within(form).getByLabelText(/Cédula/)).toHaveAttribute('aria-invalid', 'false')
  })

  it('marks the rejected field when editing a patient', async () => {
    vi.mocked(getPatient).mockResolvedValue(patient)
    vi.mocked(updatePatient).mockRejectedValue(http422({ cedula: ['La cédula ya está en uso.'] }))
    render(withAuth(<MemoryRouter initialEntries={['/pacientes/patient-id']}><Routes><Route element={<PatientWorkspace/>} path="/pacientes/:patientId"><Route element={<p>Contenido</p>} index/></Route></Routes></MemoryRouter>))
    fireEvent.click(await screen.findByRole('button', { name: 'Editar datos' }))
    fireEvent.change(screen.getByLabelText('Cédula'), { target: { value: '0919910000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText('La cédula ya está en uso.')).toBeInTheDocument()
    expect(screen.getByLabelText('Cédula')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Cédula')).toHaveFocus()
  })
})

describe('FUN-10 · pluralización', () => {
  it.each([[1, '1 paciente encontrado en el sistema.'], [2, '2 pacientes encontrados en el sistema.']])('uses the right number for %i', async (total, text) => {
    vi.mocked(getPatients).mockResolvedValue(pageOf(Array.from({ length: total }, (_, index) => ({ ...patient, id: `p-${index}`, codigo_paciente: `00${index}` })), total))
    render(<MemoryRouter><PatientsPage/></MemoryRouter>)
    expect(await screen.findByText(text)).toBeInTheDocument()
  })
})

describe('FUN-01 · odontograma fluido', () => {
  function renderChart() {
    return renderDental(patient)
  }

  it('renders all 32 teeth in four labelled quadrants without a horizontal scroll container', async () => {
    vi.mocked(getOdontogram).mockResolvedValue(null)
    const { container } = renderChart()
    expect(await screen.findByText('Sin evaluación registrada')).toBeInTheDocument()

    const quadrants = [
      ['Cuadrante 1', [18, 17, 16, 15, 14, 13, 12, 11]],
      ['Cuadrante 2', [21, 22, 23, 24, 25, 26, 27, 28]],
      ['Cuadrante 4', [48, 47, 46, 45, 44, 43, 42, 41]],
      ['Cuadrante 3', [31, 32, 33, 34, 35, 36, 37, 38]],
    ] as const
    for (const [label, teeth] of quadrants) {
      const group = screen.getByRole('group', { name: label })
      expect(within(group).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(teeth.map((tooth) => `Pieza ${tooth}`))
    }
    expect(screen.getAllByRole('button', { name: /^Pieza \d\d$/ })).toHaveLength(32)
    expect(container.querySelector('.dental-quadrants')).not.toBeNull()
    expect(container.querySelector('.overflow-x-auto')).toBeNull()
    expect(container.querySelector('.w-max')).toBeNull()
  })

  it('saves a tooth that used to be hidden behind the horizontal scroll (38) with the persisted contract', async () => {
    vi.mocked(getOdontogram).mockResolvedValue({ id: 'o', paciente_id: 'patient-id', datos: { legacy: { retain: true } } })
    vi.mocked(confirmEvaluation).mockImplementation(async (_id,datos) => ({id:'o',paciente_id:'patient-id',datos,revision:'r2',updated_at:'2026-12-26T18:00:00Z',actualizado_por:{name:'D'}}))
    renderChart()
    expect(await screen.findByText('Sin evaluación registrada')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Pieza 38' }))
    await startDental(); addDental('caries','Dato ficticio'); await saveDental()

    expect(await screen.findByText('Evaluación confirmada e incorporada al historial.')).toBeInTheDocument()
    expect(confirmEvaluation).toHaveBeenCalledWith('patient-id', expect.objectContaining({legacy:{retain:true},dental_v2:expect.objectContaining({teeth:expect.objectContaining({'38':expect.objectContaining({note:'Dato ficticio'})})})}), 'anterior', expect.any(String), null)
    expect(screen.getByRole('button',{name:'Pieza 38'})).toHaveAttribute('data-marked','true')
  })

  it('keeps tooth selection working after the layout change', async () => {
    vi.mocked(getOdontogram).mockResolvedValue(null)
    renderChart()
    expect(await screen.findByText('Sin evaluación registrada')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Pieza 38' }))
    expect(screen.getByRole('button', { name: 'Pieza 38' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('complementary', { name: 'Detalle de la pieza 38' })).toBeInTheDocument()
  })
})
