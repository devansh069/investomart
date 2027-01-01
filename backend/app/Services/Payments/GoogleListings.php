<?php

namespace App\Services\Payments;

use App\Models\Account;
use App\Models\ProviderSubscription;
use App\Services\Listings\ListingCapacityService;
use Firebase\JWT\JWT;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

class GoogleListings
{
    private const API = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/';

    private const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';

    public function __construct(private ListingCapacityService $capacity) {}

    public static function configured(): bool
    {
        $path = (string) config('google.service_account_path');

        return filled(config('google.package')) && is_file($path) && is_readable($path);
    }

    /**
     * Map each listing tier to its Play Console subscription product ID.
     *
     * @return array<int, string>
     */
    public static function products(): array
    {
        $package = (string) config('google.package', 'com.investormart');
        $products = [];
        foreach (ListingCapacityService::TIERS as $tier) {
            $products[$tier] = $package.'.premium'.$tier.'.month';
        }

        return $products;
    }

    public function verify(Account $provider, string $purchaseToken, ?string $preferred = null): void
    {
        // Fetch subscription state directly from Google Play Developer API; never trust client claims.
        $data = $this->lookup($purchaseToken);
        $lineItem = $this->matchingLineItem($data['lineItems'] ?? []);
        $product = $lineItem['productId'] ?? '';
        $tier = array_search($product, self::products(), true);
        $externalAccount = strtolower((string) ($data['externalAccountIdentifiers']['obfuscatedExternalAccountId'] ?? ''));

        abort_unless(
            $tier &&
                $provider->apple_listing_token &&
                $externalAccount === strtolower($provider->apple_listing_token) &&
                ! empty($data['startTime']) &&
                ! empty($lineItem['expiryTime']),
            422,
            'This purchase does not match your listing account.'
        );

        $start = Carbon::parse((string) $data['startTime'])->setTimezone(config('app.timezone'));
        abort_if($start->isFuture(), 422, 'Invalid purchase date.');
        $end = Carbon::parse((string) $lineItem['expiryTime'])->setTimezone(config('app.timezone'));

        $state = (string) ($data['subscriptionState'] ?? '');
        $activeStates = [
            'SUBSCRIPTION_STATE_ACTIVE',
            'SUBSCRIPTION_STATE_IN_GRACE_PERIOD',
            'SUBSCRIPTION_STATE_CANCELED',
        ];
        $status = $state === 'SUBSCRIPTION_STATE_REVOKED'
            ? 'revoked'
            : (in_array($state, $activeStates, true) && $end->isFuture() ? 'active' : 'expired');

        if ($status === 'active' && ($data['acknowledgementState'] ?? '') === 'ACKNOWLEDGEMENT_STATE_PENDING') {
            $this->acknowledge($product, $purchaseToken);
        }

        $tokenHash = hash('sha256', $purchaseToken);
        $linkedToken = $data['linkedPurchaseToken'] ?? null;

        DB::transaction(function () use (
            $provider,
            $purchaseToken,
            $tokenHash,
            $linkedToken,
            $data,
            $tier,
            $start,
            $end,
            $status,
            $preferred
        ): void {
            Account::lockForUpdate()->findOrFail($provider->id);
            $existing = ProviderSubscription::where('google_token_hash', $tokenHash)->first();
            abort_if($existing && $existing->provider_account_id != $provider->id, 409);

            if (is_string($linkedToken) && $linkedToken !== '') {
                ProviderSubscription::where('provider_account_id', $provider->id)
                    ->where('google_token_hash', hash('sha256', $linkedToken))
                    ->where('status', 'active')
                    ->update(['status' => 'expired']);
            }

            if ($existing && $existing->starts_at && $existing->starts_at->gt($start)) {
                return;
            }

            $plan = $existing ?? $provider->subscriptions()->make();
            $plan->fill([
                'plan_code' => 'premium_'.$tier,
                'additional_slots' => $tier - ListingCapacityService::FREE,
                'google_token_hash' => $tokenHash,
                'google_purchase_token' => $purchaseToken,
                'google_order_id' => $data['latestOrderId'] ?? null,
                'status' => $status,
                'starts_at' => $start,
                'expires_at' => $end,
            ]);

            if (! $plan->isDirty()) {
                return;
            }

            $plan->save();
            $this->capacity->rebalance($provider, purchase: $status === 'active', preferred: $preferred);
        }, 3);
    }

    /** @return array<string, mixed> */
    public function lookup(string $token): array
    {
        abort_unless(self::configured(), 503, 'Google Play verification is not configured.');
        $package = rawurlencode((string) config('google.package'));
        $encodedToken = rawurlencode($token);
        $response = Http::withToken($this->accessToken())->withoutRedirecting()->timeout(12)
            ->get(self::API."{$package}/purchases/subscriptionsv2/tokens/{$encodedToken}");
        abort_unless($response->ok(), 502, 'Google Play could not confirm your purchase. Retry verification.');

        return $response->json() ?? [];
    }

    public function acknowledge(string $productId, string $token): void
    {
        abort_unless(self::configured(), 503, 'Google Play verification is not configured.');
        $package = rawurlencode((string) config('google.package'));
        $encodedProduct = rawurlencode($productId);
        $encodedToken = rawurlencode($token);
        $response = Http::withToken($this->accessToken())->withoutRedirecting()->timeout(12)
            ->post(
                self::API."{$package}/purchases/subscriptions/{$encodedProduct}/tokens/{$encodedToken}:acknowledge",
                new \stdClass
            );
        abort_unless($response->successful(), 502, 'Google Play could not acknowledge your purchase. Retry verification.');
    }

    /**
     * @param  array<int, array<string, mixed>>  $lineItems
     * @return array<string, mixed>|null
     */
    private function matchingLineItem(array $lineItems): ?array
    {
        $valid = self::products();
        foreach ($lineItems as $item) {
            if (in_array($item['productId'] ?? '', $valid, true)) {
                return $item;
            }
        }

        return null;
    }

    private function accessToken(): string
    {
        $path = (string) config('google.service_account_path');
        $serviceAccount = json_decode((string) file_get_contents($path), true, 32, JSON_THROW_ON_ERROR);
        $email = (string) ($serviceAccount['client_email'] ?? '');
        $privateKey = (string) ($serviceAccount['private_key'] ?? '');
        $tokenUri = (string) ($serviceAccount['token_uri'] ?? 'https://oauth2.googleapis.com/token');
        abort_unless($email !== '' && $privateKey !== '', 503, 'Google Play service account credentials are incomplete.');

        $cacheKey = 'google_play_access_token:'.sha1($path.'|'.$email);

        return Cache::remember($cacheKey, now()->addMinutes(50), function () use ($email, $privateKey, $tokenUri): string {
            $now = time();
            $assertion = JWT::encode([
                'iss' => $email,
                'scope' => self::SCOPE,
                'aud' => $tokenUri,
                'iat' => $now,
                'exp' => $now + 3600,
            ], $privateKey, 'RS256');

            $response = Http::asForm()->timeout(12)->post($tokenUri, [
                'grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer',
                'assertion' => $assertion,
            ]);
            $accessToken = (string) $response->json('access_token', '');
            abort_unless($response->ok() && $accessToken !== '', 502, 'Unable to authenticate with Google Play.');

            return $accessToken;
        });
    }
}
