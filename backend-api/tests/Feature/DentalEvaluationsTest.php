<?php

namespace Tests\Feature;

use App\Models\Agenda;
use App\Models\OdontogramaRevision;
use App\Models\Paciente;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DentalEvaluationsTest extends TestCase
{
    private string $url;

    private User $doctor;

    protected function setUp(): void
    {
        parent::setUp();
        foreach ([
            '0001_01_01_000000_create_users_table.php',
            '2026_09_25_012937_create_pacientes_table.php',
            '2026_09_25_163636_add_username_and_role_to_users_table.php',
            '2026_09_25_164339_add_paciente_id_to_users_table.php',
            '2026_10_02_191138_create_agendas_table.php',
            '2026_10_03_035322_create_odontogramas_table.php',
            '2026_10_03_191429_create_accion_registradas_table.php',
            '2026_12_24_000001_add_odontogram_author.php',
            '2026_12_26_000001_create_odontograma_revisiones.php',
            '2026_12_26_000002_add_dental_revision_sequence.php',
        ] as $file) {
            (require database_path('migrations/'.$file))->up();
        }
        $patient = Paciente::create(['codigo_paciente' => 'DENT-001', 'nombres' => 'Paciente Ficticio', 'cedula' => 'DENT-001']);
        $this->url = '/api/odontogramas/paciente/'.$patient->id;
        $this->doctor = User::create(['name' => 'Doctora Ficticia', 'email' => 'dent@example.test', 'password' => 'solo-pruebas', 'role' => 'doctora']);
        Sanctum::actingAs($this->doctor);
    }

    private function payload(): array
    {
        return ['revision_base' => 'nuevo', 'solicitud_id' => (string) Str::uuid(), 'datos' => ['cliente_anterior' => ['dato' => true], 'dental_v2' => [
            'dentition' => 'mixta', 'note' => 'ObservaciÃ³n ficticia',
            'teeth' => ['11' => ['note' => 'Nota de pieza', 'findings' => [
                ['id' => (string) Str::uuid(), 'condition' => 'caries', 'category' => 'hallazgo', 'surface' => 'mesial'],
                ['id' => (string) Str::uuid(), 'condition' => 'restauracion', 'category' => 'existente', 'surface' => 'distal'],
            ]], '55' => ['note' => '', 'findings' => [['id' => (string) Str::uuid(), 'condition' => 'sellante', 'category' => 'propuesto', 'surface' => 'oclusal']]]],
        ]]];
    }

    public function test_confirmacion_persistencia_historia_idempotencia_y_conflictos(): void
    {
        $first = $this->payload();
        $saved = $this->postJson($this->url.'/revisiones', $first)->assertOk()->json('data');
        $this->postJson($this->url.'/revisiones', $first)->assertOk();
        $this->assertDatabaseCount('odontograma_revisiones', 1);
        $next = $first;
        $next['solicitud_id'] = (string) Str::uuid();
        $next['revision_base'] = $saved['revision'];
        $next['datos']['dental_v2']['teeth']['11']['note'] = 'Segunda observaciÃ³n';
        $next['datos']['dental_v2']['teeth']['11']['findings'][0]['condition'] = 'fractura';
        $second = $this->postJson($this->url.'/revisiones', $next)->assertOk()->json('data');
        $this->postJson($this->url.'/revisiones', array_replace($next, ['solicitud_id' => (string) Str::uuid()]))->assertConflict();
        $this->getJson($this->url.'/revisiones/'.$saved['revision'])->assertOk()->assertJsonPath('data.datos.dental_v2.teeth.11.note', 'Nota de pieza');
        $this->getJson($this->url.'/revisiones/'.$second['revision'])->assertOk()->assertJsonPath('data.datos.dental_v2.teeth.11.note', 'Segunda observaciÃ³n');
        $this->getJson($this->url.'/revisiones?pieza=11')->assertOk()->assertJsonPath('total', 2);
        $this->assertDatabaseCount('odontograma_revisiones', 2);
        $this->assertDatabaseCount('acciones_registradas', 2);
        $this->getJson($this->url)->assertOk()->assertJsonPath('odontograma.datos.cliente_anterior.dato', true);
        $this->putJson($this->url, ['datos' => $next['datos']])->assertUnprocessable();
        $this->deleteJson($this->url)->assertConflict();
        $this->getJson($this->url.'/revisiones/'.Str::uuid())->assertNotFound();
        $this->expectException(\LogicException::class);
        OdontogramaRevision::first()->update(['datos' => []]);
    }

    public function test_cita_relacionada_debe_pertenecer_al_paciente_y_se_protege(): void
    {
        $patientId = substr($this->url, strrpos($this->url, '/') + 1);
        $cita = Agenda::withoutEvents(fn () => Agenda::create(['paciente_id' => $patientId, 'tipo' => 'cita_medica', 'estado' => 'programada']));
        $payload = $this->payload();
        $payload['cita_id'] = (string) Str::uuid();
        $this->postJson($this->url.'/revisiones', $payload)->assertUnprocessable();
        $payload['cita_id'] = $cita->id;
        $revision = $this->postJson($this->url.'/revisiones', $payload)->assertOk()->json('data.revision');
        $this->getJson($this->url.'/revisiones/'.$revision)->assertOk()->assertJsonPath('data.cita_id', $cita->id);
        $this->deleteJson('/api/agenda/'.$cita->id)->assertConflict();
        $this->assertDatabaseHas('agenda', ['id' => $cita->id]);
        $this->assertDatabaseCount('odontograma_revisiones', 1);
    }

    public function test_historial_paginado_y_consulta_aislada_por_paciente(): void
    {
        $payload = $this->payload();
        for ($i = 0; $i < 45; $i++) {
            $payload['solicitud_id'] = (string) Str::uuid();
            $payload['datos']['dental_v2']['teeth']['11']['note'] = 'Evaluación ficticia '.$i;
            $saved = $this->postJson($this->url.'/revisiones', $payload)->assertOk()->json('data');
            $payload['revision_base'] = $saved['revision'];
        }
        $first = $this->getJson($this->url.'/revisiones')->assertOk()->assertJsonPath('total', 45)->assertJsonPath('last_page', 3)->assertJsonCount(20, 'data')->json('data');
        $second = $this->getJson($this->url.'/revisiones?page=2')->assertOk()->assertJsonCount(20, 'data')->json('data');
        $this->getJson($this->url.'/revisiones?page=3')->assertOk()->assertJsonCount(5, 'data');
        $this->assertArrayNotHasKey('datos', $first[0]);
        $this->assertSame([], array_intersect(array_column($first, 'id'), array_column($second, 'id')));
        $other = Paciente::create(['codigo_paciente' => 'DENT-002', 'nombres' => 'Otro Paciente Ficticio', 'cedula' => 'DENT-002']);
        $this->getJson('/api/odontogramas/paciente/'.$other->id.'/revisiones/'.$saved['revision'])->assertNotFound();
        $this->getJson($this->url.'/revisiones?pieza=11')->assertOk()->assertJsonPath('total', 45);
    }

    public function test_secuencia_real_desempata_evaluaciones_de_la_misma_marca_temporal(): void
    {
        $this->travelTo(Carbon::parse('2026-12-26T18:00:00Z'));
        $payload = $this->payload();
        $ids = [];
        for ($i = 0; $i < 25; $i++) {
            $payload['solicitud_id'] = (string) Str::uuid();
            $payload['datos']['dental_v2']['teeth']['11']['note'] = 'Evaluación '.$i;
            $saved = $this->postJson($this->url.'/revisiones', $payload)->assertOk()->json('data');
            $ids[] = $saved['revision'];
            $payload['revision_base'] = $saved['revision'];
        }
        $expected = array_reverse($ids);
        $first = $this->getJson($this->url.'/revisiones')->assertOk()->json('data');
        $second = $this->getJson($this->url.'/revisiones?page=2')->assertOk()->json('data');
        $this->assertSame($expected, array_column([...$first, ...$second], 'id'));
        $this->assertSame(array_slice($expected, 0, 20), array_column($this->getJson($this->url)->assertOk()->json('odontograma.revisiones'), 'id'));
        $this->assertSame(array_slice($expected, 0, 20), array_column($this->getJson($this->url.'/revisiones?pieza=11')->assertOk()->json('data'), 'id'));
        $this->travelBack();
    }

    public function test_superficies_y_permisos_se_validan_en_el_servidor(): void
    {
        $invalid = $this->payload();
        $invalid['datos']['dental_v2']['teeth']['11']['findings'][0]['surface'] = 'oclusal';
        $this->postJson($this->url.'/revisiones', $invalid)->assertStatus(422);
        $assistant = User::create(['name' => 'Asistente', 'email' => 'asis-dent@example.test', 'password' => 'solo-prueba', 'role' => 'asistente']);
        Sanctum::actingAs($assistant);
        $this->getJson($this->url.'/revisiones')->assertOk();
        $this->postJson($this->url.'/revisiones', $this->payload())->assertForbidden();
        $this->assertDatabaseCount('odontograma_revisiones', 0);
        $patient = User::create(['name' => 'Paciente', 'email' => 'pac-dent@example.test', 'password' => 'solo-prueba', 'role' => 'paciente']);
        Sanctum::actingAs($patient);
        $this->getJson($this->url.'/revisiones')->assertForbidden();
    }
}
