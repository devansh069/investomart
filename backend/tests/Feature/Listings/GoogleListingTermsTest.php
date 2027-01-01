<?php

namespace Tests\Feature\Listings;

use App\Models\Account;
use App\Services\Listings\ListingCapacityService;
use App\Services\Payments\GoogleListings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class GoogleListingTermsTest extends TestCase
{
    use RefreshDatabase;

    private const DASH = '/api/v1/provider/dashboard';

    private const ACTION = '/api/v1/provider/visibility';

    private const BUY = '/api/v1/provider/google-purchases';

    private function listings(): string
    {
        config(['google.package' => 'com.investormart']);
        $this->travelTo(now()->setDate(2027, 1, 1)->setTime(10, 0));
        $owner = Account::create(['legacy_user_id' => 9, 'role' => 'builder', 'phone' => '9876543210', 'provider_type' => 'builder']);
        Sanctum::actingAs($owner);
        foreach (range(1, 21) as $id) {
            DB::table('property')->insert([
                'por_builder' => 'Builder', 'pro_id' => $id, 'userid' => '9', 'status' => 1, 'mobile_status' => 'approved',
                'is_delete' => 0, 'pro_name' => "Home $id", 'approved_at' => now(), 'pro_for' => 'Rent', 'pro_type' => 'Flat',
                'pro_cat' => 1, 'pro_city' => '1', 'por_location' => '1', 'por_size' => '600', 'por_sq1' => 'Sq Ft',
                'por_plan' => '', 'por_inr' => '15000', 'por_money' => '', 'por_sq2' => '', 'por_sub' => '', 'por_bed' => '2',
                'postdate' => '', 'projid' => 1, 'add_time' => '',
            ]);
        }
        $token = $this->getJson(self::DASH)
            ->assertOk()
            ->assertJsonPath('data.listing_capacity.active', 10)
            ->assertJsonPath('data.listing_capacity.plan_hold', 11)
            ->json('data.listing_capacity.account_token');
        Sanctum::actingAs($owner->refresh());

        return $token;
    }

    /**
     * @param  array<string, mixed>  $override
     */
    private function purchase(string $accountToken, string $purchaseToken = 'gp_tok_123', array $override = [], bool $expectAck = false): void
    {
        $product = $override['productId'] ?? 'com.investormart.premium20.month';
        $expiry = $override['expiryTime'] ?? now()->addMonth()->toIso8601String();
        unset($override['productId'], $override['expiryTime']);

        $data = $override + [
            'subscriptionState' => 'SUBSCRIPTION_STATE_ACTIVE',
            'acknowledgementState' => 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
            'startTime' => now()->toIso8601String(),
            'latestOrderId' => 'GPA.1234-5678-9012-34567',
            'externalAccountIdentifiers' => ['obfuscatedExternalAccountId' => $accountToken],
            'lineItems' => [[
                'productId' => $product,
                'expiryTime' => $expiry,
            ]],
        ];

        $service = \Mockery::mock(GoogleListings::class, [app(ListingCapacityService::class)])->makePartial();
        $service->shouldReceive('lookup')->with($purchaseToken)->andReturn($data);
        if ($expectAck) {
            $service->shouldReceive('acknowledge')->once()->with($product, $purchaseToken);
        } else {
            $service->shouldReceive('acknowledge')->never();
        }
        $this->app->instance(GoogleListings::class, $service);
    }

    public function test_pending_acknowledgement_is_acknowledged_and_renewal_extends_expiry(): void
    {
        $accountToken = $this->listings();
        $this->purchase($accountToken, 'gp_tok_123', ['acknowledgementState' => 'ACKNOWLEDGEMENT_STATE_PENDING'], expectAck: true);
        $this->postJson(self::BUY, ['purchase_token' => 'gp_tok_123'])->assertOk();

        $this->assertDatabaseHas('im_provider_subscriptions', [
            'plan_code' => 'premium_20',
            'google_token_hash' => hash('sha256', 'gp_tok_123'),
            'status' => 'active',
        ]);
        $this->getJson('/api/v1/listings/legacy_property/11')->assertOk();

        $this->travelTo(now()->addMonth());
        $this->purchase($accountToken, 'gp_tok_123', [
            'latestOrderId' => 'GPA.1234-5678-9012-34567..0',
            'expiryTime' => now()->addMinutes(5)->toIso8601String(),
        ]);
        $this->postJson(self::BUY, ['purchase_token' => 'gp_tok_123'])->assertOk();
        $this->assertDatabaseCount('im_provider_subscriptions', 1);
        $this->getJson('/api/v1/listings/legacy_property/11')->assertOk();

        $this->travel(6)->minutes();
        $this->getJson('/api/v1/listings/legacy_property/11')->assertNotFound();
    }

    public function test_plans_endpoint_exposes_android_product_ids_and_upgrade_replaces_prior_plan(): void
    {
        $accountToken = $this->listings();
        $plans = $this->getJson('/api/v1/plans')->assertOk()->json('data.plans');
        $this->assertSame([
            'com.investormart.premium20.month',
            'com.investormart.premium50.month',
            'com.investormart.premium100.month',
            'com.investormart.premium200.month',
        ], array_column($plans, 'android_product_id'));

        $this->purchase($accountToken, 'gp_tok_20');
        $this->postJson(self::BUY, ['purchase_token' => 'gp_tok_20', 'listing' => 'legacy_property:21'])->assertOk();
        $this->getJson('/api/v1/listings/legacy_property/21')->assertOk();
        $this->getJson(self::DASH)->assertJsonPath('data.listing_capacity.total', 20);

        $this->purchase($accountToken, 'gp_tok_50', [
            'productId' => 'com.investormart.premium50.month',
            'linkedPurchaseToken' => 'gp_tok_20',
        ]);
        $this->postJson(self::BUY, ['purchase_token' => 'gp_tok_50'])->assertOk();
        $this->getJson(self::DASH)->assertJsonPath('data.listing_capacity.total', 50);
        $this->assertDatabaseHas('im_provider_subscriptions', [
            'google_token_hash' => hash('sha256', 'gp_tok_20'),
            'status' => 'expired',
        ]);
        $this->assertDatabaseHas('im_provider_subscriptions', [
            'google_token_hash' => hash('sha256', 'gp_tok_50'),
            'status' => 'active',
        ]);
    }

    public function test_canceled_stays_active_until_expiry_while_revocation_and_ownership_mismatch_block_slots(): void
    {
        $accountToken = $this->listings();
        $this->purchase('wrong-account-token', 'gp_tok_bad');
        $this->postJson(self::BUY, ['purchase_token' => 'gp_tok_bad'])->assertUnprocessable();
        $this->assertDatabaseCount('im_provider_subscriptions', 0);

        $this->purchase($accountToken, 'gp_tok_123', ['subscriptionState' => 'SUBSCRIPTION_STATE_CANCELED']);
        $this->postJson(self::BUY, ['purchase_token' => 'gp_tok_123'])->assertOk();
        $this->getJson(self::DASH)->assertJsonPath('data.listing_capacity.active', 20);

        $this->purchase($accountToken, 'gp_tok_123', ['subscriptionState' => 'SUBSCRIPTION_STATE_REVOKED']);
        $this->postJson(self::BUY, ['purchase_token' => 'gp_tok_123'])->assertOk();
        $this->getJson(self::DASH)->assertJsonPath('data.listing_capacity.active', 10);

        $otherAccount = Account::create(['legacy_user_id' => 10, 'role' => 'broker', 'phone' => '9876543211', 'provider_type' => 'broker']);
        Sanctum::actingAs($otherAccount);
        $otherAccountToken = $this->getJson(self::DASH)->assertOk()->json('data.listing_capacity.account_token');
        Sanctum::actingAs($otherAccount->refresh());
        $this->purchase($otherAccountToken, 'gp_tok_123');
        $this->postJson(self::BUY, ['purchase_token' => 'gp_tok_123'])->assertConflict();
        $this->postJson(self::ACTION, ['listing' => 'legacy_property:1', 'action' => 'delist'])->assertConflict();
    }
}
