import { z } from 'zod'
import { FIELD_LIMITS, FIELD_MESSAGES, NAME_PATTERN } from '../../validation/fieldRules'
import { DOCUMENT_DIGITS, NAME_MAX, NAME_MIN, trimName } from '../../utils/personFormat'

const today = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
const tenDigits = new RegExp(`^\\d{${DOCUMENT_DIGITS}}$`)

export type CreatePatientFormValues = { nombres: string; cedula: string; telefono: string; direccion: string; fecha_nacimiento: string }

/**
 * Reglas del paciente (iguales al backend): nombres de 3 a 100 caracteres guardados como "Juan Mero",
 * cédula de 10 dígitos y teléfono opcional de 10 dígitos. En el cliente, además, los nombres solo
 * admiten letras, espacios, apóstrofo, punto y guion.
 * Al editar (`initial`), un valor que no se cambió no se vuelve a validar: el servidor solo recibe los campos
 * modificados, así un dato antiguo no impide corregir otro campo.
 */
export function patientSchema(initial?: Partial<CreatePatientFormValues>) {
  return z.object({
    nombres: z.string(),
    cedula: z.string(),
    telefono: z.string(),
    direccion: z.string().trim().max(FIELD_LIMITS.direccion, FIELD_MESSAGES.direccionMax),
    fecha_nacimiento: z.union([z.literal(''), z.iso.date()]).refine((value) => !value || value <= today(), 'La fecha de nacimiento no puede ser futura.'),
  }).superRefine((values, context) => {
    const changed = (field: 'nombres' | 'cedula' | 'telefono') => !initial || values[field] !== initial[field]
    const issue = (field: 'nombres' | 'cedula' | 'telefono', message: string) => context.addIssue({ code: 'custom', path: [field], message })
    const nombres = values.nombres.trim()
    if (!nombres) issue('nombres', 'Los nombres son obligatorios.')
    else if (changed('nombres') && nombres.length < NAME_MIN) issue('nombres', `Los nombres deben tener al menos ${NAME_MIN} caracteres.`)
    else if (changed('nombres') && nombres.length > NAME_MAX) issue('nombres', `Los nombres deben tener como máximo ${NAME_MAX} caracteres.`)
    else if (changed('nombres') && !NAME_PATTERN.test(nombres)) issue('nombres', FIELD_MESSAGES.nombre)
    const cedula = values.cedula.trim()
    if (!cedula) issue('cedula', 'La cédula es obligatoria.')
    else if (changed('cedula') && !tenDigits.test(cedula)) issue('cedula', FIELD_MESSAGES.cedula)
    const telefono = values.telefono.trim()
    if (telefono && changed('telefono') && !tenDigits.test(telefono)) issue('telefono', FIELD_MESSAGES.telefono)
  }).transform((values): CreatePatientFormValues => ({
    ...values,
    nombres: trimName(values.nombres),
    cedula: values.cedula.trim(),
    telefono: values.telefono.trim(),
  }))
}

export const createPatientSchema = patientSchema()

/** Campos del formulario que pueden recibir errores 422 del servidor. */
export const patientFormFields = ['nombres', 'cedula', 'telefono', 'direccion', 'fecha_nacimiento'] as const
