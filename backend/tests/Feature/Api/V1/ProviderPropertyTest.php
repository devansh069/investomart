<?php

namespace Tests\Feature\Api\V1;

use App\Models\Account;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ProviderPropertyTest extends TestCase
{
    use RefreshDatabase;

    public function test_builder_can_edit_profile_submit_and_reload_pending_property(): void
    {
        DB::table('app_users')->insert(['id' => 9, 'user_type' => 'builder', 'mobile_number' => '9876543210']);
        $builder = Account::create(['phone' => '9876543210', 'legacy_user_id' => 9, 'role' => 'builder', 'provider_type' => 'builder'])->refresh();
        Sanctum::actingAs($builder);
        $this->patchJson('/api/v1/me', [
            'name' => 'Example Builder', 'company_name' => 'Example Homes',
            'profile' => ['tagline' => 'Homes in Noida', 'bio' => 'Builder since 2000'],
        ])->assertOk()->assertJsonPath('data.account.company_name', 'Example Homes');
        DB::table('property_cat')->insert(['id' => 1, 'name' => 'Residential Apartment', 'type' => '1']);
        DB::table('prperty_for')->insert(['id' => 1, 'name' => 'Rent/Lease']);
        DB::table('city')->insert(['id' => 2, 'city' => 'Noida']);
        DB::table('localities')->insert(['lid' => 3, 'lcity' => '2', 'lname' => 'Sector 62']);
        DB::table('sqf')->insert(['id' => 1, 'name' => 'Sq.ft.']);
        DB::table('amenities')->insert(['id' => 10, 'name' => 'Park', 'type' => '1']);
        $this->getJson('/api/v1/property-masters/categories')->assertOk()->assertJsonPath('data.units.0.name', 'Sq.ft.');
        $this->getJson('/api/v1/property-masters/cities/2/localities')->assertOk()->assertJsonPath('data.localities.0.name', 'Sector 62');
        $this->getJson('/api/v1/property-masters/projects?city_id=2')->assertOk();
        $payload = [
            'title' => 'Test apartment', 'listing_type' => 'Rent', 'category_id' => 1, 'city_id' => 2,
            'locality_id' => 3, 'price' => 35000, 'deposit' => 70000, 'average_price' => '31000',
            'contact_phone' => '+919876543210', 'bedrooms' => '2.5', 'configuration' => '2.5 BHK',
            'bathrooms' => 2, 'furnishing' => 'Semi-Furnished', 'area' => 1250, 'area_unit' => 'Sq.ft.',
            'project_name' => 'Example Society', 'developer' => 'Other Developer', 'unit_size' => 1220,
            'address' => 'Block A', 'floor_number' => '4', 'total_floors' => '12', 'amenity_ids' => [10],
            'garden' => true, 'broker_excuse' => 'By appointment', 'completion_date' => '2026-03-01',
            'cover_image' => '9-home.jpg', 'gallery_images' => ['9-home.jpg'],
            'userid' => 42, 'status' => 1, 'is_verified' => 1,
        ];
        $this->postJson('/api/v1/provider/listings', $payload)->assertCreated()
            ->assertJsonPath('data.listing.status', 'PENDING')
            ->assertJsonPath('data.listing.provider.id', 'legacy:9')
            ->assertJsonPath('data.listing.provider.bio', 'Builder since 2000')
            ->assertJsonPath('data.listing.provider.verified', false)
            ->assertJsonPath('data.listing.details.builder_name', 'Other Developer');
        $this->assertDatabaseHas('property', [
            'userid' => '9', 'por_img_1' => '9-home.jpg', 'por_logo' => '9-home.jpg', 'status' => 0, 'pro_cat' => 1, 'por_location' => '3', 'por_sq2' => '1220',
            'por_bed' => '2.5', 'avg_price' => '31000', 'brokerExcuse' => 'By appointment', 'amenities' => '10',
        ]);
        $this->getJson('/api/v1/provider/dashboard')->assertOk()
            ->assertJsonPath('data.listings.0.city', 'Noida')
            ->assertJsonPath('data.listings.0.location', 'Sector 62')
            ->assertJsonPath('data.listings.0.listing_type', 'Rent')
            ->assertJsonPath('data.listings.0.deposit', 70000)
            ->assertJsonPath('data.listings.0.amenities.0', 'Park')
            ->assertJsonPath('data.listings.0.furnishing', 'Semi-Furnished');
        DB::table('localities')->insert(['lid' => 4, 'lcity' => '5', 'lname' => 'Other City']);
        $this->postJson('/api/v1/provider/listings', ['locality_id' => 4] + $payload)->assertUnprocessable();
        $id = DB::table('property')->value('pro_id');
        $queue = '/api/v1/admin/properties';
        $review = "$queue/$id/review";
        $owner = "/api/v1/provider/listings/$id";
        $public = "/api/v1/listings/legacy_property/$id";
        $this->getJson($queue)->assertForbidden();
        $this->getJson($public)->assertNotFound();
        $admin = Account::create(['phone' => '9898989898', 'role' => 'admin'])->refresh();
        Sanctum::actingAs($admin);
        $this->getJson($queue)->assertOk()->assertJsonPath('data.counts.pending', 1);
        $this->getJson("$queue/$id")->assertOk()->assertJsonPath('data.state', 'pending');
        $request = ['decision' => 'changes_requested', 'version' => 0];
        $this->patchJson($review, $request)->assertUnprocessable();
        $this->patchJson($review, $request + ['reason' => 'Correct title'])->assertOk();
        Sanctum::actingAs($builder);
        $this->getJson('/api/v1/provider/dashboard')->assertJsonPath('data.listings.0.status', 'CHANGES_REQUESTED')
            ->assertJsonPath('data.listings.0.review_note', 'Correct title');
        $this->getJson("$owner/edit")->assertOk()->assertJsonPath('data.draft.note', 'Correct title')
            ->assertJsonPath('data.draft.photos.0.key', '9-home.jpg');
        $this->patchJson($owner, ['title' => 'Updated apartment', 'review_version' => 1] + $payload)
            ->assertOk()->assertJsonPath('data.listing.status', 'PENDING');
        $this->assertDatabaseCount('property', 1);
        Sanctum::actingAs($admin);
        $this->patchJson($review, ['decision' => 'approved', 'version' => 0])->assertConflict();
        $this->patchJson($review, ['decision' => 'approved', 'version' => 2])->assertOk();
        $this->getJson($public)->assertOk();
        $this->assertDatabaseCount('property_status_history', 4);
        Sanctum::actingAs($builder);
        $this->postJson('/api/v1/provider/listings', $payload)->assertCreated();
        $second = DB::table('property')->max('pro_id');
        Sanctum::actingAs($admin);
        $this->patchJson("$queue/$second/review", ['decision' => 'rejected', 'reason' => 'Duplicate', 'version' => 0])->assertOk();
        Sanctum::actingAs($builder);
        $this->patchJson("/api/v1/provider/listings/$second/status", ['status' => 'restore'])->assertConflict();
        $this->patchJson("/api/v1/provider/listings/$second", $payload)->assertConflict();
    }
}
