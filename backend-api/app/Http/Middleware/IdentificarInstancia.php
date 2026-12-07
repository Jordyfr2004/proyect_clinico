<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Context;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class IdentificarInstancia
{
    /**
     * Marca cada petición con la instancia del backend que la atendió y un
     * identificador de petición, para seguirla en los logs de NGINX y Laravel.
     */
    public function handle(Request $request, Closure $next): Response
    {
        $inicio = hrtime(true);
        $instancia = (string) config('app.instancia');
        $requestId = $this->identificador($request->headers->get('X-Request-ID'));

        // Context agrega estos datos a cada línea de log de la petición.
        Context::add([
            'instancia' => $instancia,
            'request_id' => $requestId,
        ]);

        $esApi = $request->is('api', 'api/*');
        if ($esApi) {
            $correlationId = $this->identificador($request->headers->get('X-Correlation-ID'));
            Context::add('correlation_id', $correlationId);
        }

        $response = $next($request);

        $response->headers->set('X-Backend-Instance', $instancia);
        $response->headers->set('X-Request-ID', $requestId);

        if ($esApi) {
            $response->headers->set('X-Correlation-ID', $correlationId);

            Log::channel('solicitudes_http')->info('http_request', [
                'correlation_id' => $correlationId,
                'method' => $request->method(),
                'route' => '/'.($request->route()?->uri() ?? 'api/{sin-ruta}'),
                'status' => $response->getStatusCode(),
                'duration_ms' => round((hrtime(true) - $inicio) / 1_000_000, 3),
            ]);
        }

        return $response;
    }

    private function identificador(?string $valor): string
    {
        return $valor !== null && preg_match('/\A[A-Za-z0-9-]{8,64}\z/', $valor)
            ? $valor
            : (string) Str::uuid();
    }
}
