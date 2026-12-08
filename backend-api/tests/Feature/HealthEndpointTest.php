<?php

namespace Tests\Feature;

use Tests\TestCase;

/**
 * Contrato de GET /api/health, que usan el balanceador y el pipeline de CI
 * (práctica 4.2 IS-803, Grupo 04).
 */
class HealthEndpointTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        // En CI no hay servidor FTP: el control de archivos queda "no_configurado".
        config(['app.instancia' => 'ci', 'filesystems.disks.ftp.host' => null]);
    }

    public function test_health_endpoint_returns_ok_json(): void
    {
        $this->getJson('/api/health')
            ->assertStatus(200)
            ->assertHeader('Content-Type', 'application/json')
            ->assertJsonStructure([
                'estado',
                'instancia',
                'fecha',
                'servicios' => ['base_datos' => ['estado'], 'archivos' => ['estado']],
            ])
            ->assertJsonPath('estado', 'ok')
            ->assertJsonPath('servicios.base_datos.estado', 'ok');
    }
}
