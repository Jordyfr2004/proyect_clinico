<?php

namespace App\Http\Requests\Auth;

use App\Support\ReglasDatos;
use Illuminate\Foundation\Http\FormRequest;

class RegisterPacienteRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'nombres' => ['required', ...ReglasDatos::nombre()],
            'cedula' => ['required', ...ReglasDatos::cedula()],
            'email' => [
                'required',
                'email',
                'max:255',
                'unique:users,email',
            ],
            'telefono' => ['required', ...ReglasDatos::telefono()],
            'direccion' => ['required', 'string', 'max:'.ReglasDatos::DIRECCION_MAX],
            'fecha_nacimiento' => [
                'required',
                'date',
                'before_or_equal:today',
            ],
            'password' => [
                'required',
                'string',
                'min:8',
                'max:'.ReglasDatos::PASSWORD_MAX,
                'confirmed',
            ],
        ];
    }

    public function messages(): array
    {
        return ReglasDatos::mensajes([
            'nombres' => 'nombre', 'cedula' => 'cedula', 'telefono' => 'telefono',
        ]) + [
            'nombres.required' => 'Los nombres son obligatorios.',
            'cedula.required' => 'La cédula es obligatoria.',
            'email.required' => 'El correo electrónico es obligatorio.',
            'email.email' => 'El correo electrónico no es válido.',
            'email.unique' => 'El correo electrónico ya está en uso.',
            'telefono.required' => 'El teléfono es obligatorio.',
            'direccion.required' => 'La dirección es obligatoria.',
            'fecha_nacimiento.required' => 'La fecha de nacimiento es obligatoria.',
            'fecha_nacimiento.date' => 'La fecha de nacimiento no es válida.',
            'fecha_nacimiento.before_or_equal' => 'La fecha de nacimiento no puede ser futura.',
            'password.required' => 'La contraseña es obligatoria.',
            'password.min' => 'La contraseña debe tener al menos 8 caracteres.',
            'password.confirmed' => 'Las contraseñas no coinciden.',
        ];
    }
}
