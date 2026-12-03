<?php

namespace App\Models;

use App\Models\Concerns\UsesUuid;
use Illuminate\Database\Eloquent\Model;

class UserPasskey extends Model
{
    use UsesUuid;

    protected $table = 'UserPasskey';
    public $incrementing = false;
    protected $keyType = 'string';
    const CREATED_AT = 'createdAt';
    const UPDATED_AT = 'updatedAt';

    protected $fillable = [
        'id',
        'userRole',
        'teamMemberId',
        'name',
        'credentialId',
        'credentialPublicKey',
        'aaguid',
        'signatureCounter',
        'transports',
        'lastUsedAt',
    ];

    protected $casts = [
        'signatureCounter' => 'integer',
        'transports' => 'array',
        'lastUsedAt' => 'datetime',
    ];
}
