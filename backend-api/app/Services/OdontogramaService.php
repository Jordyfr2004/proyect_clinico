<?php

namespace App\Services;

use App\Models\Odontograma;
use App\Models\Paciente;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

class OdontogramaService
{
    public function obtenerPorPaciente(
        string $pacienteId
    ): array {
        $paciente = Paciente::find($pacienteId);

        if (!$paciente) {
            return [
                'paciente' => null,
                'odontograma' => null,
            ];
        }

        $odontograma = Odontograma::where(
            'paciente_id',
            $pacienteId
        )->with('actualizadoPor:id,name')->first();

        return [
            'paciente' => $paciente,
            'odontograma' => $odontograma,
        ];
    }

    public function guardar(
        string $pacienteId,
        array $datos,
        User $user,
        ?string $revision = null
    ): ?Odontograma {
        return DB::transaction(function () use ($pacienteId, $datos, $user, $revision) {
            $paciente = Paciente::lockForUpdate()->find($pacienteId);

            if (!$paciente) {
                return null;
            }

            $odontogramaExistente = Odontograma::where(
                'paciente_id',
                $pacienteId
            )->first();
            $this->verificarRevision($odontogramaExistente, $revision);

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

            if (!$paciente) {
                return 'paciente_no_encontrado';
            }

            $odontograma = Odontograma::where(
                'paciente_id',
                $pacienteId
            )->first();

            $this->verificarRevision($odontograma, $revision);

            if (!$odontograma) {
                return 'odontograma_no_encontrado';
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
