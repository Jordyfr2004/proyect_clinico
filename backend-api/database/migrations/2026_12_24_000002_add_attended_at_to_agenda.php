<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('agenda', function (Blueprint $table): void {
            $table->timestampTz('atendida_en')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('agenda', function (Blueprint $table): void {
            $table->dropColumn('atendida_en');
        });
    }
};
