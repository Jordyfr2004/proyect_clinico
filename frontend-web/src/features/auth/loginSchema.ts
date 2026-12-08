import { z } from 'zod'
import { FIELD_LIMITS, usernameRule } from '../../validation/fieldRules'

export const loginSchema = z.object({
  // Sin espacios ni símbolos: letras sin tilde, números, punto, guion y guion bajo (la cédula son solo números).
  username: usernameRule('El usuario o cédula es obligatorio.'),
  // La contraseña admite cualquier carácter: los especiales la hacen más segura.
  password: z.string().min(1, 'La contraseña es obligatoria.').max(FIELD_LIMITS.password, 'La contraseña es demasiado larga.'),
})

export type LoginValues = z.infer<typeof loginSchema>
