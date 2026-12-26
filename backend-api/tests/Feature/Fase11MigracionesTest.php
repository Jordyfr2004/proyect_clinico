<?php

namespace Tests\Feature;

use App\Models\Agenda;
use App\Models\Odontograma;
use App\Models\Paciente;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Artisan;
use App\Models\User;

class Fase11MigracionesTest extends EsquemasTrazabilidadTest
{
    public function test_actualiza_una_base_existente_sin_inventar_datos_historicos(): void
    {
        $autor = require database_path('migrations/2026_12_24_000001_add_odontogram_author.php');
        $atencion = require database_path('migrations/2026_12_24_000002_add_attended_at_to_agenda.php');
        $autor->down();
        $atencion->down();

        $paciente = Paciente::create(['codigo_paciente' => 'HIST-001', 'nombres' => 'Paciente Histórico Ficticio', 'cedula' => 'HIST-001']);
        $chart = Odontograma::create(['paciente_id' => $paciente->id, 'datos' => ['legacy' => ['note' => 'Registro ficticio anterior']]]);
        $cita = Agenda::create(['paciente_id' => $paciente->id, 'tipo' => 'cita_medica', 'estado' => 'completada', 'fecha' => '2026-01-15', 'hora_inicio' => '10:00', 'hora_fin' => '10:30']);
        $updated = $chart->updated_at->toDateTimeString();
        DB::table('migrations')->whereIn('migration', [
            '2026_12_24_000001_add_odontogram_author',
            '2026_12_24_000002_add_attended_at_to_agenda',
        ])->delete();
        $this->assertSame(0, Artisan::call('migrate', ['--force' => true]));
        $this->assertSame(2, DB::table('migrations')->whereIn('migration', [
            '2026_12_24_000001_add_odontogram_author',
            '2026_12_24_000002_add_attended_at_to_agenda',
        ])->count());

        $this->assertSame(['legacy' => ['note' => 'Registro ficticio anterior']], $chart->fresh()->datos);
        $this->assertNull($chart->fresh()->actualizado_por_id);
        $this->assertNull($chart->fresh()->revision);
        $this->assertSame($updated, $chart->fresh()->updated_at->toDateTimeString());
        $this->assertNull($cita->fresh()->atendida_en);
        $this->assertSame('2026-01-15', $cita->fresh()->fecha->toDateString());

        $tipo = DB::selectOne("SELECT data_type FROM information_schema.columns WHERE table_schema = 'citas' AND table_name = 'agenda' AND column_name = 'atendida_en'");
        $this->assertSame('timestamp without time zone', $tipo->data_type);
        config(['app.timezone' => 'America/Guayaquil']);
        $this->travelTo(\Illuminate\Support\Carbon::parse('2026-12-24 23:45:00', 'America/Guayaquil'));
        $cita->update(['atendida_en' => now(config('app.timezone'))]);
        $this->assertSame('2026-12-24', $cita->fresh()->atendida_en->toDateString());

        $profesional = User::create(['name' => 'Profesional Ficticio', 'email' => 'autor@example.test', 'password' => 'solo-prueba', 'role' => 'doctora']);
        $chart->update(['actualizado_por_id' => $profesional->id]);
        $profesional->delete();
        $this->assertNull($chart->fresh()->actualizado_por_id);
        $this->assertNotNull($chart->fresh());

    }
}
