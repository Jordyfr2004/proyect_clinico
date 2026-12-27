<?php

namespace Tests\Feature;

use App\Models\Paciente;
use App\Models\User;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class Fase11OdontogramaTest extends TestCase
{
    public function test_rechaza_una_revision_obsoleta_y_conserva_el_autor_y_el_contenido(): void
    {
        foreach ([
            '0001_01_01_000000_create_users_table.php',
            '2026_09_25_012937_create_pacientes_table.php',
            '2026_09_25_163636_add_username_and_role_to_users_table.php',
            '2026_09_25_164339_add_paciente_id_to_users_table.php',
            '2026_10_03_035322_create_odontogramas_table.php',
            '2026_10_03_191429_create_accion_registradas_table.php',
            '2026_12_24_000001_add_odontogram_author.php',
            '2026_10_02_191138_create_agendas_table.php',
            '2026_12_26_000001_create_odontograma_revisiones.php',
            '2026_12_26_000002_add_dental_revision_sequence.php',
        ] as $migration) {
            (require database_path('migrations/'.$migration))->up();
        }
        $user = User::create(['name' => 'Doctora Ficticia', 'email' => 'revision@example.test', 'password' => 'solo-prueba', 'role' => 'doctora']);
        Sanctum::actingAs($user);
        $patient = Paciente::create(['codigo_paciente' => 'REV-001', 'nombres' => 'Paciente Ficticio', 'cedula' => 'REV-001']);
        $url = "/api/odontogramas/paciente/{$patient->id}";
        $first = $this->withHeader('X-Odontogram-Revision', 'nuevo')->putJson($url, ['datos' => ['nota' => 'Primera versión']])->assertOk()->json('data');
        $second = $this->withHeader('X-Odontogram-Revision', $first['revision'])->putJson($url, ['datos' => ['nota' => 'Versión reciente']])->assertOk()->json('data');
        $this->assertNotSame($first['revision'], $second['revision']);
        $this->withHeader('X-Odontogram-Revision', $first['revision'])->putJson($url, ['datos' => ['nota' => 'Versión obsoleta']])->assertConflict();
        $this->withHeader('X-Odontogram-Revision', $first['revision'])->deleteJson($url)->assertConflict();
        $this->getJson($url)->assertOk()->assertJsonPath('odontograma.datos.nota', 'Versión reciente')
            ->assertJsonPath('odontograma.actualizado_por.name', $user->name);
        $this->assertDatabaseCount('odontogramas', 1);
        $this->assertDatabaseCount('acciones_registradas', 2);
    }
}
