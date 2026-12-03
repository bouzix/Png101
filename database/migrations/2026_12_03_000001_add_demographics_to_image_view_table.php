<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('ImageView')) {
            Schema::table('ImageView', function (Blueprint $table) {
                if (!Schema::hasColumn('ImageView', 'country')) {
                    $table->string('country', 16)->nullable()->index()->after('imageId');
                }
                if (!Schema::hasColumn('ImageView', 'countryName')) {
                    $table->string('countryName', 120)->nullable()->after('country');
                }
                if (!Schema::hasColumn('ImageView', 'device')) {
                    $table->string('device', 32)->nullable()->after('countryName');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('ImageView')) {
            Schema::table('ImageView', function (Blueprint $table) {
                foreach (['country', 'countryName', 'device'] as $col) {
                    if (Schema::hasColumn('ImageView', $col)) {
                        $table->dropColumn($col);
                    }
                }
            });
        }
    }
};
