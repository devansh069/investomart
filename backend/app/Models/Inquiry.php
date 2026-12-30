<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Inquiry extends Model
{
    use HasUuids;

    protected $table = 'im_inquiries';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['metadata' => 'array', 'contacted_at' => 'datetime'];
    }

    public static function linkPendingFor(Account $account): void
    {
        if (! $account->isProvider() || ! $account->is_active || ! $account->legacy_user_id || ! $account->phone_verified_at) {
            return;
        }

        // Require both the original uploader and current ownership to match.
        self::query()->whereNull('provider_account_id')
            ->where('listing_source', 'legacy_property')
            ->where('metadata->uploader', 'legacy:'.$account->legacy_user_id)
            ->whereIn('listing_id', fn ($query) => $query->select('pro_id')->from('property')
                ->where('userid', (string) $account->legacy_user_id)->where('is_delete', 0))
            ->update(['provider_account_id' => $account->id]);
    }

    public function provider(): BelongsTo
    {
        return $this->belongsTo(Account::class, 'provider_account_id');
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(Account::class, 'client_account_id');
    }
}
