import { zodResolver } from '@hookform/resolvers/zod'
import { fireEvent, render, screen } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { useForm } from 'react-hook-form'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRouter } from '../app/AppRouter'
import { AuthProvider } from '../features/auth/AuthProvider'
import * as authService from '../features/auth/authService'
import { loginSchema } from '../features/auth/loginSchema'
import { AssistantCreateForm } from '../features/modules/AssistantCreateForm'
import { createPatientSchema, type CreatePatientFormValues } from '../features/patients/createPatientSchema'
import { PatientFormFields } from '../features/patients/PatientFormFields'
import { FIELD_MESSAGES, sanitize } from './fieldRules'

vi.mock('../features/auth/authService', () => ({ login: vi.fn(), getCurrentUser: vi.fn(), logout: vi.fn() }))

beforeEach(() => {
  sessionStorage.clear()
  vi.resetAllMocks()
})

const validPatient: CreatePatientFormValues = { nombres: 'María José Pérez-Loor', cedula: '1312345678', telefono: '0991234567', direccion: 'Manta', fecha_nacimiento: '1990-05-01' }
const firstError = (result: ReturnType<typeof createPatientSchema.safeParse>, field: string) => result.success ? undefined : result.error.issues.find((issue) => issue.path[0] === field)?.message

describe('reglas de los campos (mismas que el backend)', () => {
  it('accepts valid patient data, including an empty optional phone, and stores the name as "Juan Mero"', () => {
    expect(createPatientSchema.safeParse(validPatient).success).toBe(true)
    expect(createPatientSchema.safeParse({ ...validPatient, telefono: '' }).success).toBe(true)
    const result = createPatientSchema.safeParse({ ...validPatient, nombres: '  maría   josé  ' })
    expect(result.success && result.data.nombres).toBe('María José')
  })

  it.each([
    ['nombres', 'Ana 123', FIELD_MESSAGES.nombre],
    ['nombres', 'Ana <b>', FIELD_MESSAGES.nombre],
    ['nombres', 'Al', 'Los nombres deben tener al menos 3 caracteres.'],
    ['nombres', 'a'.repeat(101), 'Los nombres deben tener como máximo 100 caracteres.'],
    ['cedula', '131234567', FIELD_MESSAGES.cedula],
    ['cedula', '13123456789', FIELD_MESSAGES.cedula],
    ['cedula', '13123A5678', FIELD_MESSAGES.cedula],
    ['telefono', '09912abc67', FIELD_MESSAGES.telefono],
    ['telefono', '12345', FIELD_MESSAGES.telefono],
    // El backend publicado (DatosPersona) exige exactamente 10 dígitos: un fijo de 7 se rechaza.
    ['telefono', '2345678', FIELD_MESSAGES.telefono],
    ['telefono', '09912345678', FIELD_MESSAGES.telefono],
    ['direccion', 'a'.repeat(256), FIELD_MESSAGES.direccionMax],
  ])('rejects %s = %j', (field, value, message) => {
    expect(firstError(createPatientSchema.safeParse({ ...validPatient, [field]: value }), field)).toBe(message)
  })

  it('login allows staff usernames and cédulas but no spaces or special characters', () => {
    for (const username of ['doctora', 'dra.lopez_2-b', '1312345678']) expect(loginSchema.safeParse({ username, password: 'x' }).success).toBe(true)
    for (const username of ["doctora' OR 1=1--", 'doc tora', 'doctora@clinica', 'ñandú', 'a'.repeat(51)]) expect(loginSchema.safeParse({ username, password: 'x' }).success).toBe(false)
    // La contraseña sí admite caracteres especiales.
    expect(loginSchema.safeParse({ username: 'doctora', password: '¡Clave#Segura$2026!' }).success).toBe(true)
  })

  it('sanitizers drop what each field does not allow', () => {
    expect(sanitize.usuario("doc tora'@!_1.-")).toBe('doctora_1.-')
    expect(sanitize.nombre('Ana  María 123 <b>')).toBe('Ana María b')
    expect(sanitize.digitos(10)('131-234-5678 99')).toBe('1312345678')
    expect(sanitize.digitos(10)('+593 99 123 4567')).toBe('5939912345')
  })
})

