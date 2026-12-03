<?php

namespace Tests\Feature;

use App\Events\SolicitudCreada;
use App\Models\Solicitud;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Str;
use Monolog\Handler\NullHandler;
use Tests\TestCase;

class SolicitudCreadaTest extends TestCase
{
    private array $eventos = [];

    private array $reacciones = [];

    protected function setUp(): void
    {
        parent::setUp();

        // Verificar que las pruebas utilicen SQLite en memoria.
        $this->assertSame('sqlite', DB::getDriverName());
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());

        // Ejecutar solamente la migracion de esta practica.
        (require database_path(
            'migrations/2026_12_02_221925_create_solicitudes_table.php'
        ))->up();

        // Evitar modificar los registros reales del laboratorio.
        config([
            'logging.default' => 'solicitudes_test',
            'logging.channels.solicitudes_test' => [
                'driver' => 'monolog',
                'handler' => NullHandler::class,
            ],
        ]);

        // Capturar los eventos reales publicados.
        Event::listen(
            SolicitudCreada::class,
            function (SolicitudCreada $evento): void {
                $this->eventos[] = $evento;
            }
        );

        // Capturar las reacciones reales de los consumidores.
        Event::listen(
            MessageLogged::class,
            function (MessageLogged $registro): void {
                if (in_array($registro->message, [
                    'solicitud.auditoria',
                    'solicitud.notificacion',
                ], true)) {
                    $this->reacciones[] = [
                        'mensaje' => $registro->message,
                        'datos' => $registro->context,
                    ];
                }
            }
        );
    }

    public function test_crear_solicitud_genera_dos_reacciones(): void
    {
        $respuesta = $this->postJson('/api/solicitudes', [
            'asunto' => 'Solicitud de materiales',
        ]);

        $respuesta->assertCreated()
            ->assertJsonStructure([
                'message',
                'data' => [
                    'solicitud_id',
                    'asunto',
                    'fecha',
                    'correlation_id',
                ],
            ]);

        $datos = $respuesta->json('data');

        $this->assertTrue(Str::isUuid($datos['correlation_id']));

        $this->assertDatabaseHas('solicitudes', [
            'id' => $datos['solicitud_id'],
            'asunto' => 'Solicitud de materiales',
            'correlation_id' => $datos['correlation_id'],
        ]);

        $this->assertCount(1, $this->eventos);
        $this->assertCount(2, $this->reacciones);

        $this->assertSame(
            $datos['correlation_id'],
            $this->eventos[0]->correlation_id
        );

        $this->assertSame(
            'solicitud.auditoria',
            $this->reacciones[0]['mensaje']
        );

        $this->assertSame(
            'solicitud.notificacion',
            $this->reacciones[1]['mensaje']
        );

        $this->assertTrue(
            $this->reacciones[0]['datos']['solicitud_persistida']
        );

        $this->assertSame(
            0,
            $this->reacciones[0]['datos']['nivel_transaccion']
        );

        $this->assertSame(
            'simulada',
            $this->reacciones[1]['datos']['estado']
        );

        foreach ($this->reacciones as $reaccion) {
            $this->assertSame(
                $datos['correlation_id'],
                $reaccion['datos']['correlation_id']
            );
        }
    }

    public function test_dos_solicitudes_tienen_correlaciones_distintas(): void
    {
        $primera = $this->postJson('/api/solicitudes', [
            'asunto' => 'Solicitud de materiales',
        ])->assertCreated()->json('data');

        $segunda = $this->postJson('/api/solicitudes', [
            'asunto' => 'Solicitud de mantenimiento',
        ])->assertCreated()->json('data');

        $this->assertNotSame(
            $primera['correlation_id'],
            $segunda['correlation_id']
        );

        $this->assertNotSame(
            $primera['solicitud_id'],
            $segunda['solicitud_id']
        );

        $this->assertDatabaseCount('solicitudes', 2);
        $this->assertCount(2, $this->eventos);
        $this->assertCount(4, $this->reacciones);

        foreach ([$primera, $segunda] as $solicitud) {
            $reacciones = array_values(array_filter(
                $this->reacciones,
                fn ($reaccion) =>
                    $reaccion['datos']['correlation_id']
                    === $solicitud['correlation_id']
            ));

            $this->assertCount(2, $reacciones);

            $this->assertSame(
                ['solicitud.auditoria', 'solicitud.notificacion'],
                array_column($reacciones, 'mensaje')
            );

            foreach ($reacciones as $reaccion) {
                $this->assertSame(
                    $solicitud['solicitud_id'],
                    $reaccion['datos']['solicitud_id']
                );
            }
        }
    }

    public function test_solicitud_invalida_no_publica_eventos(): void
    {
        $this->postJson('/api/solicitudes', [
            'asunto' => '',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('asunto');

        $this->assertDatabaseCount('solicitudes', 0);
        $this->assertCount(0, $this->eventos);
        $this->assertCount(0, $this->reacciones);
    }

    public function test_evento_se_publica_despues_del_commit(): void
    {
        DB::beginTransaction();

        try {
            $respuesta = $this->postJson('/api/solicitudes', [
                'asunto' => 'Comprobacion del commit',
            ]);

            $respuesta->assertCreated();

            // Existe dentro de la transaccion, pero aun no se publica.
            $this->assertSame(1, Solicitud::count());
            $this->assertCount(0, $this->eventos);
            $this->assertCount(0, $this->reacciones);

            DB::commit();

            // Despues del commit se ejecutan ambos consumidores.
            $this->assertDatabaseCount('solicitudes', 1);
            $this->assertCount(1, $this->eventos);
            $this->assertCount(2, $this->reacciones);

            $this->assertTrue(
                $this->reacciones[0]['datos']['solicitud_persistida']
            );

            $this->assertSame(
                0,
                $this->reacciones[0]['datos']['nivel_transaccion']
            );
        } finally {
            if (DB::transactionLevel() > 0) {
                DB::rollBack();
            }
        }
    }

    public function test_rollback_no_publica_eventos_ni_reacciones(): void
    {
        DB::beginTransaction();

        try {
            $this->postJson('/api/solicitudes', [
                'asunto' => 'Solicitud para prueba de rollback',
            ])->assertCreated();

            $this->assertSame(1, Solicitud::count());
            $this->assertCount(0, $this->eventos);
            $this->assertCount(0, $this->reacciones);
        } finally {
            DB::rollBack();
        }

        $this->assertDatabaseCount('solicitudes', 0);
        $this->assertCount(0, $this->eventos);
        $this->assertCount(0, $this->reacciones);
    }
}