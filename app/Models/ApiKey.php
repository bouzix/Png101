<?php

namespace App\Models;

use App\Models\Concerns\UsesUuid;
use Illuminate\Database\Eloquent\Model;

class ApiKey extends Model
{
    use UsesUuid;

    protected $table = 'ApiKey';
    public $incrementing = false;
    protected $keyType = 'string';
    const CREATED_AT = 'createdAt';
    const UPDATED_AT = 'updatedAt';

    protected $fillable = ['id', 'name', 'key', 'modelVersion', 'isActive', 'visibility', 'allowedMemberIds'];

    protected $casts = [
        'isActive' => 'boolean',
        'allowedMemberIds' => 'array',
    ];

    public function isAccessibleBy(?array $session): bool
    {
        if (!$session || empty($session['authenticated'])) {
            return false;
        }
        if (($session['role'] ?? null) === 'super_admin') {
            return true;
        }
        $vis = $this->visibility ?: 'all';
        if ($vis === 'all') {
            return true;
        }
        if ($vis === 'admin_only') {
            return false;
        }
        if ($vis === 'specific') {
            $memberId = (string) ($session['id'] ?? '');
            if ($memberId === '') {
                return false;
            }
            $allowed = is_array($this->allowedMemberIds) ? $this->allowedMemberIds : [];
            return in_array($memberId, array_map('strval', $allowed), true);
        }
        return false;
    }
}

