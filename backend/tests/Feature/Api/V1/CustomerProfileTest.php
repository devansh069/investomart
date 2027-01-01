<?php

namespace Tests\Feature\Api\V1;

use App\Contracts\Messaging\OtpSender;
use App\Models\Account;
use App\Models\Inquiry;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CustomerProfileTest extends TestCase
{
    use RefreshDatabase;

    public function test_query_history_is_private_and_excludes_chats(): void
    {
        $url = '/api/v1/me/queries';
        $this->getJson($url)->assertUnauthorized();
        $client = Account::create(['phone' => '9000000001', 'role' => 'client']);
        foreach (['enquiry', 'visit', 'callback', 'message'] as $purpose) {
            Inquiry::create(['client_account_id' => $client->id, 'listing_id' => '4', 'listing_source' => 'legacy_property',
                'metadata' => ['purpose' => $purpose, 'property_title' => 'Test home']]);
        }
        Sanctum::actingAs($client);
        $this->getJson($url)->assertOk()->assertJsonCount(3, 'data.queries')->assertJsonMissing(['purpose' => 'message']);
        Sanctum::actingAs(Account::create(['phone' => '9000000002', 'role' => 'client']));
        $this->getJson($url)->assertOk()->assertJsonCount(0, 'data.queries');
    }

    public function test_guests_cannot_contact_providers_or_edit_details(): void
    {
        $this->patchJson('/api/v1/me', ['name' => 'Guest'])->assertUnauthorized();
        $this->postJson('/api/v1/me/phone/otp')->assertUnauthorized();
        foreach (['enquiry', 'visit', 'message', 'callback'] as $purpose) {
            $this->postJson('/api/v1/inquiries', ['metadata' => ['purpose' => $purpose]])->assertUnauthorized();
        }
        $this->assertDatabaseCount('im_inquiries', 0);
    }

    public function test_phone_change_is_verified_and_enquiry_count_is_account_specific(): void
    {
        DB::table('app_users')->insert(['id' => 8, 'mobile_number' => '9000000001', 'user_type' => 'buyer']);
        $user = Account::create(['legacy_user_id' => 8, 'phone' => '9000000001', 'role' => 'client'])->refresh();
        $other = Account::create(['phone' => '9000000002'])->refresh();
        foreach ([$user, $other] as $customer) {
            Inquiry::create(['client_account_id' => $customer->id, 'listing_id' => '4', 'listing_source' => 'legacy_property']);
        }
        Sanctum::actingAs($user);
        $this->patchJson('/api/v1/me', ['name' => 'Sam', 'email' => 'sam@example.org'])
            ->assertOk()->assertJsonPath('data.account.inquiries_count', 1);
        $this->assertDatabaseHas('app_users', ['id' => 8, 'name' => 'Sam', 'email' => 'sam@example.org']);
        $this->postJson('/api/v1/me/phone/otp', ['phone' => $other->phone])->assertUnprocessable();
        $new = '9876543212';
        $this->patchJson('/api/v1/me', ['phone' => $new])->assertUnprocessable();
        $this->mock(OtpSender::class)->shouldReceive('send')->once()->with('+91', $new, \Mockery::capture($code));
        $id = $this->postJson('/api/v1/me/phone/otp', ['phone' => $new])->assertAccepted()->json('data.challenge_id');
        $input = ['phone' => $new, 'challenge_id' => $id, 'otp' => $code];
        $this->postJson('/api/v1/auth/otp/verify', $input)->assertUnprocessable();
        Sanctum::actingAs($other);
        $this->patchJson('/api/v1/me', $input)->assertUnprocessable();
        Sanctum::actingAs($user);
        $this->patchJson('/api/v1/me', $input)->assertOk()->assertJsonPath('data.account.phone', '+91'.$new);
        $this->assertDatabaseHas('app_users', ['id' => 8, 'mobile_number' => $new]);
        $this->assertDatabaseHas('im_accounts', ['id' => $user->id, 'phone' => $new]);
    }
}
