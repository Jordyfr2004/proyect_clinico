<?php

namespace App\Services;

use App\Models\Odontograma;
use App\Models\OdontogramaRevision;
use App\Models\Paciente;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

class OdontogramaService
{
    public function obtenerPorPaciente(
        string $pacienteId
    ): array {
        $paciente = Paciente::find($pacienteId);

        if (! $paciente) {
            return [
                'paciente' => null,
                'odontograma' => null,
            ];
        }

        $odontograma = Odontograma::where(
            'paciente_id',
            $pacienteId
        )->with('actualizadoPor:id,name')->first();

        if ($odontograma) {
            $odontograma->setAttribute('revisiones', OdontogramaRevision::where('paciente_id', $pacienteId)->cronologico()->limit(20)->get(['id', 'profesional_nombre', 'evaluada_en', 'origen', 'secuencia', 'orden_documentado']));
            $odontograma->setAttribute('historial_total', OdontogramaRevision::where('paciente_id', $pacienteId)->count());
        }

        return [
            'paciente' => $paciente,
            'odontograma' => $odontograma,
        ];
    }

    public function guardar(
        string $pacienteId,
        array $datos,
        User $user,
        ?string $revision = null,
        ?string $solicitudId = null,
        ?string $citaId = null
    ): ?Odontograma {
        return DB::transaction(function () use ($pacienteId, $datos, $user, $revision, $solicitudId, $citaId) {
            $paciente = Paciente::lockForUpdate()->find($pacienteId);

            if (! $paciente) {
                return null;
            }

            $odontogramaExistente = Odontograma::where(
                'paciente_id',
                $pacienteId
            )->first();
            if ($solicitudId) {
                $previa = OdontogramaRevision::where('solicitud_id', $solicitudId)->first();
                if ($previa) {
                    if ($previa->paciente_id !== $pacienteId || $previa->profesional_id !== $user->id || $previa->datos != $datos['datos'] || $previa->cita_id !== $citaId || $odontogramaExistente?->revision !== $previa->id) {
                        throw new ConflictHttpException('La solicitud ya corresponde a otra evaluación o existe una revisión posterior.');
                    }

                    return $odontogramaExistente->load('actualizadoPor:id,name');
                }
            }
            if (isset($odontogramaExistente->datos['dental_v2']) && $revision === null) {
                throw new ConflictHttpException('Esta evaluación requiere indicar la revisión actual.');
            }
            $this->verificarRevision($odontogramaExistente, $revision);
            if ($citaId && ! DB::table('agenda')->where('id', $citaId)->where('paciente_id', $pacienteId)->where('tipo', 'cita_medica')->whereIn('estado', ['programada', 'completada'])->exists()) {
                throw ValidationException::withMessages(['cita_id' => 'La cita debe pertenecer al paciente y estar programada o atendida.']);
            }
            if (isset($odontogramaExistente->datos['dental_v2']) && array_is_list($datos['datos'])) {
                throw new ConflictHttpException('El formato anterior no puede reemplazar esta evaluación.');
            }
            if ($odontogramaExistente && ! array_is_list($odontogramaExistente->datos) && ! array_is_list($datos['datos'])) {
                $datos['datos'] = array_replace($odontogramaExistente->datos, $datos['datos']);
            }
            $anterior = $odontogramaExistente?->datos ?? [];
            $revisionAnterior = $odontogramaExistente?->revision;
            if ($odontogramaExistente && ! OdontogramaRevision::where('paciente_id', $pacienteId)->exists()) {
                $baseId = $revisionAnterior ?? (string) Str::uuid();
                OdontogramaRevision::create([
                    'secuencia' => ((int) OdontogramaRevision::where('paciente_id', $pacienteId)->max('secuencia')) + 1, 'orden_documentado' => true,
                    'id' => $baseId, 'paciente_id' => $pacienteId,
                    'profesional_id' => $odontogramaExistente->actualizado_por_id,
                    'profesional_nombre' => $odontogramaExistente->actualizadoPor?->name,
                    'origen' => 'registro_anterior', 'datos' => $anterior, 'cambios' => [], 'piezas' => array_map('strval', array_keys($anterior['dental_v2']['teeth'] ?? $anterior['frontend_web_v1']['teeth'] ?? [])),
                    'evaluada_en' => $odontogramaExistente->updated_at, 'created_at' => now(),
                ]);
                $revisionAnterior = $baseId;
            }

            $odontograma = Odontograma::updateOrCreate(
                [
                    'paciente_id' => $pacienteId,
                ],
                [
                    'datos' => $datos['datos'],
                    'actualizado_por_id' => $user->id,
                    'revision' => (string) Str::uuid(),
                ]
            );

            $cambios = [];
            $antes = $anterior['dental_v2']['teeth'] ?? $anterior['frontend_web_v1']['teeth'] ?? [];
            $despues = $datos['datos']['dental_v2']['teeth'] ?? $datos['datos']['frontend_web_v1']['teeth'] ?? [];
            foreach (array_unique([...array_keys($antes), ...array_keys($despues)]) as $pieza) {
                if (($antes[$pieza] ?? null) != ($despues[$pieza] ?? null)) {
                    $cambios[] = ['pieza' => (string) $pieza, 'antes' => $antes[$pieza] ?? null, 'despues' => $despues[$pieza] ?? null];
                }
            }
            $generales = [];
            foreach (['dentition', 'note'] as $campo) {
                $antesGeneral = $anterior['dental_v2'][$campo] ?? null;
                $despuesGeneral = $odontograma->datos['dental_v2'][$campo] ?? null;
                if ($antesGeneral !== $despuesGeneral) {
                    $generales[$campo] = ['antes' => $antesGeneral, 'despues' => $despuesGeneral];
                }
            }
            OdontogramaRevision::create([
                'secuencia' => ((int) OdontogramaRevision::where('paciente_id', $pacienteId)->max('secuencia')) + 1, 'orden_documentado' => true,
                'cambios_generales' => $generales,
                'id' => $odontograma->revision, 'paciente_id' => $pacienteId, 'profesional_id' => $user->id,
                'profesional_nombre' => $user->name, 'cita_id' => $citaId, 'solicitud_id' => $solicitudId,
                'revision_anterior' => $revisionAnterior, 'origen' => 'evaluacion_confirmada',
                'datos' => $odontograma->datos, 'cambios' => $cambios, 'piezas' => array_column($cambios, 'pieza'), 'evaluada_en' => now(), 'created_at' => now(),
            ]);
            if ($odontogramaExistente) {
                AuditoriaService::registrarAccion(
                    $user,
                    'odontograma',
                    'actualizar',
                    "Actualizaste el odontograma del paciente {$paciente->codigo_paciente}."
                );
            } else {
                AuditoriaService::registrarAccion(
                    $user,
                    'odontograma',
                    'crear',
                    "Registraste el odontograma del paciente {$paciente->codigo_paciente}."
                );
            }

            return $odontograma->load('actualizadoPor:id,name');
        });
    }

