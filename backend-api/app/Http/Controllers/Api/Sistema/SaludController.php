<?php

namespace App\Http\Controllers\Api\Sistema;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use PDOException;

class SaludController extends Controller
{
    public function __invoke(): JsonResponse
    {
        return response()->json([
            'status' => 'ok',
            'estado' => 'ok',
            'instance_id' => config('app.instancia'),
            'instancia' => config('app.instancia'),
            'fecha' => now()->toIso8601String(),
        ])->header('Cache-Control', 'no-store');
    }

    public function ready(): JsonResponse
    {
        try {
            DB::connection('pgsql')->selectFromWriteConnection('SELECT 1');
        } catch (PDOException) {
            return response()->json(['status' => 'unavailable'], 503)
                ->header('Cache-Control', 'no-store');
        }

        return response()->json(['status' => 'ready'])->header('Cache-Control', 'no-store');
    }
}
