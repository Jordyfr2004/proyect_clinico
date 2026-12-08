<?php

namespace App\Services;

use App\Models\Paciente;
use App\Models\User;
use App\Support\ReglasDatos;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class AuthService
{
    public function login(
        string $username,
        string $password
    ): array {
        // Bloqueo por intentos fallidos (usuario + IP). Va fuera de la transacción:
        // con CACHE_STORE=database un rollback borraría el intento contado.
        $clave = $this->claveIntentos($username);

        if (RateLimiter::tooManyAttempts($clave, ReglasDatos::LOGIN_INTENTOS)) {
            $this->rechazarPorBloqueo($clave);
        }

        $user = User::where(
            'username',
            $username
        )->first();

        if (
            !$user ||
            !Hash::check($password, $user->password)
        ) {
            RateLimiter::hit($clave, ReglasDatos::LOGIN_BLOQUEO_MINUTOS * 60);

            $restantes = RateLimiter::remaining($clave, ReglasDatos::LOGIN_INTENTOS);

            if ($restantes <= 0) {
                $this->rechazarPorBloqueo($clave);
            }

            $mensaje = 'El usuario o la contraseña son incorrectos.';

            if ($restantes <= 2) {
                $mensaje .= $restantes === 1
                    ? ' Te queda 1 intento antes del bloqueo temporal.'
                    : " Te quedan {$restantes} intentos antes del bloqueo temporal.";
            }

            throw ValidationException::withMessages([
                'username' => [$mensaje],
            ]);
        }

        RateLimiter::clear($clave);

        return DB::transaction(function () use ($user) {
            if (!$user->activo) {
                throw ValidationException::withMessages([
                    'username' => [
                        'Esta cuenta se encuentra desactivada.',
                    ],
                ]);
            }

            // Solo el paciente se registra solo y verifica su correo. Las cuentas del
            // personal las crea la doctora (o el seeder) y no tienen ese flujo.
            if (
                $user->role === 'paciente' &&
                !$user->email_verified_at
            ) {
                throw ValidationException::withMessages([
                    'username' => [
                        'Debes verificar tu correo antes de iniciar sesión.',
                    ],
                    'requires_verification' => [
                        true,
                    ],
                    'email' => [
                        $user->email,
                    ],
                ]);
            }

            $token = $user
                ->createToken('auth_token')
                ->plainTextToken;

            // Sanctum caduca el token a los N minutos (SANCTUM_EXPIRATION).
            $minutos = config('sanctum.expiration');

            if (
                in_array(
                    $user->role,
                    ['doctora', 'asistente']
                )
            ) {
                AuditoriaService::registrarSesion(
                    $user,
                    'inicio_sesion'
                );
            }

            return [
                'user' => $user,
                'token' => $token,
                'expires_at' => $minutos
                    ? now()->addMinutes((int) $minutos)->toIso8601String()
                    : null,
            ];
        });
    }

    private function claveIntentos(string $username): string
    {
        return 'login-fallido:'
            .hash('sha256', Str::lower(trim($username)))
            .'|'.request()->ip();
    }

    /**
     * 429 con Retry-After, igual que el límite por minuto de la ruta,
     * para que la web y la app móvil muestren el mensaje del servidor.
     */
    private function rechazarPorBloqueo(string $clave): never
    {
        $segundos = max(1, RateLimiter::availableIn($clave));
        $minutos = (int) ceil($segundos / 60);

        throw new ThrottleRequestsException(
            "Demasiados intentos fallidos. Por seguridad, espera {$minutos} "
                .($minutos === 1 ? 'minuto' : 'minutos')
                .' antes de volver a intentarlo.',
            null,
            ['Retry-After' => $segundos]
        );
    }

    public function logout(User $user): void
    {
        DB::transaction(function () use ($user) {
            if (
                in_array(
                    $user->role,
                    ['doctora', 'asistente']
                )
            ) {
                AuditoriaService::registrarSesion(
                    $user,
                    'cierre_sesion'
                );
            }

            $user->currentAccessToken()->delete();
        });
    }

    public function registrarPaciente(
        array $datos
    ): array {
        if (
            User::where(
                'username',
                $datos['cedula']
            )->exists()
        ) {
            throw ValidationException::withMessages([
                'cedula' => [
                    'Ya existe una cuenta registrada con esta cédula.',
                ],
            ]);
        }

        return DB::transaction(
            function () use ($datos) {
                $paciente = Paciente::where(
                    'cedula',
                    $datos['cedula']
                )->first();

                if ($paciente) {
                    if (
                        User::where(
                            'paciente_id',
                            $paciente->id
                        )->exists()
                    ) {
                        throw ValidationException::withMessages([
                            'cedula' => [
                                'Este paciente ya tiene una cuenta vinculada.',
                            ],
                        ]);
                    }

                    // El expediente ya existe (lo creó la clínica): conocer la cédula
                    // no basta para quedarse con su historial. Debe coincidir la fecha
                    // de nacimiento registrada; si la clínica no la tiene, no se vincula.
                    $fechaRegistrada = $paciente->fecha_nacimiento
                        ? Carbon::parse($paciente->fecha_nacimiento)->toDateString()
                        : null;

                    if (
                        !$fechaRegistrada ||
                        $fechaRegistrada !== Carbon::parse($datos['fecha_nacimiento'])->toDateString()
                    ) {
                        throw ValidationException::withMessages([
                            'fecha_nacimiento' => [
                                'Los datos no coinciden con el expediente de la clínica. Acércate al consultorio para vincular tu cuenta.',
                            ],
                        ]);
                    }
                } else {
                    $numero = DB::scalar(
                        "SELECT nextval('codigo_paciente_seq')"
                    );

                    $codigoPaciente = str_pad(
                        (string) $numero,
                        3,
                        '0',
                        STR_PAD_LEFT
                    );

                    $paciente = Paciente::create([
                        'codigo_paciente' =>
                            $codigoPaciente,
                        'nombres' =>
                            $datos['nombres'],
                        'cedula' =>
                            $datos['cedula'],
                        'telefono' =>
                            $datos['telefono'],
                        'direccion' =>
                            $datos['direccion'],
                        'fecha_nacimiento' =>
                            $datos['fecha_nacimiento'],
                    ]);
                }

                $user = User::create([
                    'name' => $paciente->nombres,
                    'email' => $datos['email'],
                    'username' => $paciente->cedula,
                    'password' => $datos['password'],
                    'role' => 'paciente',
                    'paciente_id' => $paciente->id,
                    'activo' => true,
                    'email_verified_at' => null,
                ]);

                return [
                    'paciente' => $paciente,
                    'user' => $user,
                ];
            }
        );
    }
}