    public function eliminar(
        string $pacienteId,
        User $user,
        ?string $revision = null
    ): string {
        return DB::transaction(function () use ($pacienteId, $user, $revision) {
            $paciente = Paciente::lockForUpdate()->find($pacienteId);

            if (! $paciente) {
                return 'paciente_no_encontrado';
            }

            $odontograma = Odontograma::where(
                'paciente_id',
                $pacienteId
            )->first();

            if (isset($odontograma->datos['dental_v2'])) {
                throw new ConflictHttpException('Una evaluación confirmada se corrige mediante una revisión nueva.');
            }
            $this->verificarRevision($odontograma, $revision);

            if (! $odontograma) {
                return 'odontograma_no_encontrado';
            }

            if (! OdontogramaRevision::where('paciente_id', $pacienteId)->exists()) {
                OdontogramaRevision::create([
                    'secuencia' => ((int) OdontogramaRevision::where('paciente_id', $pacienteId)->max('secuencia')) + 1, 'orden_documentado' => true,
                    'id' => $odontograma->revision ?? (string) Str::uuid(), 'paciente_id' => $pacienteId,
                    'profesional_id' => $odontograma->actualizado_por_id, 'profesional_nombre' => $odontograma->actualizadoPor?->name,
                    'origen' => 'registro_anterior', 'datos' => $odontograma->datos, 'cambios' => [],
                    'piezas' => array_map('strval', array_keys($odontograma->datos['dental_v2']['teeth'] ?? $odontograma->datos['frontend_web_v1']['teeth'] ?? [])),
                    'evaluada_en' => $odontograma->updated_at, 'created_at' => now(),
                ]);
            }
            $odontograma->delete();

            AuditoriaService::registrarAccion(
                $user,
                'odontograma',
                'eliminar',
                "Eliminaste el odontograma del paciente {$paciente->codigo_paciente}."
            );

            return 'eliminado';
        });
    }

    private function verificarRevision(?Odontograma $odontograma, ?string $revision): void
    {
        if ($revision !== null && ($odontograma?->revision ?? ($odontograma ? 'anterior' : 'nuevo')) !== $revision) {
            throw new ConflictHttpException('El odontograma cambió desde que lo abriste. Consulta la versión actual.');
        }
    }
}
