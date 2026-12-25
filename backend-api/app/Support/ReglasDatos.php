<?php

namespace App\Support;

/**
 * Formato de los datos que escriben las personas (login, registro y pacientes).
 * Un solo lugar para que la API, la web y la app móvil apliquen los mismos límites.
 * Mantener en sintonía con frontend-web/src/validation/fieldRules.ts y
 * frontend/src/validation/fieldRules.ts.
 */
final class ReglasDatos
{
    /** Usuario del login: letras sin tilde, números, punto, guion y guion bajo. */
    public const USUARIO = '/^[A-Za-z0-9._-]+$/';

    public const USUARIO_MAX = 50;

    /** Nombres: letras (con tildes y ñ), espacios, apóstrofo, punto y guion; empieza con letra. */
    public const NOMBRE = "/^\\p{L}[\\p{L} '.-]*$/u";

    public const NOMBRE_MIN = 3;

    public const NOMBRE_MAX = 100;

    /** Teléfono: solo dígitos, de 7 (fijo) a 10 (celular). */
    public const TELEFONO = '/^(?!0{7,10}$)\d{7,10}$/';

    /** Cédula ecuatoriana: exactamente 10 dígitos. */
    public const CEDULA = '/^(?!0{10}$)\d{10}$/';

    public const DIRECCION_MAX = 255;

    /** Contraseña: sin restricción de caracteres (los especiales la hacen más segura). */
    public const PASSWORD_MAX = 255;

    /** Login: intentos fallidos permitidos antes del bloqueo y duración del bloqueo. */
    public const LOGIN_INTENTOS = 5;

    public const LOGIN_BLOQUEO_MINUTOS = 15;

    public static function usuario(): array
    {
        return ['string', 'max:'.self::USUARIO_MAX, 'regex:'.self::USUARIO];
    }

    public static function nombre(): array
    {
        return ['string', 'min:'.self::NOMBRE_MIN, 'max:'.self::NOMBRE_MAX, 'regex:'.self::NOMBRE];
    }

    public static function telefono(): array
    {
        return ['string', 'regex:'.self::TELEFONO];
    }

    public static function cedula(): array
    {
        return ['string', 'regex:'.self::CEDULA];
    }

    /**
     * Mensajes en español para los campos que usan estas reglas.
     *
     * @param  array<string, string>  $campos  campo => tipo (usuario, nombre, telefono, cedula)
     */
    public static function mensajes(array $campos): array
    {
        $mensajes = [];

        foreach ($campos as $campo => $tipo) {
            $mensajes += match ($tipo) {
                'usuario' => [
                    "{$campo}.regex" => 'El usuario solo puede tener letras sin tilde, números, punto, guion y guion bajo.',
                    "{$campo}.max" => 'El usuario no puede superar '.self::USUARIO_MAX.' caracteres.',
                ],
                'nombre' => [
                    "{$campo}.regex" => 'El nombre solo puede tener letras y espacios (sin números ni símbolos).',
                    "{$campo}.min" => 'El nombre debe tener al menos '.self::NOMBRE_MIN.' caracteres.',
                    "{$campo}.max" => 'El nombre no puede superar '.self::NOMBRE_MAX.' caracteres.',
                ],
                'telefono' => [
                    "{$campo}.regex" => 'El teléfono solo puede tener números (de 7 a 10 dígitos).',
                ],
                'cedula' => [
                    "{$campo}.regex" => 'La cédula debe tener exactamente 10 números.',
                ],
            };
        }

        return $mensajes;
    }
}
