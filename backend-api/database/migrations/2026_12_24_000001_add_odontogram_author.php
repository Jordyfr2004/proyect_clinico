<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('odontogramas', function (Blueprint $table): void {
            $table->uuid('revision')->nullable();
            $table->foreignUuid('actualizado_por_id')->nullable()->constrained('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('odontogramas', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('actualizado_por_id');
            $table->dropColumn('revision');
        });
    }
};
