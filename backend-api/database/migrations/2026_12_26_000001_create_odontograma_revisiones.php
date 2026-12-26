<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('odontograma_revisiones', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('paciente_id')->constrained('pacientes')->restrictOnDelete();
            $table->foreignUuid('profesional_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('profesional_nombre')->nullable();
            $table->foreignUuid('cita_id')->nullable()->constrained('agenda')->restrictOnDelete();
            $table->uuid('solicitud_id')->nullable()->unique();
            $table->uuid('revision_anterior')->nullable();
            $table->string('origen');
            $table->json('datos');
            $table->json('cambios');
            $table->json('piezas');
            $table->json('cambios_generales')->nullable();
            $table->timestampTz('evaluada_en')->nullable();
            $table->timestampTz('created_at')->useCurrent();
            $table->index(['paciente_id', 'created_at']);
        });
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE odontograma_revisiones SET SCHEMA clinica');
            DB::unprepared("CREATE FUNCTION clinica.proteger_revision_dental() RETURNS trigger LANGUAGE plpgsql AS \$\$
                BEGIN RAISE EXCEPTION 'Las revisiones dentales son inmutables'; END; \$\$;
                CREATE TRIGGER revision_dental_inmutable BEFORE DELETE OR UPDATE OF id, created_at, datos, cambios, piezas, cambios_generales, evaluada_en, origen, profesional_nombre, paciente_id, cita_id, solicitud_id, revision_anterior
                ON clinica.odontograma_revisiones FOR EACH ROW EXECUTE FUNCTION clinica.proteger_revision_dental();");
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('odontograma_revisiones');
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('DROP FUNCTION IF EXISTS clinica.proteger_revision_dental()');
        }
    }
};
