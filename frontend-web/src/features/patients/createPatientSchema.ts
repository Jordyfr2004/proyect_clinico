import { z } from 'zod'
import { clinicDateKey } from '../../utils/displayFormat'
import { FIELD_LIMITS, FIELD_MESSAGES, NAME_PATTERN } from '../../validation/fieldRules'
import { NAME_MAX, NAME_MIN, trimName } from '../../utils/personFormat'

const normalizeDocument = (value: string) => value.trim().toUpperCase()
const normalizePhone = (value: string) => value.replace(/[ ().-]/g, '')
const documentError = 'Ingresa una cédula ecuatoriana válida o un documento extranjero alfanumérico de 5 a 20 caracteres.'
const phoneError = 'Ingresa un celular ecuatoriano, un teléfono fijo o un número internacional con prefijo +.'

function validDocument(value: string) {
  if (/^[A-Z0-9-]{5,20}$/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value)) return true
  if (!/^\d{10}$/.test(value)) return false
  const province = Number(value.slice(0, 2))
  const third = Number(value[2])
  if (third > 5 || (province === 30 ? third < 4 : province < 1 || province > 24)) return false
  const total = [...value.slice(0, 9)].reduce((sum, digit, index) => {
    const product = Number(digit) * (index % 2 === 0 ? 2 : 1)
    return sum + (product > 9 ? product - 9 : product)
  }, 0)
  return (10 - total % 10) % 10 === Number(value[9])
}

const validPhone = (value: string) => /^(?:09\d{8}|0[2-7]\d{7}|[2-9]\d{6}|\+[1-9]\d{7,14})$/.test(value) && !/^\+?(\d)\1+$/.test(value)

export type CreatePatientFormValues = { nombres: string; cedula: string; telefono: string; direccion: string; fecha_nacimiento: string }

export function patientSchema(initial?: Partial<CreatePatientFormValues>) {
  return z.object({
    nombres: z.string(),
    cedula: z.string(),
    telefono: z.string(),
    direccion: z.string().transform((value) => value.trim().replace(/\s+/g, ' ')).pipe(z.string().max(FIELD_LIMITS.direccion, FIELD_MESSAGES.direccionMax)),
    fecha_nacimiento: z.union([z.literal(''), z.iso.date()]).refine((value) => !value || value <= (clinicDateKey(new Date()) ?? ''), 'La fecha de nacimiento no puede ser futura.'),
  }).superRefine((values, context) => {
    const changed = (field: 'nombres' | 'cedula' | 'telefono') => !initial || values[field] !== initial[field]
    const issue = (field: 'nombres' | 'cedula' | 'telefono', message: string) => context.addIssue({ code: 'custom', path: [field], message })
    const nombres = trimName(values.nombres)
    if (!nombres) issue('nombres', 'Los nombres son obligatorios.')
    else if (changed('nombres') && nombres.length < NAME_MIN) issue('nombres', `Los nombres deben tener al menos ${NAME_MIN} caracteres.`)
    else if (changed('nombres') && nombres.length > NAME_MAX) issue('nombres', `Los nombres deben tener como máximo ${NAME_MAX} caracteres.`)
    else if (changed('nombres') && !NAME_PATTERN.test(nombres)) issue('nombres', FIELD_MESSAGES.nombre)
    const cedula = values.cedula.trim()
    if (!cedula) issue('cedula', 'La cédula es obligatoria.')
    else if (changed('cedula') && !validDocument(normalizeDocument(cedula))) issue('cedula', documentError)
    const telefono = values.telefono.trim()
    if (telefono && changed('telefono') && !validPhone(normalizePhone(telefono))) issue('telefono', phoneError)
  }).transform((values): CreatePatientFormValues => ({
    ...values,
    nombres: values.nombres === initial?.nombres ? values.nombres : trimName(values.nombres),
    cedula: values.cedula === initial?.cedula ? values.cedula : normalizeDocument(values.cedula),
    telefono: values.telefono === initial?.telefono ? values.telefono : normalizePhone(values.telefono),
  }))
}

export const createPatientSchema = patientSchema()

/** Campos del formulario que pueden recibir errores 422 del servidor. */
export const patientFormFields = ['nombres', 'cedula', 'telefono', 'direccion', 'fecha_nacimiento'] as const
