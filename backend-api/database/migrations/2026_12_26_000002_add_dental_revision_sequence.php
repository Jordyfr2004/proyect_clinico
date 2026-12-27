<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('odontograma_revisiones', function (Blueprint $table): void {
            $table->unsignedBigInteger('secuencia')->nullable();
            $table->boolean('orden_documentado')->default(false);
        });
        // Only ordering metadata is backfilled. Never rewrite clinical data or dates.
        foreach (DB::table('odontograma_revisiones')->select('paciente_id')->distinct()->get() as $patient) {
            $pending = DB::table('odontograma_revisiones')->where('paciente_id', $patient->paciente_id)
                ->orderBy('created_at')->get(['id', 'revision_anterior', 'created_at'])->keyBy('id')->all();
            $documented = [];
            $sequence = 0;
            while ($pending) {
                $available = array_filter($pending, fn ($row) => ! isset($pending[$row->revision_anterior]));
                if (! $available) {
                    throw new RuntimeException('El historial dental contiene una cadena cíclica; revisar antes de migrar.');
                }
                uasort($available, fn ($a, $b) => strcmp($a->created_at, $b->created_at));
                $row = reset($available);
                $ties = array_filter($available, fn ($candidate) => $candidate->created_at === $row->created_at);
                // Unrelated records with identical timestamps have no recoverable causal order.
                foreach ($ties as $candidate) {
                    if (count($ties) > 1) {
                        $documented[$candidate->id] = false;
                    }
                }
                $known = ($documented[$row->id] ?? true) && ($documented[$row->revision_anterior] ?? true);
                $documented[$row->id] = $known;
                DB::table('odontograma_revisiones')->where('id', $row->id)
                    ->update(['secuencia' => ++$sequence, 'orden_documentado' => $known]);
                unset($pending[$row->id]);
            }
        }
        Schema::table('odontograma_revisiones', function (Blueprint $table): void {
            $table->unique(['paciente_id', 'secuencia'], 'revision_dental_secuencia_unica');
        });
        if (DB::getDriverName() === 'pgsql') {
            DB::unprepared('CREATE TRIGGER revision_dental_orden_inmutable BEFORE UPDATE OF secuencia, orden_documentado
                ON clinica.odontograma_revisiones FOR EACH ROW EXECUTE FUNCTION clinica.proteger_revision_dental()');
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('DROP TRIGGER IF EXISTS revision_dental_orden_inmutable ON clinica.odontograma_revisiones');
        }
        Schema::table('odontograma_revisiones', function (Blueprint $table): void {
            $table->dropUnique('revision_dental_secuencia_unica');
            $table->dropColumn(['secuencia', 'orden_documentado']);
        });
    }
};
