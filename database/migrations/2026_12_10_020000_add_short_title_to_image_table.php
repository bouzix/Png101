<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasColumn('Image', 'shortTitle')) {
            Schema::table('Image', function (Blueprint $table) {
                $table->string('shortTitle', 160)->nullable()->after('name');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('Image', 'shortTitle')) {
            Schema::table('Image', function (Blueprint $table) {
                $table->dropColumn('shortTitle');
            });
        }
    }
};
