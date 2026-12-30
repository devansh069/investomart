<?php

namespace Tests\Feature\Api\V1;

use App\Models\Account;
use App\Models\Inquiry;
use App\Services\Listings\ListingPresenter;
use App\Services\Listings\PublicProvider;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PublicProviderTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_contacts_and_bio_are_masked(): void
    {
        $account = new Account([
            'id' => 8, 'legacy_user_id' => 7, 'name' => 'Agent', 'phone' => '9999991234',
            'email' => 'agent@example.test', 'company_name' => 'Realty',
            'profile' => ['bio' => 'Call 9999991234 or email agent@example.test', 'whatsapp' => '9999994321'],
        ]);
        $provider = PublicProvider::make($account);
        $this->assertSame('legacy:7', $provider['id']);
        $this->assertSame('999999xxxx', $provider['phone']);
        $this->assertSame('xxxx@example.test', $provider['email']);
        $this->assertSame('999999xxxx', $provider['contacts']->WhatsApp);
        $this->assertSame('Call 999999xxxx or email xxxx@example.test', $provider['bio']);
        $this->assertSame('xxxx', PublicProvider::mask('123'));
        $this->assertSame('xxxx@gmail.com', PublicProvider::mask('first.last+test@gmail.com'));
        $this->assertTrue($provider['available']);
    }

    public function test_legacy_uploader_owns_projects_and_receives_new_messages_after_verified_login(): void
    {
        DB::table('app_users')->insert(['id' => 80, 'mobile_number' => '9999991234', 'name' => 'Example Broker', 'user_type' => 'broker']);
        $row = [
            'pro_id' => 22, 'userid' => '80', 'pro_name' => 'Example', 'por_builder' => 'Developer',
            'pro_for' => 'Rent', 'pro_type' => 'Flat', 'pro_cat' => 1, 'pro_city' => '1',
            'por_location' => '1', 'por_size' => '600', 'por_sq1' => 'Sq Ft', 'por_plan' => '',
            'por_inr' => '15000', 'por_money' => '', 'por_sq2' => '', 'por_sub' => '', 'por_bed' => '2',
            'postdate' => '', 'projid' => 1, 'add_time' => '', 'status' => 1, 'is_delete' => 0,
        ];
        DB::table('property')->insert($row);
        $presenter = app(ListingPresenter::class);
        $listing = $presenter->legacy((object) $row);
        $this->assertSame('Example Broker', $listing['provider']['name']);
        $this->assertSame('Developer', $listing['details']['builder_name']);
        $this->assertSame('999999xxxx', $listing['provider']['phone']);
        $row['userid'] = '36';
        $this->assertFalse($presenter->legacy((object) $row)['provider']['available']);
        $this->assertSame('Provider profile unavailable', $presenter->legacy((object) $row)['provider']['name']);

        Sanctum::actingAs(Account::create(['phone' => '9000000001', 'role' => 'client']));
        $payload = ['listing_source' => 'legacy_property', 'listing_id' => '22', 'channel' => 'form',
            'metadata' => ['purpose' => 'message', 'uploader' => 'legacy:36']];
        $this->postJson('/api/v1/inquiries', $payload)->assertUnprocessable();
        $this->postJson('/api/v1/inquiries', $payload + ['message' => 'Available?'])->assertCreated();
        $inquiry = Inquiry::firstOrFail();
        $this->assertSame('legacy:80', $inquiry->metadata['uploader']);
        $broker = Account::create(['phone' => '9999991234', 'role' => 'broker', 'legacy_user_id' => 80])->refresh();
        Inquiry::linkPendingFor($broker);
        $this->assertNull($inquiry->refresh()->provider_account_id);
        $broker->update(['phone_verified_at' => now()]);
        Inquiry::linkPendingFor($broker);
        $this->assertSame($broker->id, $inquiry->refresh()->provider_account_id);
    }
}
