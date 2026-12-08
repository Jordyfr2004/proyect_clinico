import type { ChangeEvent } from 'react'
import { z } from 'zod'

/**
 * Formato de los datos que escriben las personas. Mismas reglas que el backend
 * (backend-api/app/Support/ReglasDatos.php): si cambian allí, cambiar aquí.
 */
export const FIELD_LIMITS = {
  usuario: 50,
  nombreMin: 3,
  nombre: 100,
  telefonoMin: 7,
  telefono: 10,
  cedula: 10,
  direccion: 255,
  password: 255,
} as const

const USUARIO = /^[A-Za-z0-9._-]+$/
const NOMBRE = /^\p{L}[\p{L} '.-]*$/u

export const FIELD_MESSAGES = {
  usuario: 'El usuario solo puede tener letras sin tilde, números, punto, guion y guion bajo.',
  usuarioMax: `El usuario no puede superar ${FIELD_LIMITS.usuario} caracteres.`,
  nombre: 'El nombre solo puede tener letras y espacios (sin números ni símbolos).',
  nombreMin: `El nombre debe tener al menos ${FIELD_LIMITS.nombreMin} caracteres.`,
  nombreMax: `El nombre no puede superar ${FIELD_LIMITS.nombre} caracteres.`,
  telefono: `El teléfono solo puede tener números (de ${FIELD_LIMITS.telefonoMin} a ${FIELD_LIMITS.telefono} dígitos).`,
  cedula: 'La cédula debe tener exactamente 10 números.',
  direccionMax: `La dirección no puede superar ${FIELD_LIMITS.direccion} caracteres.`,
} as const

export const usernameRule = (required: string) => z.string().trim()
  .min(1, required)
  .max(FIELD_LIMITS.usuario, FIELD_MESSAGES.usuarioMax)
  .regex(USUARIO, FIELD_MESSAGES.usuario)

export const nameRule = (required: string) => z.string().trim()
  .min(1, required)
  .min(FIELD_LIMITS.nombreMin, FIELD_MESSAGES.nombreMin)
  .max(FIELD_LIMITS.nombre, FIELD_MESSAGES.nombreMax)
  .regex(NOMBRE, FIELD_MESSAGES.nombre)

export const cedulaRule = (required: string) => z.string().trim()
  .min(1, required)
  .regex(/^\d{10}$/, FIELD_MESSAGES.cedula)

/** Teléfono opcional: vacío o de 7 a 10 dígitos. */
export const optionalPhoneRule = () => z.string().trim()
  .refine((value) => value === '' || /^\d{7,10}$/.test(value), FIELD_MESSAGES.telefono)

// --- Filtros al escribir: el campo no acepta lo que el formato no permite ---

export const sanitize = {
  usuario: (value: string) => value.replace(/[^A-Za-z0-9._-]/g, '').slice(0, FIELD_LIMITS.usuario),
  // Quita números y símbolos; deja letras (con tildes y ñ), espacios, apóstrofo, punto y guion.
  nombre: (value: string) => value.replace(/[^\p{L} '.-]/gu, '').replace(/ {2,}/g, ' ').slice(0, FIELD_LIMITS.nombre),
  digitos: (max: number) => (value: string) => value.replace(/\D/g, '').slice(0, max),
}

type ChangeRegistration = { onChange: (event: ChangeEvent<HTMLInputElement>) => unknown }

/**
 * Envuelve el `register()` de react-hook-form para limpiar el texto antes de guardarlo,
 * tanto al teclear como al pegar. Ej.: `{...filtered(register('cedula'), sanitize.digitos(10))}`.
 */
export function filtered<T extends ChangeRegistration>(registration: T, clean: (value: string) => string): T {
  return {
    ...registration,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const cleaned = clean(event.target.value)
      if (cleaned !== event.target.value) event.target.value = cleaned
      return registration.onChange(event)
    },
  }
}
