<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasColumn('Image', 'aiHints')) {
            Schema::table('Image', function (Blueprint $table) {
                $table->json('aiHints')->nullable()->after('tags');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('Image', 'aiHints')) {
            Schema::table('Image', function (Blueprint $table) {
                $table->dropColumn('aiHints');
            });
        }
    }
};
