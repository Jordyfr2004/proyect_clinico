<?php

namespace App\Http\Controllers\Api\Solicitud;

use App\Events\SolicitudCreada;
use App\Http\Controllers\Controller;
use App\Models\Solicitud;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class SolicitudController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'asunto' => ['required', 'string', 'max:255'],
        ]);

        $solicitud = DB::transaction(function () use ($datos) {
            // Guardar la solicitud en la base de datos.
            $solicitud = Solicitud::create([
                'asunto' => $datos['asunto'],
                'correlation_id' => (string) Str::uuid(),
            ]);

            // El evento se publica al confirmar la transaccion.
            SolicitudCreada::dispatch(
                $solicitud->id,
                $solicitud->created_at->toIso8601String(),
                $solicitud->correlation_id,
            );

            return $solicitud;
        });

        return response()->json([
            'message' => 'Solicitud creada correctamente.',
            'data' => [
                'solicitud_id' => $solicitud->id,
                'asunto' => $solicitud->asunto,
                'fecha' => $solicitud->created_at->toIso8601String(),
                'correlation_id' => $solicitud->correlation_id,
            ],
        ], 201);
    }
}