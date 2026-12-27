<?php

namespace Tests\Feature;

use App\Models\Odontograma;
use App\Models\OdontogramaRevision;
use App\Models\Paciente;
use App\Models\User;
use App\Services\OdontogramaService;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class DentalHistoryPostgresTest extends EsquemasTrazabilidadTest
{
    public function test_migracion_conserva_formato_anterior_y_bloquea_cambios_historicos(): void
    {
        $migration = require database_path('migrations/2026_12_26_000001_create_odontograma_revisiones.php');
        $sequence = require database_path('migrations/2026_12_26_000002_add_dental_revision_sequence.php');
        $sequence->down();
        $migration->down();
        $patient = Paciente::create(['codigo_paciente' => 'PG-DENT', 'nombres' => 'Paciente Ficticio', 'cedula' => 'PG-DENT']);
        $old = ['cliente_anterior' => ['observacion' => 'Nota histórica ficticia']];
        Odontograma::create(['paciente_id' => $patient->id, 'datos' => $old]);
        $migration->up();
        $sequence->up();
        $this->assertSame(0, OdontogramaRevision::count());
        $doctor = User::create(['name' => 'Autor Ficticio', 'email' => 'pg-dent@example.test', 'password' => 'solo-prueba', 'role' => 'doctora']);
        $chart = app(OdontogramaService::class)->guardar($patient->id, ['datos' => ['nueva_nota' => 'Segunda nota']], $doctor, 'anterior');
        $this->assertSame(2, OdontogramaRevision::where('paciente_id', $patient->id)->count());
        $this->assertSame($old, OdontogramaRevision::where('origen', 'registro_anterior')->firstOrFail()->datos);
        $this->assertSame('Nota histórica ficticia', $chart->datos['cliente_anterior']['observacion']);
        try {
            DB::transaction(fn () => DB::table('odontograma_revisiones')->where('id', $chart->revision)->update(['datos' => '{}']));
            $this->fail('PostgreSQL permitió modificar la revisión.');
        } catch (QueryException $exception) {
            $this->assertStringContainsString('inmutables', $exception->getMessage());
        }
        $doctor->delete();
        $snapshot = OdontogramaRevision::findOrFail($chart->revision);
        $this->assertNull($snapshot->profesional_id);
        $this->assertSame('Autor Ficticio', $snapshot->profesional_nombre);
    }

    public function test_secuencia_migra_cadena_anterior_sin_reescribir_evaluaciones(): void
    {
        $sequence = require database_path('migrations/2026_12_26_000002_add_dental_revision_sequence.php');
        $sequence->down();
        $patient = Paciente::create(['codigo_paciente' => 'PG-SEQ', 'nombres' => 'Paciente Ficticio', 'cedula' => 'PG-SEQ']);
        $ids = ['ffffffff-ffff-4fff-8fff-fffffffffff1', '00000000-0000-4000-8000-000000000002'];
        foreach ($ids as $i => $id) {
            DB::table('odontograma_revisiones')->insert([
                'id' => $id, 'paciente_id' => $patient->id, 'origen' => 'evaluacion_confirmada',
                'revision_anterior' => $i ? $ids[0] : null, 'datos' => '{"dato":"Ficticio"}',
                'cambios' => '[]', 'piezas' => '[]', 'evaluada_en' => '2026-12-26 18:00:00+00',
                'created_at' => '2026-12-26 18:00:00+00',
            ]);
        }
        $before = DB::table('odontograma_revisiones')->get(['id', 'datos', 'evaluada_en', 'created_at'])->keyBy('id')->toArray();
        $sequence->up();
        $this->assertEquals($before, DB::table('odontograma_revisiones')->get(['id', 'datos', 'evaluada_en', 'created_at'])->keyBy('id')->toArray());
        $this->assertSame(array_reverse($ids), OdontogramaRevision::cronologico()->pluck('id')->all());
        $this->assertSame([2, 1], OdontogramaRevision::cronologico()->pluck('secuencia')->all());
        $this->assertTrue(OdontogramaRevision::findOrFail($ids[0])->orden_documentado);
        try {
            DB::transaction(fn () => DB::table('odontograma_revisiones')->where('id', $ids[0])->update(['secuencia' => 9]));
            $this->fail('PostgreSQL permitió reordenar una revisión inmutable.');
        } catch (QueryException $exception) {
            $this->assertStringContainsString('inmutables', $exception->getMessage());
        }
    }

    public function test_no_inventa_orden_clinico_ni_fecha_para_antecedentes_sin_cadena(): void
    {
        $sequence = require database_path('migrations/2026_12_26_000002_add_dental_revision_sequence.php');
        $sequence->down();
        $patient = Paciente::create(['codigo_paciente' => 'PG-UNK', 'nombres' => 'Paciente Ficticio', 'cedula' => 'PG-UNK']);
        for ($i = 0; $i < 2; $i++) {
            DB::table('odontograma_revisiones')->insert([
                'id' => (string) Str::uuid(), 'paciente_id' => $patient->id,
                'origen' => 'registro_anterior', 'datos' => '{}', 'cambios' => '[]', 'piezas' => '[]',
                'evaluada_en' => null, 'created_at' => '2026-12-26 18:00:00+00',
            ]);
        }
        $sequence->up();
        $this->assertSame(2, OdontogramaRevision::where('orden_documentado', false)->count());
        $this->assertSame(2, OdontogramaRevision::whereNull('evaluada_en')->count());
        $this->assertSame([2, 1], OdontogramaRevision::cronologico()->pluck('secuencia')->all());
    }
}
