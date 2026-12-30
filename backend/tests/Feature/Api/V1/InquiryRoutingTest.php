<?php

namespace Tests\Feature\Api\V1;

use App\Models\Account;
use App\Services\Listings\CatalogueService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InquiryRoutingTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_sees_both_requests_and_only_assigned_provider_sees_visit(): void
    {
        $client = Account::create(['phone' => '9000000001', 'role' => 'client']);
        $builder = Account::create(['phone' => '9000000002', 'role' => 'builder']);
        $other = Account::create(['phone' => '9000000003', 'role' => 'builder']);
        $admin = Account::create(['phone' => '9000000004', 'role' => 'admin']);
        $catalogue = $this->mock(CatalogueService::class);
        $catalogue->shouldReceive('find')->andReturn(['title' => 'Example']);
        $catalogue->shouldReceive('resolveProvider')->with('legacy_property', '1')->andReturn(null);
        $catalogue->shouldReceive('resolveProvider')->with('legacy_property', '2')->andReturn($builder);

        Sanctum::actingAs($client);
        $base = ['listing_source' => 'legacy_property', 'channel' => 'form'];
        $this->postJson('/api/v1/inquiries', $base + [
            'listing_id' => '1', 'metadata' => ['purpose' => 'enquiry'],
        ])->assertCreated()->assertJsonPath('data.inquiry.purpose', 'enquiry');
        $this->assertDatabaseHas('im_inquiries', ['listing_id' => '1', 'provider_account_id' => null]);
        $today = now('Asia/Kolkata')->toImmutable();
        foreach ([null, 'Friday', $today->subDay()->toDateString()] as $invalid) {
            $this->postJson('/api/v1/inquiries', $base + [
                'listing_id' => '2', 'metadata' => ['purpose' => 'visit', 'visit_date' => $invalid],
            ])->assertUnprocessable()->assertJsonValidationErrors('metadata.visit_date');
        }
        $this->postJson('/api/v1/inquiries', $base + [
            'listing_id' => '2', 'metadata' => ['purpose' => 'visit', 'visit_date' => $today->toDateString()],
        ])->assertCreated();
        Sanctum::actingAs($builder);
        $this->getJson('/api/v1/provider/inquiries')->assertOk()->assertJsonCount(1, 'data.inquiries')
            ->assertJsonPath('data.inquiries.0.purpose', 'visit')
            ->assertJsonPath('data.inquiries.0.visit_date', $today->toDateString())
            ->assertJsonPath('data.inquiries.0.move_in_date', null);
        Sanctum::actingAs($other);
        $this->getJson('/api/v1/provider/inquiries')->assertOk()->assertJsonCount(0, 'data.inquiries');
        Sanctum::actingAs($admin);
        $this->getJson('/api/v1/admin/inquiries')->assertOk()->assertJsonCount(2, 'data.inquiries');
    }
}
