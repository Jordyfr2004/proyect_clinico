<?php

namespace Tests\Feature;

use App\Models\NotificacionClinica;
use App\Models\Paciente;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Notificaciones de la clínica (doctora y asistente): listado paginado,
 * filtro de no leídas y marcado de todas como leídas.
 */
class NotificacionesClinicaTest extends TestCase
{
    private User $doctora;

    private User $asistente;

    private User $pacienteUser;

    protected function setUp(): void
    {
        parent::setUp();

        foreach ([
            '0001_01_01_000000_create_users_table.php',
            '2026_09_25_012937_create_pacientes_table.php',
            '2026_09_25_163636_add_username_and_role_to_users_table.php',
            '2026_09_25_164339_add_paciente_id_to_users_table.php',
            '2026_09_30_034413_add_activo_to_users_table.php',
            '2026_10_02_191138_create_agendas_table.php',
            '2026_10_03_030037_add_clinical_fields_to_agenda_table.php',
            '2026_11_10_202239_add_nombre_reserva_to_agenda_table.php',
            '2026_12_02_204748_create_notificaciones_clinica_table.php',
        ] as $migration) {
            (require database_path('migrations/'.$migration))->up();
        }

        Carbon::setTestNow(Carbon::parse('2026-10-18 09:00'));

        $paciente = Paciente::create(['codigo_paciente' => '001', 'nombres' => 'Ana Pérez', 'cedula' => '1234567890']);
        $this->doctora = User::create(['name' => 'Doctora', 'email' => 'doctora@example.test', 'password' => 'password-prueba', 'role' => 'doctora', 'activo' => true]);
        $this->asistente = User::create(['name' => 'Asistente', 'email' => 'asistente@example.test', 'password' => 'password-prueba', 'role' => 'asistente', 'activo' => true]);
        $this->pacienteUser = User::create(['name' => 'Ana', 'email' => 'paciente@example.test', 'password' => 'password-prueba', 'role' => 'paciente', 'paciente_id' => $paciente->id, 'activo' => true]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();

        parent::tearDown();
    }

    /** Crea $cantidad notificaciones, una por minuto (la última es la más reciente). */
    private function notificaciones(int $cantidad, bool $leidas = false, int $desdeMinuto = 0): void
    {
        for ($i = 0; $i < $cantidad; $i++) {
            $creada = now()->subHour()->addMinutes($desdeMinuto + $i);
            $notificacion = NotificacionClinica::create([
                'evento_id' => (string) Str::uuid(), 'tipo' => 'solicitud',
                'titulo' => 'Solicitud '.($desdeMinuto + $i), 'mensaje' => 'Un paciente solicitó una cita.',
                'leida_en' => $leidas ? $creada : null,
            ]);
            $notificacion->forceFill(['created_at' => $creada, 'updated_at' => $creada])->saveQuietly();
        }
    }

    public function test_the_list_is_paginated_newest_first_with_the_total_unread(): void
    {
        $this->notificaciones(5, leidas: true);
        $this->notificaciones(20, desdeMinuto: 5);

        Sanctum::actingAs($this->doctora);

        $this->getJson('/api/notificaciones')
            ->assertOk()
            ->assertJsonCount(20, 'data')
            ->assertJsonPath('current_page', 1)
            ->assertJsonPath('last_page', 2)
            ->assertJsonPath('per_page', 20)
            ->assertJsonPath('total', 25)
            ->assertJsonPath('no_leidas', 20)
            ->assertJsonPath('data.0.titulo', 'Solicitud 24');

        $segunda = $this->getJson('/api/notificaciones?page=2')
            ->assertOk()
            ->assertJsonCount(5, 'data')
            ->assertJsonPath('next_page_url', null)
            ->assertJsonPath('no_leidas', 20);
        $this->assertSame('Solicitud 0', $segunda->json('data.4.titulo'));
    }

    public function test_pages_do_not_repeat_notifications_created_at_the_same_time(): void
    {
        for ($i = 0; $i < 7; $i++) {
            NotificacionClinica::create(['evento_id' => (string) Str::uuid(), 'tipo' => 'solicitud', 'titulo' => "Misma hora {$i}", 'mensaje' => 'x']);
        }

        Sanctum::actingAs($this->asistente);

        $ids = collect([1, 2, 3])->flatMap(fn ($pagina) => $this->getJson("/api/notificaciones?per_page=3&page={$pagina}")->assertOk()->json('data.*.id'));
        $this->assertCount(7, $ids);
        $this->assertCount(7, $ids->unique());
    }

    public function test_it_filters_unread_and_keeps_the_filter_in_the_page_links(): void
    {
        $this->notificaciones(3, leidas: true);
        $this->notificaciones(4, desdeMinuto: 3);

        Sanctum::actingAs($this->doctora);

        $respuesta = $this->getJson('/api/notificaciones?estado=no_leidas&per_page=3')
            ->assertOk()
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('total', 4)
            ->assertJsonPath('no_leidas', 4);
        $this->assertStringContainsString('estado=no_leidas', $respuesta->json('next_page_url'));
        $this->assertSame([null, null, null], $respuesta->json('data.*.leida_en'));
    }

    public function test_it_rejects_invalid_pagination_values_with_spanish_messages(): void
    {
        Sanctum::actingAs($this->doctora);

        $this->getJson('/api/notificaciones?per_page=101')->assertStatus(422)->assertJsonPath('errors.per_page.0', 'La cantidad por página no puede superar 100.');
        $this->getJson('/api/notificaciones?page=0')->assertStatus(422)->assertJsonPath('errors.page.0', 'La página debe ser 1 o mayor.');
        $this->getJson('/api/notificaciones?estado=borradas')->assertStatus(422)->assertJsonPath('errors.estado.0', 'El estado debe ser «todas» o «no_leidas».');
    }

    public function test_staff_marks_every_unread_notification_as_read(): void
    {
        $this->notificaciones(2, leidas: true);
        $this->notificaciones(3, desdeMinuto: 2);
        $leidaAntes = NotificacionClinica::whereNotNull('leida_en')->first();
        $fechaAnterior = $leidaAntes->leida_en->toDateTimeString();

        Sanctum::actingAs($this->asistente);

        $this->putJson('/api/notificaciones/leidas')
            ->assertOk()
            ->assertJsonPath('actualizadas', 3)
            ->assertJsonPath('no_leidas', 0)
            ->assertJsonPath('message', 'Se marcaron 3 notificaciones como leídas.');

        $this->assertSame(0, NotificacionClinica::whereNull('leida_en')->count());
        $this->assertSame($fechaAnterior, $leidaAntes->fresh()->leida_en->toDateTimeString());
        $this->putJson('/api/notificaciones/leidas')->assertOk()->assertJsonPath('actualizadas', 0)->assertJsonPath('message', 'No había notificaciones sin leer.');
        $this->getJson('/api/notificaciones')->assertOk()->assertJsonPath('no_leidas', 0);
    }

    public function test_patients_cannot_list_or_mark_clinic_notifications(): void
    {
        $this->notificaciones(1);

        Sanctum::actingAs($this->pacienteUser);

        $this->getJson('/api/notificaciones')->assertForbidden();
        $this->putJson('/api/notificaciones/leidas')->assertForbidden();
        $this->assertSame(1, NotificacionClinica::whereNull('leida_en')->count());
    }
}
