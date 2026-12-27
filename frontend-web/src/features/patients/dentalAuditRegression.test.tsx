import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { clearClinicalQueries, clinicalQueryClient } from '../../services/clinicalQuery'
import { AuthContext } from '../auth/authContext'
import { DentalWorkspace } from './DentalWorkspace'
import { OdontogramPreview } from './OdontogramPreview'
import { getOdontogram } from './odontogramService'
import { getDentalHistory, getDentalRevision } from './dentalEvaluation'
import { dentalDateLabel } from './dentalDates'
import { buildTimeline } from './patientSummary'
vi.mock('./odontogramService', async (original) => ({ ...await original<typeof import('./odontogramService')>(), getOdontogram: vi.fn() }))
vi.mock('./dentalEvaluation', async (original) => ({ ...await original<typeof import('./dentalEvaluation')>(), getDentalHistory: vi.fn(), getDentalRevision: vi.fn() }))
vi.mock('./patientAppointments', async (original) => ({ ...await original<typeof import('./patientAppointments')>(), getPatientClinicalAppointments: vi.fn().mockResolvedValue([]) }))
const datos = (dentition: 'temporal' | 'permanente' | 'mixta') => ({ dental_v2: { dentition, note: '', teeth: { '11': { note: 'Antecedente permanente conservado', findings: [] }, '51': { note: 'Temporal documentado', findings: [] } } } })
function view(previous = false) {
 return render(<AuthContext.Provider value={{ status:'authenticated', user:{ id:'u', name:'D', username:'d', role:'doctora', paciente_id:null, activo:true }, sessionError:null, login:async()=>{}, logout:async()=>{} }}><MemoryRouter initialEntries={['/pacientes/p/diagnosticos']}><Routes><Route element={<Outlet context={{id:'p', nombres:'Ficticio', codigo_paciente:'001'}}/>}><Route path="/pacientes/p/diagnosticos" element={previous ? <OdontogramPreview/> : <DentalWorkspace/>}/><Route path="/pacientes/p/odontograma" element={<DentalWorkspace/>}/></Route></Routes></MemoryRouter></AuthContext.Provider>)
}
beforeEach(() => {
 vi.resetAllMocks(); clearClinicalQueries()
 vi.mocked(getDentalHistory).mockResolvedValue({ data:[], current_page:1, last_page:1, total:0 })
})
it('F-01: el acceso anterior abre la misma evaluación profesional y no ofrece guardar/eliminar legacy', async () => {
 vi.mocked(getOdontogram).mockResolvedValue({id:'o',paciente_id:'p',datos:datos('temporal')})
 view(true)
 expect(await screen.findByRole('region', {name:'Odontograma e historial dental'})).toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Eliminar odontograma'})).not.toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Guardar odontograma'})).not.toBeInTheDocument()
})
it('F-02: al cargar temporal selecciona una pieza visible, incluso al iniciar registro', async () => {
 vi.mocked(getOdontogram).mockResolvedValue({id:'o',paciente_id:'p',datos:datos('temporal')})
 view()
 expect(await screen.findByRole('complementary', {name:'Detalle de la pieza 51'})).toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Pieza 11'})).not.toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Nueva evaluación'}))
 fireEvent.click(screen.getByRole('button',{name:'Agregar hallazgo'}))
 expect(screen.getByRole('complementary')).toHaveTextContent('Caries')
 expect(screen.getByRole('button',{name:'Pieza 51'})).toHaveAttribute('data-marked','true')
})
it('F-02: histórico con otra dentición sincroniza gráfico, detalle y superficie', async () => {
 vi.mocked(getOdontogram).mockResolvedValue({id:'o',paciente_id:'p',datos:datos('permanente')})
 vi.mocked(getDentalHistory).mockResolvedValue({data:[{id:'old',paciente_id:'p',profesional_nombre:'D',evaluada_en:'2026-12-26T18:00:00Z',origen:'evaluacion_confirmada',cambios:[]}],current_page:1,last_page:1,total:1})
 vi.mocked(getDentalRevision).mockResolvedValue({id:'old',paciente_id:'p',profesional_nombre:'D',evaluada_en:'2026-12-26T18:00:00Z',origen:'evaluacion_confirmada',cambios:[],datos:datos('temporal')})
 view()
 await screen.findByRole('button',{name:'Pieza 11'})
 fireEvent.click(screen.getByRole('button',{name:'mesial'}))
 fireEvent.click(await screen.findByRole('button',{name:/Evaluación confirmada/}))
 await waitFor(() => expect(screen.getByRole('complementary',{name:'Detalle de la pieza 51'})).toBeInTheDocument())
 expect(screen.getByRole('button',{name:'pieza'})).toHaveAttribute('aria-pressed','true')
})
it('F-03: ordena por instante completo y secuencia causal, nunca por UUID', () => {
 const chart = {id:'o',paciente_id:'p',datos:{},revisiones:[
  {id:'a-latest',profesional_nombre:'D',evaluada_en:'2026-12-26T19:00:00.000Z',origen:'evaluacion_confirmada',secuencia:3},
  {id:'z-middle',profesional_nombre:'D',evaluada_en:'2026-12-26T19:00:00.000Z',origen:'evaluacion_confirmada',secuencia:2},
  {id:'0-old',profesional_nombre:'D',evaluada_en:'2026-12-26T18:00:00.000Z',origen:'evaluacion_confirmada',secuencia:1},
 ]}
 const result = buildTimeline({odontogram:chart,patientPath:'/pacientes/p'})
 expect(result.map((e)=>e.id)).toEqual(['odontograma-a-latest','odontograma-z-middle','odontograma-0-old'])
 expect(result[0].time).toBe('14:00:00')
 expect(result[0].occurredAt).toBe('2026-12-26T19:00:00.000Z')
})

