<?php

namespace App\Models;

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
        return ['datos' => 'array', 'cambios' => 'array', 'piezas' => 'array', 'cambios_generales' => 'array', 'evaluada_en' => 'immutable_datetime', 'created_at' => 'immutable_datetime'];
    }

    protected static function booted(): void
    {
        static::updating(fn () => throw new LogicException('Una corrección requiere una revisión nueva.'));
        static::deleting(fn () => throw new LogicException('Las revisiones clínicas no pueden eliminarse.'));
    }
}
