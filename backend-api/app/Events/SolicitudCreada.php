<?php

namespace App\Events;

use Illuminate\Contracts\Events\ShouldDispatchAfterCommit;
use Illuminate\Foundation\Events\Dispatchable;

class SolicitudCreada implements ShouldDispatchAfterCommit
{
    use Dispatchable;

    public function __construct(
        public readonly int $solicitud_id,
        public readonly string $fecha,
        public readonly string $correlation_id,
    ) {}
}