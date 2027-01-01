<?php

namespace Tests\Feature\Listings;

use App\Models\Account;
use App\Services\Listings\ListingCapacityService;
use App\Services\Payments\AppleListings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ListingTermsTest extends TestCase
{
    use RefreshDatabase;

    private const DASH = '/api/v1/provider/dashboard';

    private const ACTION = '/api/v1/provider/visibility';

    private const BUY = '/api/v1/provider/apple-purchases';

    private function listings(): string
    {
        config(['apple.sandbox' => false]);
        $this->travelTo(now()->setDate(2027, 1, 1)->setTime(10, 0));
        $owner = Account::create(['legacy_user_id' => 9, 'role' => 'builder', 'phone' => '9876543210', 'provider_type' => 'builder']);
        Sanctum::actingAs($owner);
        foreach (range(1, 21) as $id) {
            DB::table('property')->insert(['por_builder' => 'Builder', 'pro_id' => $id, 'userid' => '9', 'status' => 1, 'mobile_status' => 'approved',
                'is_delete' => 0, 'pro_name' => "Home $id", 'approved_at' => now(), 'pro_for' => 'Rent', 'pro_type' => 'Flat', 'pro_cat' => 1, 'pro_city' => '1',
                'por_location' => '1', 'por_size' => '600', 'por_sq1' => 'Sq Ft', 'por_plan' => '',
                'por_inr' => '15000', 'por_money' => '', 'por_sq2' => '', 'por_sub' => '', 'por_bed' => '2',
                'postdate' => '', 'projid' => 1, 'add_time' => '', ]);
        }
        $token = $this->getJson(self::DASH)->assertOk()->assertJsonPath('data.listing_capacity.active', 10)
            ->assertJsonPath('data.listing_capacity.plan_hold', 11)->json('data.listing_capacity.account_token');
        Sanctum::actingAs($owner->refresh());

        return $token;
    }

    private function purchase(string $token, string $id = '123', array $override = []): void
    {
        $data = $override + ['productId' => 'com.investormart.app.premium20.month', 'appAccountToken' => $token,
            'bundleId' => 'com.investormart.app', 'environment' => 'Production', 'transactionId' => $id,
            'originalTransactionId' => $id, 'subscriptionStatus' => 1, 'expiresDate' => now()->addMonth()->getTimestampMs(),
            'type' => 'Auto-Renewable Subscription', 'inAppOwnershipType' => 'PURCHASED', 'purchaseDate' => now()->getTimestampMs()];
        $service = \Mockery::mock(AppleListings::class, [app(ListingCapacityService::class)])->makePartial();
        $service->shouldReceive('lookup')->with($id)->andReturn($data);
        $this->app->instance(AppleListings::class, $service);
    }

    public function test_automatic_renewal_keeps_premium_visible_until_apple_expiry(): void
    {
        $token = $this->listings();
        $this->purchase($token);
        $this->postJson(self::BUY, ['transaction' => '123'])->assertOk();
        $this->travelTo(now()->addMonth());
        $this->purchase($token, '123', ['transactionId' => '456', 'expiresDate' => now()->addMinutes(5)->getTimestampMs()]);
        $this->postJson(self::BUY, ['transaction' => '123'])->assertOk();
        $this->assertDatabaseCount('im_provider_subscriptions', 1);
        $this->getJson('/api/v1/listings/legacy_property/11')->assertOk();
        $this->travel(6)->minutes();
        $this->getJson('/api/v1/listings/legacy_property/11')->assertNotFound();
    }

    public function test_expiry_free_transfer_and_renewal(): void
    {
        $token = $this->listings();
        $url = '/api/v1/listings/legacy_property/';
        $this->getJson($url.'11')->assertNotFound();
        $this->purchase($token);
        foreach (range(1, 2) as $attempt) {
            $this->postJson(self::BUY, ['transaction' => '123'])->assertOk();
        }
        $this->assertDatabaseCount('im_provider_subscriptions', 1);
        $this->getJson(self::DASH)->assertJsonPath('data.listing_capacity.active', 20);
        $this->getJson($url.'11')->assertOk();
        $this->getJson($url.'21')->assertNotFound();
        $this->travelTo(now()->addMonth());
        $this->getJson($url.'11')->assertNotFound();
        $this->getJson($url.'1')->assertOk();
        $this->postJson(self::ACTION, ['listing' => 'legacy_property:11', 'action' => 'list'])->assertConflict();
        $this->postJson(self::ACTION, ['listing' => 'legacy_property:10', 'action' => 'delist'])->assertOk();
        $this->getJson($url.'10')->assertNotFound();
        $this->postJson(self::ACTION, ['listing' => 'legacy_property:11', 'action' => 'list'])->assertOk();
        $this->assertDatabaseHas('im_property_terms', ['pro_id' => 11, 'slot_type' => 'free', 'slot_end' => '2027-05-01 10:00:00']);
        $this->purchase($token, '124');
        $this->postJson(self::BUY, ['transaction' => '124'])->assertOk();
        $this->getJson($url.'10')->assertNotFound();
        $this->getJson($url.'12')->assertOk();
        $this->assertDatabaseHas('im_property_terms', ['pro_id' => 1, 'slot_end' => '2027-04-01 10:00:00']);
        $this->travelTo(now()->addMonths(2));
        $this->getJson($url.'1')->assertNotFound();
        $this->getJson($url.'11')->assertOk();
        $this->postJson(self::ACTION, ['listing' => 'legacy_property:1', 'action' => 'list'])->assertOk();
        $this->assertDatabaseHas('im_property_terms', ['pro_id' => 1, 'slot_end' => '2027-07-01 10:00:00']);
    }

    public function test_selected_property_gets_priority_and_totals_include_free_slots(): void
    {
        $token = $this->listings();
        $plans = $this->getJson('/api/v1/plans')->assertOk()->json('data.plans');
        $this->assertSame([20, 50, 100, 200], array_column($plans, 'total_slots'));
        $this->assertSame([499, 999, 1999, 3999], array_column($plans, 'price'));
        $this->purchase($token);
        $this->postJson(self::BUY, ['transaction' => '123', 'listing' => 'legacy_property:21'])->assertOk();
        $this->getJson('/api/v1/listings/legacy_property/21')->assertOk();
        $this->getJson('/api/v1/listings/legacy_property/20')->assertNotFound();
        $this->postJson(self::ACTION, ['listing' => 'legacy_property:1', 'action' => 'delist'])->assertOk();
        $this->postJson(self::ACTION, ['listing' => 'legacy_property:21', 'action' => 'free'])->assertOk();
        $this->assertDatabaseHas('im_property_terms', ['pro_id' => 21, 'slot_type' => 'free']);
        $this->travel(12)->days();
        $this->postJson(self::ACTION, ['listing' => 'legacy_property:20', 'action' => 'list'])->assertOk();
        $this->assertDatabaseHas('im_property_terms', ['pro_id' => 20, 'slot_end' => '2027-02-01 10:00:00']);
    }

    public function test_ownership_replay_and_revocation(): void
    {
        $token = $this->listings();
        $this->purchase('different-account');
        $this->postJson(self::BUY, ['transaction' => '123'])->assertUnprocessable();
        $this->purchase($token, '123', ['environment' => 'Sandbox']);
        $this->postJson(self::BUY, ['transaction' => '123'])->assertUnprocessable();
        $this->assertDatabaseCount('im_provider_subscriptions', 0);
        $this->purchase($token);
        $this->postJson(self::BUY, ['transaction' => '123'])->assertOk();
        $this->purchase($token, '123', ['revocationDate' => now()->getTimestampMs()]);
        $this->postJson(self::BUY, ['transaction' => '123'])->assertOk();
        $this->getJson(self::DASH)->assertJsonPath('data.listing_capacity.active', 10);
        $this->travel(5)->days();
        foreach (['delist', 'list'] as $action) {
            $this->postJson(self::ACTION, ['listing' => 'legacy_property:1', 'action' => $action])->assertOk();
        }
        $this->assertDatabaseHas('im_property_terms', ['pro_id' => 1, 'slot_end' => '2027-04-01 10:00:00']);
        Sanctum::actingAs(Account::create(['legacy_user_id' => 10, 'role' => 'broker', 'phone' => '9876543211', 'provider_type' => 'broker']));
        $this->postJson(self::ACTION, ['listing' => 'legacy_property:1', 'action' => 'delist'])->assertConflict();
    }
}
