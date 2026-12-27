<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use LogicException;

class OdontogramaRevision extends Model
{
    protected $table = 'odontograma_revisiones';

    public $incrementing = false;

    protected $keyType = 'string';

    public $timestamps = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return ['secuencia' => 'integer', 'orden_documentado' => 'boolean', 'datos' => 'array', 'cambios' => 'array', 'piezas' => 'array', 'cambios_generales' => 'array', 'evaluada_en' => 'immutable_datetime', 'created_at' => 'immutable_datetime'];
    }

    public function scopeCronologico(Builder $query): void
    {
        $query->orderByRaw('CASE WHEN evaluada_en IS NULL THEN 1 ELSE 0 END')
            ->orderByDesc('evaluada_en')->orderByDesc('secuencia');
    }

    protected static function booted(): void
    {
        static::updating(fn () => throw new LogicException('Una corrección requiere una revisión nueva.'));
        static::deleting(fn () => throw new LogicException('Las revisiones clínicas no pueden eliminarse.'));
    }
}
