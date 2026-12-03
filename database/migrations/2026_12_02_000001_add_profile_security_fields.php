<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('TeamMember')) {
            Schema::table('TeamMember', function (Blueprint $table) {
                if (!Schema::hasColumn('TeamMember', 'avatarPath')) {
                    $table->string('avatarPath')->nullable()->after('email');
                }
                if (!Schema::hasColumn('TeamMember', 'twoFactorEnabled')) {
                    $table->boolean('twoFactorEnabled')->default(false)->after('isActive');
                }
                if (!Schema::hasColumn('TeamMember', 'twoFactorSecret')) {
                    $table->text('twoFactorSecret')->nullable()->after('twoFactorEnabled');
                }
                if (!Schema::hasColumn('TeamMember', 'twoFactorRecoveryCodes')) {
                    $table->text('twoFactorRecoveryCodes')->nullable()->after('twoFactorSecret');
                }
                if (!Schema::hasColumn('TeamMember', 'emailOtpEnabled')) {
                    $table->boolean('emailOtpEnabled')->default(false)->after('twoFactorRecoveryCodes');
                }
                if (!Schema::hasColumn('TeamMember', 'sessionVersion')) {
                    $table->unsignedInteger('sessionVersion')->default(1)->after('emailOtpEnabled');
                }
                if (!Schema::hasColumn('TeamMember', 'lastLoginIp')) {
                    $table->string('lastLoginIp', 64)->nullable()->after('lastLoginAt');
                }
            });
        }

        if (!Schema::hasTable('UserPasskey')) {
            Schema::create('UserPasskey', function (Blueprint $table) {
                $table->string('id', 36)->primary();
                $table->string('userRole', 32)->index();
                $table->string('teamMemberId', 36)->nullable()->index();
                $table->string('name', 120);
                $table->string('credentialId', 512)->unique();
                $table->text('credentialPublicKey');
                $table->string('aaguid', 64)->nullable();
                $table->unsignedBigInteger('signatureCounter')->default(0);
                $table->text('transports')->nullable();
                $table->timestamp('lastUsedAt')->nullable();
                $table->timestamp('createdAt')->nullable();
                $table->timestamp('updatedAt')->nullable();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('UserPasskey');

        if (Schema::hasTable('TeamMember')) {
            Schema::table('TeamMember', function (Blueprint $table) {
                $cols = [
                    'avatarPath',
                    'twoFactorEnabled',
                    'twoFactorSecret',
                    'twoFactorRecoveryCodes',
                    'emailOtpEnabled',
                    'sessionVersion',
                    'lastLoginIp',
                ];
                foreach ($cols as $col) {
                    if (Schema::hasColumn('TeamMember', $col)) {
                        $table->dropColumn($col);
                    }
                }
            });
        }
    }
};
