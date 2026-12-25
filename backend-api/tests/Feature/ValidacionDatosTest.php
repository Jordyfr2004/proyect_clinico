<?php

namespace Tests\Feature;

use App\Models\Paciente;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Formato de los datos de login, registro, pacientes y asistentes
 * (App\Support\ReglasDatos) y bloqueo del login por intentos fallidos.
 */
class ValidacionDatosTest extends TestCase
{
    private User $doctora;

    protected function setUp(): void
    {
        parent::setUp();

        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:']);
        DB::purge('sqlite');

        foreach ([
            '0001_01_01_000000_create_users_table.php',
            '2026_09_19_182046_create_personal_access_tokens_table.php',
            '2026_09_25_012937_create_pacientes_table.php',
            '2026_09_25_163636_add_username_and_role_to_users_table.php',
            '2026_09_25_164339_add_paciente_id_to_users_table.php',
            '2026_09_30_034413_add_activo_to_users_table.php',
            '2026_10_03_191429_create_accion_registradas_table.php',
            '2026_10_03_191440_create_sesion_registradas_table.php',
            '2026_11_06_010731_create_email_verification_codes_table.php',
        ] as $migration) {
            (require database_path('migrations/'.$migration))->up();
        }

        // La creación de pacientes nuevos pide un número a la secuencia de PostgreSQL.
        $numero = 0;
        DB::connection()->getPdo()->sqliteCreateFunction('nextval', function () use (&$numero) {
            return ++$numero;
        }, 1);

        $this->doctora = User::create([
            'name' => 'Doctora', 'email' => 'doctora@example.test', 'username' => 'doctora',
            'password' => 'password-doctora', 'role' => 'doctora', 'activo' => true,
        ]);
    }

    private function paciente(array $datos = []): array
    {
        return array_merge([
            'nombres' => 'María José Pérez-Loor', 'cedula' => '1312345679',
            'telefono' => '0991234567', 'direccion' => 'Av. 4 de Noviembre, Manta',
            'fecha_nacimiento' => '1990-05-01',
        ], $datos);
    }

    public static function datosInvalidos(): array
    {
        return [
            'nombre con números' => ['nombres', 'Ana 123'],
            'nombre con símbolos' => ['nombres', 'Ana <script>'],
            'nombre muy corto' => ['nombres', 'Al'],
            'nombre muy largo' => ['nombres', str_repeat('a', 101)],
            'nombre que empieza con espacio raro' => ['nombres', '-Ana'],
            'cédula de ceros' => ['cedula', '0000000000'],
            'cédula de 9 dígitos' => ['cedula', '131234567'],
            'cédula de 11 dígitos' => ['cedula', '13123456789'],
            'cédula con guion' => ['cedula', '131234567-8'],
            'teléfono con letras' => ['telefono', '09912abc67'],
            'teléfono de ceros' => ['telefono', '0000000000'],
            'prefijo inválido' => ['telefono', '+0991234567'],
            'teléfono muy corto' => ['telefono', '12345'],
            'teléfono muy largo' => ['telefono', '09912345678'],
            'dirección muy larga' => ['direccion', str_repeat('a', 256)],
        ];
    }

