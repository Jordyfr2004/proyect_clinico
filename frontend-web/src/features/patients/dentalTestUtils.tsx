import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { vi } from 'vitest'
import { AuthContext } from '../auth/authContext'
import { DentalWorkspace } from './DentalWorkspace'
import { getDentalHistory } from './dentalEvaluation'
import { getPatientClinicalAppointments } from './patientAppointments'

export function dentalDefaults() {
 vi.mocked(getDentalHistory).mockResolvedValue({data:[],current_page:1,last_page:1,total:0})
 vi.mocked(getPatientClinicalAppointments).mockResolvedValue([])
}
export function renderDental(patient = {id:'patient',nombres:'Ficticio',codigo_paciente:'001'}, role: 'doctora'|'asistente' = 'doctora') {
 return render(<AuthContext.Provider value={{status:'authenticated',user:{id:'u',name:'D',username:'d',role,paciente_id:null,activo:true},sessionError:null,login:async()=>{},logout:async()=>{}}}><MemoryRouter><Routes><Route element={<Outlet context={patient}/>}><Route element={<DentalWorkspace/>} index/></Route></Routes></MemoryRouter></AuthContext.Provider>)
}
export async function startDental() {
 fireEvent.click(await screen.findByRole('button',{name:'Nueva evaluación'}))
}
export function addDental(condition = 'caries', note?: string) {
 fireEvent.change(screen.getByLabelText('Condición'),{target:{value:condition}})
 fireEvent.click(screen.getByRole('button',{name:'Agregar hallazgo'}))
 if (note !== undefined) fireEvent.change(screen.getByLabelText('Observación de la pieza'),{target:{value:note}})
}
export async function saveDental() {
 fireEvent.click(screen.getByRole('button',{name:'Confirmar y guardar evaluación'}))
 fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Confirmar evaluación'}))
}
