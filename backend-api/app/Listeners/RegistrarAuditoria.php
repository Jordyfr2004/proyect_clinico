<?php

namespace App\Listeners;

use App\Events\SolicitudCreada;
use App\Models\Solicitud;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class RegistrarAuditoria
{
    public function handle(SolicitudCreada $evento): void
    {
        $persistida = Solicitud::whereKey($evento->solicitud_id)
            ->where('correlation_id', $evento->correlation_id)
            ->exists();

        Log::info('solicitud.auditoria', [
            'consumidor' => 'RegistrarAuditoria',
            'solicitud_id' => $evento->solicitud_id,
            'fecha' => $evento->fecha,
            'correlation_id' => $evento->correlation_id,
            'solicitud_persistida' => $persistida,
            'nivel_transaccion' => DB::transactionLevel(),
            'accion' => 'Creacion de solicitud',
        ]);
    }
}