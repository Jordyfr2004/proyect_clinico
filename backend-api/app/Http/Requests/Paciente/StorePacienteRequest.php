<?php

namespace App\Http\Requests\Paciente;

use App\Support\ReglasDatos;

class StorePacienteRequest extends DatosPacienteRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'nombres' => ['required', ...ReglasDatos::nombre()],
            'cedula' => ['required', 'bail', 'string', $this->documentoValido(), 'unique:pacientes,cedula'],
            'telefono' => ['nullable', 'bail', 'string', $this->telefonoValido()],
            'direccion' => ['nullable', 'string', 'max:'.ReglasDatos::DIRECCION_MAX],
            'fecha_nacimiento' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
        ];
    }

    public function messages(): array
    {
        return ['nombres.min' => 'Los nombres deben tener al menos 3 caracteres.'] + ReglasDatos::mensajes([
            'nombres' => 'nombre', 'cedula' => 'cedula', 'telefono' => 'telefono',
        ]) + [
            'nombres.required' => 'Los nombres del paciente son obligatorios.',
            'cedula.required' => 'La cédula del paciente es obligatoria.',
            'cedula.unique' => 'Ya existe un paciente registrado con esta cédula.',
            'fecha_nacimiento.date_format' => 'La fecha de nacimiento no es válida.',
            'fecha_nacimiento.before_or_equal' => 'La fecha de nacimiento no puede ser futura.',
        ];
    }
}
