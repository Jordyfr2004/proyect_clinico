<?php

namespace Tests\Feature;

use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Route;
use League\Flysystem\UnableToCheckExistence;
use PDOException;
use Tests\TestCase;

class ResilienciaTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        config(['app.instancia' => 'backend-prueba']);
    }

    public function test_health_reports_laravel_even_when_database_is_unavailable(): void
    {
        config([
            'database.default' => 'pgsql',
            'database.connections.pgsql.host' => '127.0.0.1',
            'database.connections.pgsql.port' => 1,
        ]);

        $this->getJson('/api/health')
            ->assertOk()
            ->assertHeader('X-Backend-Instance', 'backend-prueba')
            ->assertJsonPath('status', 'ok')
            ->assertJsonPath('estado', 'ok')
            ->assertJsonPath('instancia', 'backend-prueba')
            ->assertJsonPath('instance_id', 'backend-prueba');
    }

    public function test_ready_returns_503_with_only_public_status_when_postgres_is_unavailable(): void
    {
        config(['database.connections.pgsql.host' => '127.0.0.1', 'database.connections.pgsql.port' => 1]);

        $this->getJson('/api/ready', ['X-Correlation-ID' => 'prueba-ready-01'])
            ->assertServiceUnavailable()
            ->assertHeader('X-Correlation-ID', 'prueba-ready-01')
            ->assertExactJson(['status' => 'unavailable']);
    }

    public function test_correlation_id_is_propagated_and_http_log_uses_only_safe_fields(): void
    {
        Event::fake([MessageLogged::class]);
        Route::get('/api/_prueba/{codigo}', fn () => abort(403));

        $this->getJson('/api/_prueba/segmento-privado?token=consulta-privada', [
            'X-Correlation-ID' => 'prueba-registro-01',
            'Authorization' => 'Bearer cabecera-privada',
        ])->assertForbidden()->assertHeader('X-Correlation-ID', 'prueba-registro-01');

        Event::assertDispatched(MessageLogged::class, function (MessageLogged $log) {
            $campos = $log->context;

            $this->assertSame('http_request', $log->message);
            $this->assertSame(['correlation_id', 'method', 'route', 'status', 'duration_ms'], array_keys($campos));
            $this->assertSame('prueba-registro-01', $campos['correlation_id']);
            $this->assertSame('GET', $campos['method']);
            $this->assertSame('/api/_prueba/{codigo}', $campos['route']);
            $this->assertSame(403, $campos['status']);
            $this->assertGreaterThanOrEqual(0, $campos['duration_ms']);

            return true;
        });
    }

    public function test_correlation_id_is_generated_if_missing_or_invalid(): void
    {
        foreach ([[], ['X-Correlation-ID' => 'id inválido!']] as $headers) {
            $response = $this->getJson('/api/health', $headers)->assertOk();

            $this->assertMatchesRegularExpression('/^[0-9a-f-]{36}$/', (string) $response->headers->get('X-Correlation-ID'));
        }
    }

    public function test_request_id_is_propagated_or_generated(): void
    {
        $this->getJson('/api/health', ['X-Request-ID' => 'abc12345-nginx'])
            ->assertHeader('X-Request-ID', 'abc12345-nginx');

        $generado = $this->getJson('/api/health', ['X-Request-ID' => 'no válido!'])
            ->headers->get('X-Request-ID');

        $this->assertMatchesRegularExpression('/^[0-9a-f-]{36}$/', $generado);
    }

    public function test_database_connection_errors_return_controlled_503(): void
    {
        Route::get('/api/_prueba/bd-caida', function () {
            $pdo = new PDOException('SQLSTATE[08006] [7] could not connect to server');
            // pdo_pgsql usa el SQLSTATE como código; el constructor solo acepta enteros.
            (new \ReflectionProperty(PDOException::class, 'code'))->setValue($pdo, '08006');

            throw new QueryException('pgsql', 'select 1', [], $pdo);
        });

        // Así llega realmente cuando PostgreSQL está apagado: código del driver y SQLSTATE en el mensaje.
        Route::get('/api/_prueba/bd-apagada', function () {
            $pdo = new PDOException('SQLSTATE[08006] [7] connection to server at "127.0.0.1", port 5432 failed: Connection refused', 7);

            throw new QueryException('pgsql', 'select * from personal_access_tokens', [], $pdo);
        });

        $this->getJson('/api/_prueba/bd-apagada')->assertStatus(503);

        $this->getJson('/api/_prueba/bd-caida')
            ->assertStatus(503)
            ->assertHeader('Retry-After', '30')
            ->assertJsonPath('message', 'La base de datos no está disponible en este momento. Intenta nuevamente en unos minutos.');
    }

    public function test_file_server_errors_return_controlled_503(): void
    {
        Route::get('/api/_prueba/ftp-caido', function () {
            throw UnableToCheckExistence::forLocation('clinica/foto.png');
        });

        $this->getJson('/api/_prueba/ftp-caido')
            ->assertStatus(503)
            ->assertJsonPath('message', 'El servidor de archivos no está disponible en este momento. Intenta nuevamente en unos minutos.');
    }

    public function test_client_ip_comes_from_trusted_balancer_only(): void
    {
        Route::get('/api/_prueba/ip', fn (Request $request) => ['ip' => $request->ip()]);
        config(['trustedproxy.proxies' => ['192.0.2.10']]);

        $this->withServerVariables(['REMOTE_ADDR' => '192.0.2.10'])
            ->getJson('/api/_prueba/ip', ['X-Forwarded-For' => '198.51.100.7'])
            ->assertJsonPath('ip', '198.51.100.7');

        $this->withServerVariables(['REMOTE_ADDR' => '192.0.2.99'])
            ->getJson('/api/_prueba/ip', ['X-Forwarded-For' => '198.51.100.7'])
            ->assertJsonPath('ip', '192.0.2.99');
    }
}
