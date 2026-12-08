/**
 * Formato de los datos que escribe el paciente. Mismas reglas que el backend
 * (backend-api/app/Support/ReglasDatos.php) y la web (frontend-web/src/validation/fieldRules.ts).
 */
export const FIELD_LIMITS = {
  nombreMin: 3,
  nombre: 100,
  cedula: 10,
  telefonoMin: 7,
  telefono: 10,
  direccion: 255,
  email: 255,
} as const;

const NOMBRE = /^\p{L}[\p{L} '.-]*$/u;

export const FIELD_MESSAGES = {
  nombre: 'El nombre solo puede tener letras y espacios (sin números ni símbolos).',
  nombreLongitud: `El nombre debe tener entre ${FIELD_LIMITS.nombreMin} y ${FIELD_LIMITS.nombre} caracteres.`,
  cedula: 'La cédula debe tener exactamente 10 números.',
  telefono: `El teléfono solo puede tener números (de ${FIELD_LIMITS.telefonoMin} a ${FIELD_LIMITS.telefono} dígitos).`,
  direccion: `La dirección no puede superar ${FIELD_LIMITS.direccion} caracteres.`,
} as const;

export const isValidName = (value: string): boolean => NOMBRE.test(value.trim());
export const isValidCedula = (value: string): boolean => /^\d{10}$/.test(value.trim());
export const isValidPhone = (value: string): boolean => /^\d{7,10}$/.test(value.trim());

/** Filtros para onChangeText: el campo no acepta lo que el formato no permite. */
export const sanitize = {
  nombre: (value: string): string =>
    value.replace(/[^\p{L} '.-]/gu, '').replace(/ {2,}/g, ' ').slice(0, FIELD_LIMITS.nombre),
  digitos: (max: number) => (value: string): string => value.replace(/\D/g, '').slice(0, max),
};