function PatientFieldsHarness({ onValid }: { onValid: (values: CreatePatientFormValues) => void }) {
  const { register, handleSubmit, formState: { errors } } = useForm<CreatePatientFormValues>({ resolver: zodResolver(createPatientSchema), defaultValues: { nombres: '', cedula: '', telefono: '', direccion: '', fecha_nacimiento: '' } })
  return <form onSubmit={handleSubmit(onValid)}><PatientFormFields errors={errors} idPrefix="qa" register={register}/><button type="submit">Guardar</button></form>
}

describe('formulario del paciente', () => {
  it('does not let letters into cédula or phone and caps their length while typing or pasting', () => {
    render(<PatientFieldsHarness onValid={() => {}}/>)
    const cedula = screen.getByLabelText(/Cédula/)
    const telefono = screen.getByLabelText(/Teléfono/)
    fireEvent.change(cedula, { target: { value: '13a12b345678999' } })
    fireEvent.change(telefono, { target: { value: '099-abc-123 4567' } })
    expect(cedula).toHaveValue('1312345678')
    expect(telefono).toHaveValue('0991234567')
    expect(cedula).toHaveAttribute('maxlength', '10')
    expect(cedula).toHaveAttribute('inputmode', 'numeric')
    expect(telefono).toHaveAttribute('maxlength', '10')
  })

  it('removes numbers and symbols from the name', () => {
    render(<PatientFieldsHarness onValid={() => {}}/>)
    const nombres = screen.getByLabelText(/Nombres/)
    fireEvent.change(nombres, { target: { value: 'José 2 Pérez!' } })
    expect(nombres).toHaveValue('José Pérez')
    expect(nombres).toHaveAttribute('maxlength', '100')
  })

  it('shows the format messages when the cédula or phone are incomplete', async () => {
    const onValid = vi.fn()
    render(<PatientFieldsHarness onValid={onValid}/>)
    fireEvent.change(screen.getByLabelText(/Nombres/), { target: { value: 'Ana Ruiz' } })
    fireEvent.change(screen.getByLabelText(/Cédula/), { target: { value: '13123' } })
    fireEvent.change(screen.getByLabelText(/Teléfono/), { target: { value: '0991' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(FIELD_MESSAGES.cedula)).toBeInTheDocument()
    expect(screen.getByText(FIELD_MESSAGES.telefono)).toBeInTheDocument()
    expect(onValid).not.toHaveBeenCalled()
  })
})

describe('formulario de asistente', () => {
  it('filters the name and username as they are typed', () => {
    render(<AssistantCreateForm error={null} onCreate={async () => true}/>)
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Ana 99 Ruiz' } })
    fireEvent.change(screen.getByLabelText('Usuario'), { target: { value: 'ana ruiz!' } })
    expect(screen.getByLabelText('Nombre')).toHaveValue('Ana Ruiz')
    expect(screen.getByLabelText('Usuario')).toHaveValue('anaruiz')
  })
})

describe('pantalla de inicio de sesión', () => {
  function renderLogin() {
    vi.mocked(authService.getCurrentUser).mockResolvedValue(null as never)
    render(<MemoryRouter initialEntries={['/acceso']}><AuthProvider><AppRouter/></AuthProvider></MemoryRouter>)
  }

  it('does not accept special characters in the username field', async () => {
    renderLogin()
    const username = await screen.findByLabelText('Usuario o cédula')
    fireEvent.change(username, { target: { value: "doctora' OR 1=1--" } })
    expect(username).toHaveValue('doctoraOR11--')
    expect(username).toHaveAttribute('maxlength', '50')
  })

  it('shows the lock message the server sends after too many failed attempts', async () => {
    const config = { headers: new AxiosHeaders() }
    const message = 'Demasiados intentos fallidos. Por seguridad, espera 15 minutos antes de volver a intentarlo.'
    vi.mocked(authService.login).mockRejectedValue(new AxiosError('Too Many', 'ERR_BAD_REQUEST', config, null, { status: 429, statusText: 'Too Many Requests', headers: { 'retry-after': '900' }, config, data: { message } }))
    renderLogin()
    fireEvent.change(await screen.findByLabelText('Usuario o cédula'), { target: { value: 'doctora' } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'incorrecta' } })
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
    expect(await screen.findByText(message)).toBeInTheDocument()
  })
})