it('F-01: una consulta actualizada no deja el editor de consulta anclado al JSON anterior de la caché', async () => {
 vi.mocked(getOdontogram).mockResolvedValue({id:'o',paciente_id:'p',revision:'r1',datos:datos('temporal')})
 view()
 await screen.findByRole('button',{name:'Pieza 51'})
 const next = datos('permanente'); next.dental_v2.teeth['11'].note = 'Evaluación vigente del servidor'
 vi.mocked(getOdontogram).mockResolvedValue({id:'o',paciente_id:'p',revision:'r2',datos:next})
 await clinicalQueryClient.invalidateQueries()
 await waitFor(()=>expect(screen.getByLabelText('Observación de la pieza')).toHaveValue('Evaluación vigente del servidor'))
 expect(screen.getByRole('complementary',{name:'Detalle de la pieza 11'})).toBeInTheDocument()
})

it('F-03: muestra Guayaquil al cruzar medianoche y distingue fecha u hora ausentes', () => {
 expect(dentalDateLabel('2026-12-27T02:03:04Z')).toBe('26 de diciembre de 2026 · 21:03:04')
 expect(dentalDateLabel('2026-12-26')).toBe('26 de diciembre de 2026 · Hora no registrada')
 expect(dentalDateLabel(null)).toBe('Fecha no registrada')
})
it('F-02: cambiar de dentición conserva piezas ocultas sin permitir registrarlas desde el panel', async () => {
 vi.mocked(getOdontogram).mockResolvedValue({id:'o',paciente_id:'p',revision:'r1',datos:datos('mixta')})
 view()
 await screen.findByRole('button',{name:'Pieza 11'})
 fireEvent.click(screen.getByRole('button',{name:'Nueva evaluación'}))
 fireEvent.click(screen.getByRole('button',{name:'mesial'}))
 fireEvent.change(screen.getByLabelText('Dentición'),{target:{value:'temporal'}})
 expect(screen.queryByRole('button',{name:'Pieza 11'})).not.toBeInTheDocument()
 expect(screen.getByRole('complementary',{name:'Detalle de la pieza 51'})).toBeInTheDocument()
 expect(screen.getByRole('button',{name:'pieza'})).toHaveAttribute('aria-pressed','true')
 fireEvent.click(screen.getByRole('button',{name:'Agregar hallazgo'}))
 fireEvent.change(screen.getByLabelText('Dentición'),{target:{value:'mixta'}})
 expect(screen.getByLabelText('Observación de la pieza')).toHaveValue('Antecedente permanente conservado')
 fireEvent.click(screen.getByRole('button',{name:'Pieza 51'}))
 expect(screen.getByRole('complementary')).toHaveTextContent('Caries')
})
