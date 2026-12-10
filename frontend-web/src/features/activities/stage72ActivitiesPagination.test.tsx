// Etapa 7.2 · paginación real de Actividades (backend 3a383c2): total global del filtro, cambio de página,
// eliminación del último registro de una página y recarga tras operaciones.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext } from '../auth/authContext'
import { ActivitiesPage } from './ActivitiesPage'
import { deleteActivity, getActivityPage, getActivityTotal, lookupPatientByCode } from './activityService'
import { activityPage } from '../../test/laravelPage'
import { clearClinicalQueries } from '../../services/clinicalQuery'

vi.mock('./activityService', () => ({ getActivityPage: vi.fn(), getActivityTotal: vi.fn(), lookupPatientByCode: vi.fn(), createActivity: vi.fn(), updateActivity: vi.fn(), deleteActivity: vi.fn() }))

const row = (index: number) => ({ id: `activity-${index}`, paciente_id: 'patient-id', fecha: '2026-11-05', actividad: `Actividad ficticia ${index}`, precio: '10.00', paciente: { codigo_paciente: '001', nombres: `Paciente ficticio ${index}` } })
const page1 = activityPage([row(1), row(2)], { current_page: 1, last_page: 2, per_page: 2, total: 3, total_precio: '30.00', next_page_url: '?page=2' })
const page2 = activityPage([row(3)], { current_page: 2, last_page: 2, per_page: 2, total: 3, total_precio: '30.00', prev_page_url: '?page=1' })

beforeEach(() => {
  vi.resetAllMocks()
  clearClinicalQueries()
  vi.mocked(getActivityPage).mockImplementation(async (params = {}) => (params.page ?? 1) === 2 ? page2 : page1)
  vi.mocked(getActivityTotal).mockResolvedValue({ periodo: 'mes', total: '30.00' })
  vi.mocked(lookupPatientByCode).mockResolvedValue(row(1).paciente)
})

function renderPage() {
  render(<AuthContext.Provider value={{ status: 'authenticated', user: { id: 'user-id', name: 'Doctora', username: 'doctora', role: 'doctora', paciente_id: null, activo: true }, sessionError: null, login: async () => {}, logout: async () => {} }}><MemoryRouter initialEntries={['/actividades']}><ActivitiesPage/></MemoryRouter></AuthContext.Provider>)
}

describe('Actividades · paginación real (Etapa 7.2)', () => {
  it('muestra el total_precio global del filtro, no la suma de la página visible', async () => {
    renderPage()
    expect(await screen.findByText('Actividad ficticia 1')).toBeInTheDocument()
    // La página 1 suma $20.00; el total del servidor para todo el filtro es $30.00.
    expect(screen.getByText('Total de la consulta').parentElement).toHaveTextContent('$30.00')
    expect(screen.getByRole('navigation', { name: 'Páginas de actividades' })).toBeInTheDocument()
  })

  it('cambia de página pidiendo la página al servidor con el mismo filtro', async () => {
    renderPage()
    await screen.findByText('Actividad ficticia 1')
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Páginas de actividades' })).getByRole('button', { name: 'Siguiente' }))
    expect(await screen.findByText('Actividad ficticia 3')).toBeInTheDocument()
    const [first, second] = vi.mocked(getActivityPage).mock.calls.map(([params]) => params)
    expect(second).toMatchObject({ ...first, page: 2 })
  })

  it('al eliminar el último registro de la última página vuelve a la página anterior que existe', async () => {
    let deleted = false
    vi.mocked(getActivityPage).mockImplementation(async (params = {}) => {
      if ((params.page ?? 1) === 2) return deleted ? activityPage([], { current_page: 2, last_page: 1, per_page: 2, total: 2, total_precio: '20.00' }) : page2
      return deleted ? activityPage([row(1), row(2)], { current_page: 1, last_page: 1, per_page: 2, total: 2, total_precio: '20.00' }) : page1
    })
    vi.mocked(deleteActivity).mockImplementation(async () => { deleted = true; return 'Actividad eliminada correctamente.' })
    renderPage()
    await screen.findByText('Actividad ficticia 1')
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Páginas de actividades' })).getByRole('button', { name: 'Siguiente' }))
    await screen.findByText('Actividad ficticia 3')
    fireEvent.click(screen.getByRole('button', { name: 'Opciones de actividad para Paciente ficticio 3' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Eliminar' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Eliminar actividad' })).getByRole('button', { name: 'Confirmar eliminación' }))
    await waitFor(() => expect(deleteActivity).toHaveBeenCalledExactlyOnceWith('activity-3'))
    expect(await screen.findByText('Actividad ficticia 1')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('Total de la consulta').parentElement).toHaveTextContent('$20.00'))
    expect(screen.queryByRole('navigation', { name: 'Páginas de actividades' })).not.toBeInTheDocument()
    expect(vi.mocked(getActivityPage).mock.calls.at(-1)?.[0]).toMatchObject({ page: 1 })
  })
})
