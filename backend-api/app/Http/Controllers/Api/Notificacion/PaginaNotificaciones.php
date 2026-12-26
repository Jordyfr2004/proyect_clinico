<?php

namespace App\Http\Controllers\Api\Notificacion;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Listado paginado de notificaciones, común a la clínica y al paciente.
 *
 * GET ?page=1&per_page=20&estado=todas|no_leidas
 * Responde la página de Laravel (data, current_page, last_page, per_page,
 * total, next_page_url, prev_page_url…) más `no_leidas`, el total sin leer
 * del destinatario (no solo de la página). Los clientes anteriores, que
 * solo leían `data` y `no_leidas`, siguen funcionando.
 */
trait PaginaNotificaciones
{
    private function listarPaginado(Request $request, Builder $consulta, int $noLeidas): JsonResponse
    {
        $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
            'estado' => ['nullable', 'in:todas,no_leidas'],
        ], [
            'page.integer' => 'La página debe ser un número entero.',
            'page.min' => 'La página debe ser 1 o mayor.',
            'per_page.integer' => 'La cantidad por página debe ser un número entero.',
            'per_page.min' => 'La cantidad por página debe ser al menos 1.',
            'per_page.max' => 'La cantidad por página no puede superar 100.',
            'estado.in' => 'El estado debe ser «todas» o «no_leidas».',
        ]);

        if ($request->query('estado') === 'no_leidas') {
            $consulta->whereNull('leida_en');
        }

        // Orden estable: con la misma hora de creación, el id desempata y una página no repite filas de otra.
        $pagina = $consulta
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($this->porPagina($request))
            ->withQueryString();

        return response()->json([
            ...$pagina->toArray(),
            'no_leidas' => $noLeidas,
        ]);
    }

    private function respuestaTodasLeidas(int $actualizadas): JsonResponse
    {
        return response()->json([
            'message' => $actualizadas === 0
                ? 'No había notificaciones sin leer.'
                : ($actualizadas === 1
                    ? 'Se marcó 1 notificación como leída.'
                    : "Se marcaron {$actualizadas} notificaciones como leídas."),
            'actualizadas' => $actualizadas,
            'no_leidas' => 0,
        ]);
    }
}
