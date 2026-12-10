import type { ChangeEvent } from 'react'
import { z } from 'zod'
import { titleCaseName, trimName } from '../utils/personFormat'

/**
 * Formato de los datos que escriben las personas. Compatible con el backend publicado
 * (App\Support\DatosPersona: cédula y teléfono de exactamente 10 dígitos, nombres de 3 a 100
 * caracteres guardados como "Juan Mero"). El filtro de solo letras en nombres es más estricto
 * que el servidor y se aplica únicamente en el cliente.
 */
export const FIELD_LIMITS = {
  usuario: 50,
  nombreMin: 3,
  nombre: 100,
  telefono: 10,
  cedula: 10,
  direccion: 255,
  password: 255,
} as const

const USUARIO = /^[A-Za-z0-9._-]+$/
/** Nombre: empieza por letra; luego letras, espacios, apóstrofo, punto o guion. */
export const NAME_PATTERN = /^\p{L}[\p{L} '.-]*$/u

export const FIELD_MESSAGES = {
  usuario: 'El usuario solo puede tener letras sin tilde, números, punto, guion y guion bajo.',
  usuarioMax: `El usuario no puede superar ${FIELD_LIMITS.usuario} caracteres.`,
  nombre: 'El nombre solo puede tener letras y espacios (sin números ni símbolos).',
  nombreMin: `El nombre debe tener al menos ${FIELD_LIMITS.nombreMin} caracteres.`,
  nombreMax: `El nombre debe tener como máximo ${FIELD_LIMITS.nombre} caracteres.`,
  telefono: 'El teléfono debe tener exactamente 10 dígitos numéricos.',
  cedula: 'La cédula debe tener exactamente 10 dígitos numéricos.',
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
  .regex(NAME_PATTERN, FIELD_MESSAGES.nombre)
  .transform(trimName)

export const cedulaRule = (required: string) => z.string().trim()
  .min(1, required)
  .regex(/^\d{10}$/, FIELD_MESSAGES.cedula)

/** Teléfono opcional: vacío o exactamente 10 dígitos. */
export const optionalPhoneRule = () => z.string().trim()
  .refine((value) => value === '' || /^\d{10}$/.test(value), FIELD_MESSAGES.telefono)

// --- Filtros al escribir: el campo no acepta lo que el formato no permite ---

export const sanitize = {
  usuario: (value: string) => value.replace(/[^A-Za-z0-9._-]/g, '').slice(0, FIELD_LIMITS.usuario),
  // Quita números y símbolos; deja letras (con tildes y ñ), espacios, apóstrofo, punto y guion.
  nombre: (value: string) => value.replace(/[^\p{L} '.-]/gu, '').replace(/ {2,}/g, ' ').slice(0, FIELD_LIMITS.nombre),
  digitos: (max: number) => (value: string) => value.replace(/\D/g, '').slice(0, max),
}

/** Al escribir un nombre: quita números y símbolos y lo deja como "Juan Mero". */
export const formatName = (value: string) => titleCaseName(sanitize.nombre(value))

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
