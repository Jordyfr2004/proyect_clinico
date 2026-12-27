<?php

namespace App\Http\Controllers\Api\Clinica;

use App\Http\Controllers\Controller;
use App\Models\OdontogramaRevision;
use App\Models\Paciente;
use App\Services\OdontogramaService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DentalEvaluationController extends Controller
{
    public function index(Request $request, string $pacienteId): JsonResponse
    {
        Paciente::findOrFail($pacienteId);
        $request->validate(['page' => ['nullable', 'integer', 'min:1'], 'pieza' => ['nullable', 'regex:/^[1-8][1-8]$/']]);
        $query = OdontogramaRevision::where('paciente_id', $pacienteId)->cronologico();
        if ($request->filled('pieza')) {
            $query->whereJsonContains('piezas', $request->input('pieza'));
        }

        return response()->json($query->paginate(20, ['id', 'paciente_id', 'profesional_nombre', 'evaluada_en', 'origen', 'cita_id', 'cambios', 'secuencia', 'orden_documentado']));
    }

    public function show(string $pacienteId, string $revisionId): JsonResponse
    {
        return response()->json(['data' => OdontogramaRevision::where('paciente_id', $pacienteId)->findOrFail($revisionId)]);
    }

    public function store(Request $request, string $pacienteId, OdontogramaService $service): JsonResponse
    {
        $data = $request->validate([
            'revision_base' => ['required', 'string', 'max:40'], 'solicitud_id' => ['required', 'uuid'], 'cita_id' => ['nullable', 'uuid'],
            'datos' => ['required', 'array'], 'datos.dental_v2' => ['required', 'array'],
            'datos.dental_v2.dentition' => ['required', 'in:permanente,temporal,mixta'],
            'datos.dental_v2.note' => ['nullable', 'string', 'max:5000'],
            'datos.dental_v2.teeth' => ['present', 'array', 'max:52'],
            'datos.dental_v2.teeth.*.note' => ['nullable', 'string', 'max:2000'],
            'datos.dental_v2.teeth.*.findings' => ['present', 'array', 'max:100'],
            'datos.dental_v2.teeth.*.findings.*.id' => ['required', 'uuid', 'distinct'],
            'datos.dental_v2.teeth.*.findings.*.condition' => ['required', 'in:sano,caries,restauracion,ausente,fractura,sellante,corona,protesis,implante,endodoncia,extraccion,pendiente'],
            'datos.dental_v2.teeth.*.findings.*.category' => ['required', 'in:hallazgo,existente,propuesto'],
            'datos.dental_v2.teeth.*.findings.*.surface' => ['required', 'in:pieza,mesial,distal,vestibular,palatina,lingual,oclusal,incisal'],
        ]);
        $data['datos'] = $request->input('datos');
        foreach ($data['datos']['dental_v2']['teeth'] as $piece => $tooth) {
            $q = intdiv((int) $piece, 10);
            $n = (int) $piece % 10;
            abort_if(! preg_match('/^[1-8][1-8]$/', (string) $piece) || $n > ($q <= 4 ? 8 : 5), 422, 'La pieza FDI no es válida.');
            $seen = [];
            $scopes = [];
            foreach ($tooth['findings'] as $finding) {
                abort_if(($finding['surface'] === 'incisal' && $n > 3) || ($finding['surface'] === 'oclusal' && $n <= 3)
                    || ($finding['surface'] === 'palatina' && ! in_array($q, [1, 2, 5, 6]))
                    || ($finding['surface'] === 'lingual' && ! in_array($q, [3, 4, 7, 8])), 422, 'La superficie no corresponde a la pieza.');
                abort_if(in_array($finding['condition'], ['ausente', 'implante', 'protesis', 'extraccion', 'endodoncia', 'corona']) && $finding['surface'] !== 'pieza', 422, 'Esta condición corresponde a la pieza completa.');
                $scope = $finding['surface'].'-'.$finding['category'];
                foreach ($scopes[$scope] ?? [] as $existing) {
                    abort_if($existing !== $finding['condition'] && ($existing === 'sano' || $finding['condition'] === 'sano'), 422, 'Una superficie sana no puede tener otra condición en el mismo tipo de registro.');
                }
                $scopes[$scope][] = $finding['condition'];
                $key = $finding['surface'].'-'.$finding['category'].'-'.$finding['condition'];
                abort_if(isset($seen[$key]), 422, 'El hallazgo está duplicado.');
                $seen[$key] = true;
            }
        }
        $chart = $service->guardar($pacienteId, ['datos' => $data['datos']], $request->user(), $data['revision_base'], $data['solicitud_id'], $data['cita_id'] ?? null);
        abort_if(! $chart, 404, 'Paciente no encontrado.');

        return response()->json(['message' => 'Evaluación confirmada.', 'data' => $chart]);
    }
}