    #[DataProvider('datosInvalidos')]
    public function test_the_clinic_cannot_register_a_patient_with_invalid_data(string $campo, string $valor): void
    {
        Sanctum::actingAs($this->doctora);

        $this->postJson('/api/pacientes', $this->paciente([$campo => $valor]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors($campo);

        $this->assertDatabaseCount('pacientes', 0);
    }

    #[DataProvider('datosInvalidos')]
    public function test_the_clinic_cannot_edit_a_patient_with_invalid_data(string $campo, string $valor): void
    {
        $paciente = Paciente::create(['codigo_paciente' => '001'] + $this->paciente());
        Sanctum::actingAs($this->doctora);

        $this->putJson("/api/pacientes/{$paciente->id}", [$campo => $valor])
            ->assertUnprocessable()
            ->assertJsonValidationErrors($campo);
    }

    #[DataProvider('datosInvalidos')]
    public function test_a_patient_cannot_sign_up_with_invalid_data(string $campo, string $valor): void
    {
        $this->postJson('/api/auth/register-paciente', $this->paciente([
            $campo => $valor, 'email' => 'nuevo@example.test',
            'password' => 'password-nuevo', 'password_confirmation' => 'password-nuevo',
        ]))->assertUnprocessable()->assertJsonValidationErrors($campo);
    }

    public function test_valid_data_is_accepted_and_messages_are_in_spanish(): void
    {
        Sanctum::actingAs($this->doctora);

        $this->postJson('/api/pacientes', $this->paciente())->assertCreated();
        // El teléfono es opcional para la clínica; un fijo de 7 dígitos también vale.
        $this->postJson('/api/pacientes', $this->paciente(['cedula' => '0912345675', 'telefono' => null]))->assertCreated();
        $this->postJson('/api/pacientes', $this->paciente(['cedula' => '1712345675', 'telefono' => '2345678']))->assertCreated();

        $this->postJson('/api/pacientes', $this->paciente(['cedula' => '123', 'telefono' => 'abc', 'nombres' => 'Ana1']))
            ->assertUnprocessable()
            ->assertJsonPath('errors.cedula.0', 'Ingresa una cédula ecuatoriana válida o un documento extranjero alfanumérico de 5 a 20 caracteres.')
            ->assertJsonPath('errors.telefono.0', 'Ingresa un celular ecuatoriano, un teléfono fijo o un número internacional con prefijo +.')
            ->assertJsonPath('errors.nombres.0', 'El nombre solo puede tener letras y espacios (sin números ni símbolos).');
    }

    public function test_normaliza_documento_extranjero_y_detecta_duplicado(): void
    {
        Sanctum::actingAs($this->doctora);
        $datos = $this->paciente([
            'nombres' => 'Paciente   Ficticio',
            'cedula' => ' ab-12345 ',
            'telefono' => '+593 (99) 123-4567',
        ]);

        $this->postJson('/api/pacientes', $datos)->assertCreated()
            ->assertJsonPath('data.nombres', 'Paciente Ficticio')
            ->assertJsonPath('data.cedula', 'AB-12345')
            ->assertJsonPath('data.telefono', '+593991234567');
        $this->postJson('/api/pacientes', $datos)->assertUnprocessable()
            ->assertJsonPath('errors.cedula.0', 'Ya existe un paciente registrado con esta cédula.');
    }

    public function test_login_rejects_special_characters_and_long_usernames_without_counting_an_attempt(): void
    {
        foreach (["doctora' OR 1=1--", 'doc tora', 'doctora@clinica', '<b>doctora</b>', str_repeat('a', 51)] as $usuario) {
            $this->postJson('/api/auth/login', ['username' => $usuario, 'password' => 'lo-que-sea'])
                ->assertUnprocessable()
                ->assertJsonValidationErrors('username');
        }

        // Los formatos válidos siguen funcionando: usuario del personal y cédula del paciente.
        $this->postJson('/api/auth/login', ['username' => 'doctora', 'password' => 'password-doctora'])->assertOk();
        $this->postJson('/api/auth/login', ['username' => 'dra.lopez_2-b', 'password' => 'x'])
            ->assertUnprocessable()
            ->assertJsonPath('errors.username.0', 'El usuario o la contraseña son incorrectos.');
    }

    public function test_assistant_accounts_follow_the_same_name_and_username_rules(): void
    {
        Sanctum::actingAs($this->doctora);
        $base = ['email' => 'asis@example.test', 'password' => 'password-asis'];

        $this->postJson('/api/usuarios/asistentes', $base + ['name' => 'Ana 2', 'username' => 'ana'])
            ->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->postJson('/api/usuarios/asistentes', $base + ['name' => 'Ana Ruiz', 'username' => 'ana ruiz!'])
            ->assertUnprocessable()->assertJsonValidationErrors('username');
        $this->postJson('/api/usuarios/asistentes', $base + ['name' => 'Ana Ruiz', 'username' => 'ana.ruiz'])
            ->assertCreated();
    }

    // --- Bloqueo por intentos fallidos ----------------------------------------

    private function intentar(string $password)
    {
        return $this->postJson('/api/auth/login', ['username' => 'doctora', 'password' => $password]);
    }

    public function test_login_warns_about_the_last_attempts_and_then_locks_for_fifteen_minutes(): void
    {
        $this->intentar('mal-1')->assertUnprocessable()
            ->assertJsonPath('errors.username.0', 'El usuario o la contraseña son incorrectos.');
        $this->intentar('mal-2')->assertUnprocessable();
        $this->intentar('mal-3')->assertUnprocessable()
            ->assertJsonPath('errors.username.0', 'El usuario o la contraseña son incorrectos. Te quedan 2 intentos antes del bloqueo temporal.');
        $this->intentar('mal-4')->assertUnprocessable()
            ->assertJsonPath('errors.username.0', 'El usuario o la contraseña son incorrectos. Te queda 1 intento antes del bloqueo temporal.');

        $bloqueo = $this->intentar('mal-5')->assertStatus(429)->assertHeader('Retry-After');
        $this->assertSame(
            'Demasiados intentos fallidos. Por seguridad, espera 15 minutos antes de volver a intentarlo.',
            $bloqueo->json('message')
        );

        // Durante el bloqueo ni la contraseña correcta entra.
        $this->travel(14)->minutes();
        $this->intentar('password-doctora')->assertStatus(429);

        $this->travel(2)->minutes();
        $this->intentar('password-doctora')->assertOk();
    }

    public function test_a_successful_login_resets_the_failed_attempts(): void
    {
        foreach (range(1, 4) as $intento) {
            $this->intentar("mal-{$intento}")->assertUnprocessable();
        }

        $this->intentar('password-doctora')->assertOk();

        // El contador volvió a cero: otra vez quedan 5 intentos.
        $this->intentar('mal-otra-vez')->assertUnprocessable()
            ->assertJsonPath('errors.username.0', 'El usuario o la contraseña son incorrectos.');
    }

    public function test_the_lock_is_per_user_and_ip(): void
    {
        foreach (range(1, 5) as $intento) {
            $this->intentar("mal-{$intento}");
        }
        $this->intentar('password-doctora')->assertStatus(429);

        // Otra computadora (IP distinta) no queda bloqueada por los intentos de esta.
        $this->withServerVariables(['REMOTE_ADDR' => '192.0.2.50'])
            ->postJson('/api/auth/login', ['username' => 'doctora', 'password' => 'password-doctora'])
            ->assertOk();
    }
}
