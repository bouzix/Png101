<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('ApiKey')) {
            Schema::table('ApiKey', function (Blueprint $table) {
                if (!Schema::hasColumn('ApiKey', 'visibility')) {
                    $table->string('visibility', 20)->default('all')->after('isActive');
                }
                if (!Schema::hasColumn('ApiKey', 'allowedMemberIds')) {
                    $table->json('allowedMemberIds')->nullable()->after('visibility');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('ApiKey')) {
            Schema::table('ApiKey', function (Blueprint $table) {
                if (Schema::hasColumn('ApiKey', 'allowedMemberIds')) {
                    $table->dropColumn('allowedMemberIds');
                }
                if (Schema::hasColumn('ApiKey', 'visibility')) {
                    $table->dropColumn('visibility');
                }
            });
        }
    }
};
