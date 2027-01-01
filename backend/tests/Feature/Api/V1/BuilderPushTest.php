<?php

namespace Tests\Feature\Api\V1;

use App\Models\Account;
use App\Services\BuilderPush;
use App\Services\Listings\CatalogueService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BuilderPushTest extends TestCase
{
    use RefreshDatabase;

    private Account $builder;

    protected function setUp(): void
    {
        parent::setUp();
        config(['push.enabled' => true, 'push.access_token' => 'test-key']);
        Http::preventStrayRequests();
        $this->builder = Account::create(['phone' => '9000000002', 'role' => 'builder'])->refresh();
        $token = $this->builder->createToken('mobile-app', ['*'], now()->addDays(15));
        $this->withToken($token->plainTextToken)->putJson('/api/v1/provider/push-device', [
            'token' => 'ExponentPushToken[device1]', 'platform' => 'ios',
        ])->assertOk();
    }

    public function test_review_notifications_include_reason_and_logout_cancels_delivery(): void
    {
        foreach (['approved', 'rejected', 'changes_requested'] as $event) {
            BuilderPush::review($this->builder->id, 'legacy_property:1', "Villa 2 \u{1F3E0}", $event, "\u{2705} Correct the address");
        }
        $items = DB::table('im_push_outbox')->orderBy('id')->pluck('payload')->map(fn ($p) => json_decode($p, true));
        $this->assertSame(['approved', 'rejected', 'changes_requested'], $items->pluck('data.event')->all());
        $this->assertSame('Property approved', $items[0]['title']);
        $this->assertSame('Villa 2', $items[0]['body']);
        $this->assertSame('Villa 2 — Correct the address', $items[1]['body']);
        $this->assertStringContainsString('Correct the address', $items[2]['body']);
        $this->postJson('/api/v1/auth/logout')->assertOk();
        $this->assertDatabaseCount('im_push_devices', 0);
        $this->assertDatabaseCount('im_push_outbox', 0);
    }

    public function test_forms_and_follow_up_only_notify_the_assigned_provider(): void
    {
        $other = Account::create(['phone' => '9000000003', 'role' => 'builder']);
        $otherToken = $other->createToken('mobile-app', ['*'], now()->addDays(15));
        $this->app['auth']->forgetGuards();
        $this->withToken($otherToken->plainTextToken)->putJson('/api/v1/provider/push-device', [
            'token' => 'ExpoPushToken[device2]', 'platform' => 'android',
        ])->assertOk();
        $client = Account::create(['phone' => '9000000001', 'role' => 'client']);
        $catalogue = $this->mock(CatalogueService::class);
        $catalogue->shouldReceive('find')->andReturn(['title' => 'Villa']);
        $catalogue->shouldReceive('resolveProvider')->andReturn($this->builder);
        Sanctum::actingAs($client);
        $events = ['enquiry', 'callback', 'visit', 'message'];
        foreach ($events as $purpose) {
            $id = $this->postJson('/api/v1/inquiries', [
                'listing_source' => 'legacy_property', 'listing_id' => '1', 'channel' => 'form',
                'metadata' => ['purpose' => $purpose, 'visit_date' => now()->addDays(2)->toDateString()],
                'message' => 'Private text',
            ])->assertCreated()->json('data.inquiry.id');
        }
        $path = "/api/v1/inquiries/$id/messages";
        $this->postJson($path, ['text' => 'Follow up'])->assertOk()->assertJsonPath('data.messages.0.sender', 'me');
        $this->getJson('/api/v1/me/inquiries')->assertOk()->assertJsonCount(1, 'data.inquiries');
        Sanctum::actingAs($other);
        $this->getJson($path)->assertNotFound();
        $this->postJson($path, ['text' => 'test'])->assertNotFound();
        Sanctum::actingAs($this->builder);
        $this->postJson($path, ['text' => 'Reply'])->assertOk()->assertJsonPath('data.messages.1.sender', 'me');
        $jobs = DB::table('im_push_outbox')->orderBy('id')->get();
        $this->assertSame([...$events, 'message'], $jobs->map(fn ($job) => json_decode($job->payload)->data->event)->all());
        $this->assertSame([DB::table('im_push_devices')->where('platform', 'ios')->value('id')], $jobs->pluck('device_id')->unique()->all());
        $this->assertStringNotContainsString('Private text', $jobs->toJson());
    }

    public function test_enquiry_and_listing_open_same_private_chat_and_push_only_to_recipient(): void
    {
        $client = Account::create(['phone' => '9000000001', 'role' => 'client', 'name' => 'Hardik']);
        $this->app['auth']->forgetGuards();
        $this->withToken($client->createToken('mobile-app')->plainTextToken)->putJson('/api/v1/me/push-device', [
            'platform' => 'android', 'token' => 'ExpoPushToken[client]',
        ])->assertOk();
        $catalogue = $this->mock(CatalogueService::class);
        $catalogue->shouldReceive('find')->andReturn(['title' => 'Villa']);
        $catalogue->shouldReceive('resolveProvider')->andReturn($this->builder);
        $listing = ['listing_source' => 'legacy_property', 'listing_id' => '4263'];
        $lead = $this->postJson('/api/v1/inquiries', $listing + ['channel' => 'form', 'message' => 'Request details'])
            ->assertCreated()->json('data.inquiry.id');
        $other = Account::create(['phone' => '9000000003', 'role' => 'builder']);
        Sanctum::actingAs($other);
        $this->postJson('/api/v1/conversations', ['inquiry_id' => $lead])->assertNotFound();
        Sanctum::actingAs($this->builder);
        $id = $this->postJson('/api/v1/conversations', ['inquiry_id' => $lead])->assertOk()->json('data.inquiry.id');
        $path = "/api/v1/inquiries/$id/messages";
        $this->getJson('/api/v1/provider/inquiries')->assertJsonCount(1, 'data.inquiries');
        Sanctum::actingAs($client);
        $this->getJson('/api/v1/me/inquiries')->assertJsonCount(0, 'data.inquiries');
        $this->postJson('/api/v1/conversations', $listing + ['provider_account_id' => $other->id])
            ->assertOk()->assertJsonPath('data.inquiry.id', $id);
        $this->assertDatabaseCount('im_push_outbox', 1);
        Sanctum::actingAs($this->builder);
        $this->postJson($path, ['text' => 'How can I help?'])->assertOk()->assertJsonPath('data.messages.0.sender', 'me');
        Sanctum::actingAs($client);
        $this->getJson('/api/v1/me/inquiries')->assertJsonCount(1, 'data.inquiries')
            ->assertJsonPath('data.inquiries.0.last_message', 'How can I help?');
        $this->getJson('/api/v1/me/alerts')->assertJsonPath('data.alerts.0.event', 'message');
        $this->postJson($path, ['text' => 'Price?'])->assertOk()->assertJsonPath('data.messages.0.sender', 'other')
            ->assertJsonPath('data.messages.1.sender', 'me');
        $this->assertDatabaseCount('im_inquiry_messages', 2);
        $first = DB::table('im_inquiry_messages')->min('id');
        $this->getJson($path.'?after='.$first)->assertOk()->assertJsonCount(1, 'data.messages')
            ->assertJsonPath('data.messages.0.text', 'Price?');
        Sanctum::actingAs($this->builder);
        $this->getJson($path)->assertJsonPath('data.messages.1.sender', 'other');
        $this->assertNotNull(DB::table('im_inquiries')->where('id', $id)->value('provider_read_at'));
        $jobs = DB::table('im_push_outbox')->orderBy('id')->pluck('payload')->map(fn ($row) => json_decode($row)->data);
        $this->assertSame([(string) $this->builder->id, (string) $client->id, (string) $this->builder->id], $jobs->pluck('accountId')->all());
        $this->assertSame([$lead, $id, $id], $jobs->pluck('inquiryId')->all());
        Sanctum::actingAs($other);
        $this->getJson("/api/v1/conversations/$id")->assertNotFound();
        $this->postJson($path, ['text' => 'Hello'])->assertNotFound();
    }

    public function test_only_owner_can_confirm_visit_and_client_receives_one_alert(): void
    {
        $client = Account::create(['phone' => '9000000001', 'role' => 'client']);
        $this->app['auth']->forgetGuards();
        $this->withToken($client->createToken('mobile-app')->plainTextToken)->putJson('/api/v1/me/push-device', [
            'platform' => 'android', 'token' => 'ExpoPushToken[client]',
        ])->assertOk();
        $catalogue = $this->mock(CatalogueService::class);
        $catalogue->shouldReceive('find')->andReturn(['title' => 'Villa']);
        $catalogue->shouldReceive('resolveProvider')->andReturn($this->builder);
        $id = $this->postJson('/api/v1/inquiries', [
            'listing_source' => 'legacy_property', 'listing_id' => '1', 'channel' => 'form',
            'metadata' => ['purpose' => 'visit', 'visit_date' => now()->addDays(2)->toDateString()],
        ])->assertCreated()->json('data.inquiry.id');
        $this->getJson('/api/v1/me/alerts')->assertJsonCount(0, 'data.alerts');
        $this->getJson('/api/v1/me/inquiries')->assertJsonCount(0, 'data.inquiries');
        $url = "/api/v1/provider/inquiries/$id/status";
        Sanctum::actingAs(Account::create(['phone' => '9000000003', 'role' => 'builder']));
        $this->patchJson($url, ['status' => 'accepted'])->assertNotFound();
        Sanctum::actingAs($this->builder);
        $this->getJson('/api/v1/me/alerts')->assertJsonPath('data.alerts.0.id', $id);
        $this->postJson("/api/v1/inquiries/$id/messages", ['text' => 'test'])->assertNotFound();
        $this->patchJson($url, ['status' => 'accepted'])->assertOk();
        $this->patchJson($url, ['status' => 'accepted'])->assertOk();
        Sanctum::actingAs($client);
        $this->getJson('/api/v1/me/alerts')->assertJsonPath('data.alerts.0.event', 'visit_accepted');
        $this->patchJson("/api/v1/me/alerts/$id")->assertOk();
        $this->getJson('/api/v1/me/alerts')->assertJsonPath('data.alerts.0.unread', false);
        $this->assertDatabaseCount('im_push_outbox', 2);
        $this->assertSame('visit_accepted', json_decode(DB::table('im_push_outbox')->latest('id')->value('payload'))->data->event);
    }

    public function test_expired_session_does_not_receive_pending_push(): void
    {
        BuilderPush::review($this->builder->id, 'legacy_property:1', 'Villa', 'approved', null);
        DB::table('app_personal_access_tokens')->update(['expires_at' => now()->subMinute()]);
        $this->artisan('investormart:push')->assertSuccessful();
        $this->assertDatabaseCount('im_push_outbox', 0);
        Http::assertNothingSent();
    }

    public function test_invalid_devices_removed_on_receipt(): void
    {
        Http::fake([
            '*/send' => Http::response(['data' => [['status' => 'ok', 'id' => 'ticket1']]]),
            '*/getReceipts' => Http::response(['data' => ['ticket1' => ['status' => 'error', 'details' => ['error' => 'DeviceNotRegistered']]]]),
        ]);
        BuilderPush::review($this->builder->id, 'legacy_property:1', 'Villa', 'approved', null);
        $this->artisan('investormart:push')->assertSuccessful();
        $this->assertDatabaseHas('im_push_outbox', ['ticket' => 'ticket1']);
        Http::assertSent(fn ($request) => $request->hasHeader('Authorization', 'Bearer test-key') && $request[0]['to'] === 'ExponentPushToken[device1]');
        $this->travel(16)->minutes();
        $this->artisan('investormart:push')->assertSuccessful();
        $this->assertDatabaseCount('im_push_devices', 0);
        $this->assertDatabaseCount('im_push_outbox', 0);
    }
}
