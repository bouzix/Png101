<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('ImageView') && !Schema::hasColumn('ImageView', 'isBot')) {
            Schema::table('ImageView', function (Blueprint $table) {
                $table->boolean('isBot')->default(false)->after('device');
                $table->index('isBot', 'idx_imageview_is_bot');
            });
        }

        if (Schema::hasTable('Download') && !Schema::hasColumn('Download', 'isBot')) {
            Schema::table('Download', function (Blueprint $table) {
                $table->boolean('isBot')->default(false)->after('resolution');
                $table->index('isBot', 'idx_download_is_bot');
            });
        }

        if (Schema::hasTable('SearchLog') && !Schema::hasColumn('SearchLog', 'isBot')) {
            Schema::table('SearchLog', function (Blueprint $table) {
                $table->boolean('isBot')->default(false)->after('resultsCount');
                $table->index('isBot', 'idx_searchlog_is_bot');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('ImageView') && Schema::hasColumn('ImageView', 'isBot')) {
            Schema::table('ImageView', function (Blueprint $table) {
                $table->dropIndex('idx_imageview_is_bot');
                $table->dropColumn('isBot');
            });
        }

        if (Schema::hasTable('Download') && Schema::hasColumn('Download', 'isBot')) {
            Schema::table('Download', function (Blueprint $table) {
                $table->dropIndex('idx_download_is_bot');
                $table->dropColumn('isBot');
            });
        }

        if (Schema::hasTable('SearchLog') && Schema::hasColumn('SearchLog', 'isBot')) {
            Schema::table('SearchLog', function (Blueprint $table) {
                $table->dropIndex('idx_searchlog_is_bot');
                $table->dropColumn('isBot');
            });
        }
    }
};
