<?php

namespace App\Http\Requests\Paciente;

use App\Models\Paciente;
use App\Support\ReglasDatos;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdatePacienteRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $paciente = Paciente::findOrFail($this->route('id'));

        return [
            'nombres' => ['sometimes', 'required', ...ReglasDatos::nombre()],
            'cedula' => [
                'sometimes',
                'required',
                ...ReglasDatos::cedula(),
                Rule::unique('pacientes', 'cedula')->ignore($paciente),
            ],
            'telefono' => ['sometimes', 'nullable', ...ReglasDatos::telefono()],
            'direccion' => ['sometimes', 'nullable', 'string', 'max:'.ReglasDatos::DIRECCION_MAX],
            'fecha_nacimiento' => ['sometimes', 'nullable', 'date', 'before_or_equal:today'],
        ];
    }

    public function messages(): array
    {
        return ReglasDatos::mensajes([
            'nombres' => 'nombre', 'cedula' => 'cedula', 'telefono' => 'telefono',
        ]) + [
            'nombres.required' => 'Los nombres del paciente son obligatorios.',
            'cedula.required' => 'La cédula del paciente es obligatoria.',
            'cedula.unique' => 'Ya existe un paciente registrado con esta cédula.',
            'fecha_nacimiento.date' => 'La fecha de nacimiento no es válida.',
            'fecha_nacimiento.before_or_equal' => 'La fecha de nacimiento no puede ser futura.',
        ];
    }
}
