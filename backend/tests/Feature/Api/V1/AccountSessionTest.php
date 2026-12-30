<?php

namespace Tests\Feature\Api\V1;

use App\Models\Account;
use App\Models\OtpChallenge;
use App\Services\Accounts\AccountProvisioner;
use App\Services\Listings\CatalogueService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AccountSessionTest extends TestCase
{
    use RefreshDatabase;

    public function test_favorites_are_isolated_between_accounts(): void
    {
        $a = Account::create(['phone' => '9000000001']);
        $b = Account::create(['phone' => '9000000002']);
        $this->mock(CatalogueService::class)->shouldReceive('find')->andReturn(['id' => 'legacy_property:42']);
        $url = '/api/v1/favorites/legacy_property/42';
        $this->putJson($url)->assertUnauthorized();
        Sanctum::actingAs($a);
        $this->putJson($url)->assertOk()->assertJsonPath('data.is_favorite', true);
        Sanctum::actingAs($b);
        $this->getJson('/api/v1/favorites')->assertJsonCount(0, 'data.listings');
        $this->putJson($url)->assertOk();
        Sanctum::actingAs($a);
        $this->putJson($url)->assertJsonPath('data.is_favorite', false);
        $this->assertDatabaseCount('im_listing_favorites', 1);
        $this->assertDatabaseHas('im_listing_favorites', ['account_id' => $b->id, 'listing_id' => '42']);
    }

    public function test_otp_session_expires_fifteen_days_from_login_even_with_activity(): void
    {
        $this->freezeSecond();
        $account = Account::create(['phone' => '9000000001'])->refresh();
        $this->mock(AccountProvisioner::class)->shouldReceive('findOrCreate')->andReturn($account);
        $challenge = OtpChallenge::create([
            'phone' => $account->phone, 'code_hash' => Hash::make('123456'),
            'sent_at' => now(), 'expires_at' => now()->addMinutes(5),
        ]);
        $deadline = now()->addDays(15)->toIso8601String();
        $response = $this->postJson('/api/v1/auth/otp/verify', [
            'challenge_id' => $challenge->id, 'phone' => $account->phone, 'otp' => '123456',
        ])->assertOk()->assertJsonPath('data.expires_at', $deadline);
        $this->withToken($response->json('data.access_token'));
        $this->travel(14)->days();
        $this->getJson('/api/v1/me')->assertOk()->assertJsonPath('data.expires_at', $deadline);
        $this->app['auth']->forgetGuards();
        $this->travel(1)->day();
        $this->getJson('/api/v1/me')->assertUnauthorized();
    }

    public function test_old_thirty_day_tokens_also_expire_after_fifteen_days(): void
    {
        $account = Account::create(['phone' => '9000000002']);
        $token = $account->createToken('mobile-app', ['*'], now()->addDays(30));
        $this->travel(16)->days();
        $this->withToken($token->plainTextToken)->getJson('/api/v1/me')->assertUnauthorized();
    }
}
