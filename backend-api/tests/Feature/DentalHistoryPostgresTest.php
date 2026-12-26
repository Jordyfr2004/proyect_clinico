<?php

namespace Tests\Feature;

use App\Models\Odontograma;
use App\Models\OdontogramaRevision;
use App\Models\Paciente;
use App\Models\User;
use App\Services\OdontogramaService;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

class DentalHistoryPostgresTest extends EsquemasTrazabilidadTest
{
    public function test_migracion_conserva_formato_anterior_y_bloquea_cambios_historicos(): void
    {
        $migration = require database_path('migrations/2026_12_26_000001_create_odontograma_revisiones.php');
        $migration->down();
        $patient = Paciente::create(['codigo_paciente' => 'PG-DENT', 'nombres' => 'Paciente Ficticio', 'cedula' => 'PG-DENT']);
        $old = ['cliente_anterior' => ['observacion' => 'Nota histórica ficticia']];
        Odontograma::create(['paciente_id' => $patient->id, 'datos' => $old]);
        $migration->up();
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
}
