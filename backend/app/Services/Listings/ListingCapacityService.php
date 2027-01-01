<?php

namespace App\Services\Listings;

use App\Models\Account;
use App\Models\Listing;
use App\Models\ProviderSubscription;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ListingCapacityService
{
    public const FREE = 10;

    public const TIERS = [20, 50, 100, 200];

    public function current(Account $provider): ?ProviderSubscription
    {
        return $provider->subscriptions()->where('status', 'active')
            ->where(fn ($query) => $query->whereNull('apple_environment')
                ->orWhere('apple_environment', config('apple.sandbox') ? 'Sandbox' : 'Production'))
            ->where('starts_at', '<=', now())->where('expires_at', '>', now())
            ->orderByDesc('additional_slots')->latest('expires_at')->first();
    }

    public function capacityFor(Account $provider): int
    {
        return $this->limit($this->current($provider));
    }

    private function limit(?ProviderSubscription $plan): int
    {
        $total = (int) Str::after($plan?->plan_code ?? '', 'premium_');

        return in_array($total, self::TIERS, true) ? $total : self::FREE;
    }

    public function approved(int $id): void
    {
        $user = DB::table('property')->where('pro_id', $id)->value('userid');
        if ($user && $account = Account::where('legacy_user_id', $user)->first()) {
            $this->rebalance($account);
        }
    }

    // Only newly approved listings are assigned automatically. A released
    // free slot belongs to whichever listing the provider chooses next.
    public function rebalance(Account $provider, ?string $target = null, string $action = '', bool $purchase = false, ?string $preferred = null): array
    {
        return DB::transaction(function () use ($provider, $target, $action, $purchase, $preferred) {
            $owner = Account::lockForUpdate()->findOrFail($provider->id);
            if (! $owner->apple_listing_token) {
                $owner->forceFill(['apple_listing_token' => (string) Str::uuid()])->save();
            }
            $owner->subscriptions()->where('status', 'active')->where('expires_at', '<=', now())->update(['status' => 'expired']);
            $plan = $this->current($owner);
            $total = $this->limit($plan);
            $rows = $this->approvedRows($owner);
            $used = ['free' => 0, 'premium' => 0];
            $waiting = [];
            $found = false;
            foreach ($rows as $row) {
                $selected = $target === $row->key;
                $found = $found || $selected;
                $live = $row->capacity_status === 'eligible' && $row->slot_type && $row->slot_end > now()->toDateTimeString();
                if ($selected && $action === 'delist') {
                    $this->write($row, ['capacity_status' => 'delisted']);

                    continue;
                }
                $priority = $purchase && $preferred === $row->key;
                if ($row->capacity_status === 'delisted' && ! $selected && ! $priority) {
                    continue;
                }
                if ($live && $row->slot_type === 'free' && $used['free'] >= self::FREE) {
                    $this->write($row, ['capacity_status' => 'plan_hold']);

                    continue;
                }
                if ($live && $row->slot_type === 'premium' && (! $plan || $used['premium'] >= $total - self::FREE)) {
                    $live = false;
                }
                if ($live && ! ($selected && $action === 'free' && $row->slot_type === 'premium')) {
                    if ($row->slot_type === 'premium' && $row->slot_end !== $plan->expires_at->toDateTimeString()) {
                        $this->write($row, ['slot_end' => $plan->expires_at, 'capacity_status' => 'eligible']);
                    }
                    $used[$row->slot_type]++;

                    continue;
                }
                if ($priority || $selected) {
                    array_unshift($waiting, $row);
                } elseif ((! $row->slot_type && $row->capacity_status === 'eligible') ||
                    ($purchase && $row->capacity_status !== 'delisted' && $row->slot_type !== 'free')) {
                    $waiting[] = $row;
                } else {
                    $this->write($row, ['capacity_status' => $row->slot_type === 'free' && $row->slot_end <= now()->toDateTimeString() ? 'expired' : 'plan_hold']);
                }
            }
            abort_if($target && ! $found, 409, 'Only your approved listings can be managed here.');
            foreach ($waiting as $row) {
                $selected = $row->key === $target;
                $start = now();
                if ($used['free'] < self::FREE && ! ($purchase && $row->slot_type === 'premium')) {
                    $end = $row->free_until && Carbon::parse($row->free_until)->isFuture()
                        ? Carbon::parse($row->free_until)
                        : $start->copy()->setTimezone(config('investormart.plan_timezone'))->addMonthsNoOverflow(3)->setTimezone(config('app.timezone'));
                    $this->write($row, ['capacity_status' => 'eligible', 'slot_type' => 'free',
                        'slot_start' => $row->slot_type === 'free' && $row->free_until > $start->toDateTimeString() ? $row->slot_start : $start,
                        'slot_end' => $end, 'free_until' => $end]);
                    $used['free']++;
                } elseif ($plan && $used['premium'] < $total - self::FREE && ! ($selected && $action === 'free')) {
                    $this->write($row, ['capacity_status' => 'eligible', 'slot_type' => 'premium', 'slot_start' => $start, 'slot_end' => $plan->expires_at]);
                    $used['premium']++;
                } else {
                    abort_if($selected, 409, 'No available slots. Choose a plan or delist another property.');
                    $this->write($row, ['capacity_status' => 'plan_hold']);
                }
            }

            return ['total' => $total, 'active' => array_sum($used), 'free_used' => $used['free'],
                'expires_at' => $plan?->expires_at->toIso8601String(), 'account_token' => $owner->apple_listing_token];
        }, 3);
    }

    private function approvedRows(Account $owner): array
    {
        $rows = [];
        $fields = ['capacity_status', 'slot_type', 'slot_start', 'slot_end', 'free_until', 'approved_at'];
        if ($owner->legacy_user_id) {
            $legacy = DB::table('property')->where('userid', (string) $owner->legacy_user_id)
                ->where('status', 1)->where('is_delete', 0)
                ->where(fn ($q) => $q->whereNull('mobile_status')->orWhere('mobile_status', 'approved'))
                ->get(['pro_id', 'approved_at']);
            $terms = DB::table('im_property_terms')->whereIn('pro_id', $legacy->pluck('pro_id'))->lockForUpdate()->get()->keyBy('pro_id');
            foreach ($legacy as $row) {
                $row = (object) ((array) $row + (array) $terms->get($row->pro_id) + ['slot_type' => null, 'capacity_status' => 'eligible', 'free_until' => null]);
                $row->key = 'legacy_property:'.$row->pro_id;
                $rows[] = $row;
            }
        }
        foreach (Listing::where('provider_account_id', $owner->id)->where('approval_status', 'approved')
            ->where('provider_status', 'active')->lockForUpdate()->get([...$fields, 'id']) as $listing) {
            $row = (object) $listing->getAttributes();
            $row->key = 'native:'.$row->id;
            $rows[] = $row;
        }
        usort($rows, fn ($a, $b) => [$a->approved_at, $a->pro_id ?? $a->id] <=> [$b->approved_at, $b->pro_id ?? $b->id]);

        return $rows;
    }

    private function write(object $row, array $changes): void
    {
        if (count($changes) === 1 && $row->capacity_status === $changes['capacity_status']) {
            return;
        }
        if (isset($row->pro_id)) {
            DB::table('im_property_terms')->updateOrInsert(['pro_id' => $row->pro_id], $changes);
        } else {
            DB::table('im_listings')->where('id', $row->id)->update($changes);
        }
    }
}
