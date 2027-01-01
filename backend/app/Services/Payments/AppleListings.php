<?php

namespace App\Services\Payments;

use App\Models\Account;
use App\Models\ProviderSubscription;
use App\Services\Listings\ListingCapacityService;
use Firebase\JWT\JWT;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

class AppleListings
{
    public function __construct(private ListingCapacityService $capacity) {}

    public static function configured(): bool
    {
        return config('apple.key') && config('apple.issuer') && is_file((string) config('apple.path')) && is_readable(config('apple.path'));
    }

    public function verify(Account $provider, string $id, ?string $preferred = null): void
    {
        // The client supplies only a transaction ID. Fetch all claims directly
        // from Apple's authenticated HTTPS endpoint, never from a client JWS.
        $data = $this->lookup($id);
        $product = $data['productId'] ?? '';
        $tier = array_search($product, self::products(), true);
        abort_unless($tier && $provider->apple_listing_token &&
            strtolower($data['appAccountToken'] ?? '') === $provider->apple_listing_token &&
            ctype_digit($data['originalTransactionId'] ?? '') && is_int($data['expiresDate'] ?? null) &&
            ($data['bundleId'] ?? '') === config('apple.bundle') &&
            ($data['environment'] ?? '') === (config('apple.sandbox') ? 'Sandbox' : 'Production') &&
            ($data['type'] ?? '') === 'Auto-Renewable Subscription' &&
            ($data['inAppOwnershipType'] ?? '') === 'PURCHASED' &&
            is_int($data['purchaseDate'] ?? null), 422, 'This transaction does not match your listing account.');
        $start = Carbon::createFromTimestampMs($data['purchaseDate'], config('app.timezone'));
        abort_if($start->isFuture(), 422, 'Invalid purchase date.');
        $end = Carbon::createFromTimestampMs($data['expiresDate'], config('app.timezone'));
        $id = $data['originalTransactionId'];
        DB::transaction(function () use ($provider, $id, $data, $tier, $start, $end, $preferred) {
            Account::lockForUpdate()->findOrFail($provider->id);
            $existing = ProviderSubscription::where('apple_transaction', $id)->first();
            abort_if($existing && $existing->provider_account_id != $provider->id, 409);
            if ($existing && $existing->starts_at->gt($start)) {
                return;
            }
            $status = isset($data['revocationDate']) || $data['subscriptionStatus'] === 5
                ? 'revoked' : (in_array($data['subscriptionStatus'], [1, 4], true) && $end->isFuture() ? 'active' : 'expired');
            $plan = $existing ?? $provider->subscriptions()->make();
            $plan->fill([
                'plan_code' => 'premium_'.$tier, 'additional_slots' => $tier - 10,
                'apple_transaction' => $id, 'apple_environment' => $data['environment'],
                'status' => $status, 'starts_at' => $start, 'expires_at' => $end,
            ]);
            if (! $plan->isDirty()) {
                return;
            }
            $plan->save();
            $this->capacity->rebalance($provider, purchase: $status === 'active', preferred: $preferred);
        }, 3);
    }

    public static function products(): array
    {
        $products = [];
        foreach (ListingCapacityService::TIERS as $tier) {
            $products[$tier] = config('apple.bundle').'.premium'.$tier.'.month';
        }

        return $products;
    }

    public function lookup(string $id): array
    {
        abort_unless(self::configured(), 503, 'Apple verification is not configured.');
        $jwt = JWT::encode([
            'iss' => config('apple.issuer'), 'iat' => time(), 'exp' => time() + 300,
            'aud' => 'appstoreconnect-v1', 'bid' => config('apple.bundle'),
        ], file_get_contents(config('apple.path')), 'ES256', config('apple.key'));
        $host = config('apple.sandbox') ? 'api.storekit-sandbox.apple.com' : 'api.storekit.apple.com';
        $result = Http::withToken($jwt)->withoutRedirecting()->timeout(12)
            ->get("https://{$host}/inApps/v1/subscriptions/{$id}");
        abort_unless($result->ok(), 502, 'Apple could not confirm your purchase. Retry verification.');
        // The four products share one subscription group. Apple returns
        // the latest transaction even when queried with an older renewal ID.
        foreach ($result->json('data', []) as $group) {
            foreach ($group['lastTransactions'] ?? [] as $entry) {
                $claims = $this->claims($entry['signedTransactionInfo']);
                if (! in_array($claims['productId'] ?? '', self::products(), true)) {
                    continue;
                }
                $claims['subscriptionStatus'] = $entry['status'];
                if ($entry['status'] === 4) {
                    $renewal = $this->claims($entry['signedRenewalInfo']);
                    $claims['expiresDate'] = $renewal['gracePeriodExpiresDate'] ?? null;
                }

                return $claims;
            }
        }
        abort(422, 'Apple found no matching listing subscription.');
    }

    private function claims(string $signed): array
    {
        $parts = explode('.', $signed);
        abort_unless(count($parts) === 3, 502);

        return json_decode(JWT::urlsafeB64Decode($parts[1]), true, 32, JSON_THROW_ON_ERROR);
    }
}
