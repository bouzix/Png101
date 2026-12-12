<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasColumn('Image', 'publishedAt')) {
            Schema::table('Image', function (Blueprint $table) {
                $table->timestamp('publishedAt')->nullable()->after('status');
                $table->index('publishedAt', 'idx_image_published_at');
            });

            // Backfill existing published images using their last update (or creation) timestamp
            DB::statement("UPDATE `Image` SET `publishedAt` = COALESCE(`updatedAt`, `createdAt`) WHERE `status` = 'published' AND `publishedAt` IS NULL");
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('Image', 'publishedAt')) {
            Schema::table('Image', function (Blueprint $table) {
                $table->dropIndex('idx_image_published_at');
                $table->dropColumn('publishedAt');
            });
        }
    }
};
