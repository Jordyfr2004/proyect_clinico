<?php

namespace App\Http\Requests\Paciente;

use Closure;
use App\Support\DatosPersona;
use Illuminate\Foundation\Http\FormRequest;

abstract class DatosPacienteRequest extends FormRequest
{
    protected function prepareForValidation(): void
    {
        foreach (['nombres', 'cedula', 'telefono', 'direccion'] as $campo) {
            $valor = $this->input($campo);
            if (!is_string($valor)) {
                continue;
            }
            $valor = trim($valor);
            $this->merge([$campo => match ($campo) {
                'cedula' => strtoupper($valor),
                'telefono' => preg_replace('/[ ().-]/', '', $valor),
                'nombres' => DatosPersona::formatearNombre($valor),
                default => preg_replace('/\s+/u', ' ', $valor),
            }]);
        }
    }

    protected function documentoValido(): Closure
    {
        return static function (string $campo, string $valor, Closure $error): void {
            if (preg_match('/\A[A-Z0-9-]{5,20}\z/', $valor) && preg_match('/[A-Z]/', $valor) && preg_match('/[0-9]/', $valor)) {
                return;
            }
            if (preg_match('/\A[0-9]{10}\z/', $valor)) {
                $provincia = (int) substr($valor, 0, 2);
                $tercero = (int) $valor[2];
                $prefijoValido = $provincia === 30 ? $tercero >= 4 : $provincia >= 1 && $provincia <= 24;
                if ($prefijoValido && $tercero <= 5) {
                    $suma = 0;
                    for ($i = 0; $i < 9; $i++) {
                        $producto = (int) $valor[$i] * ($i % 2 === 0 ? 2 : 1);
                        $suma += $producto > 9 ? $producto - 9 : $producto;
                    }
                    if ((10 - $suma % 10) % 10 === (int) $valor[9]) {
                        return;
                    }
                }
            }
            $error('Ingresa una cédula ecuatoriana válida o un documento extranjero alfanumérico de 5 a 20 caracteres.');
        };
    }

    protected function telefonoValido(): Closure
    {
        return static function (string $campo, string $valor, Closure $error): void {
            if (!preg_match('/\A(?:09[0-9]{8}|0[2-7][0-9]{7}|[2-9][0-9]{6}|\+[1-9][0-9]{7,14})\z/', $valor)
                || preg_match('/\A\+?([0-9])\1+\z/', $valor)) {
                $error('Ingresa un celular ecuatoriano, un teléfono fijo o un número internacional con prefijo +.');
            }
        };
    }
}
