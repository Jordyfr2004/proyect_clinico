import { z } from 'zod'
import { cedulaRule, FIELD_LIMITS, FIELD_MESSAGES, nameRule, optionalPhoneRule } from '../../validation/fieldRules'

const today = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export const createPatientSchema = z.object({
  nombres: nameRule('Los nombres son obligatorios.'),
  cedula: cedulaRule('La cédula es obligatoria.'),
  telefono: optionalPhoneRule(),
  direccion: z.string().trim().max(FIELD_LIMITS.direccion, FIELD_MESSAGES.direccionMax),
  fecha_nacimiento: z.union([z.literal(''), z.iso.date()]).refine((value) => !value || value <= today(), 'La fecha de nacimiento no puede ser futura.'),
})

export type CreatePatientFormValues = z.infer<typeof createPatientSchema>

/** Campos del formulario que pueden recibir errores 422 del servidor. */
export const patientFormFields = ['nombres', 'cedula', 'telefono', 'direccion', 'fecha_nacimiento'] as const
