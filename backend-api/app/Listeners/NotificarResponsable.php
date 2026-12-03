<?php

namespace App\Listeners;

use App\Events\SolicitudCreada;
use Illuminate\Support\Facades\Log;

class NotificarResponsable
{
    public function handle(SolicitudCreada $evento): void
    {
        Log::info('solicitud.notificacion', [
            'consumidor' => 'NotificarResponsable',
            'solicitud_id' => $evento->solicitud_id,
            'fecha' => $evento->fecha,
            'correlation_id' => $evento->correlation_id,
            'destinatario' => 'Responsable del consultorio',
            'mensaje' => 'Se ha registrado una nueva solicitud.',
            'estado' => 'simulada',
        ]);
    }
}