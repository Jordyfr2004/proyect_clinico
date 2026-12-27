import { Navigate, useOutletContext } from 'react-router-dom'
import type { Patient } from './patientService'

/** Compatibilidad de enlaces anteriores: la evaluación clínica tiene un único editor. */
export function OdontogramPreview() {
  const patient = useOutletContext<Patient>()
  return <Navigate replace to={'/pacientes/' + patient.id + '/odontograma'}/>
}
