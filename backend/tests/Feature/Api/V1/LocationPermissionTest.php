<?php

namespace Tests\Feature\Api\V1;

use App\Models\Account;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LocationPermissionTest extends TestCase
{
    use RefreshDatabase;

    public function test_permission_is_independent_of_city_and_requires_authentication(): void
    {
        $url = '/api/v1/me/location-permission';
        $this->putJson($url)->assertUnauthorized();
        $account = Account::create(['phone' => '9999999999', 'preferred_city' => 'Delhi']);
        Sanctum::actingAs($account);

        foreach (['undetermined', 'granted', 'denied'] as $status) {
            $this->putJson($url, ['location_permission' => $status])->assertOk();
            $this->assertSame($status, $account->refresh()->location_permission);
        }
        $this->putJson($url, ['location_permission' => 'invalid'])->assertUnprocessable();
        $this->assertSame('Delhi', $account->refresh()->preferred_city);
    }
}
