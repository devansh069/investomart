<?php

namespace Tests\Feature\Api\V1;

use App\Models\Account;
use App\Services\Listings\LegacyMedia;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PropertyPhotoTest extends TestCase
{
    use RefreshDatabase;

    private function photo(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('test image.png', base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
        ));
    }

    public function test_profile_photos_are_saved_independently_for_each_account(): void
    {
        $s3 = Storage::fake('s3');
        $backup = Storage::fake('local');
        $url = '/api/v1/me/photo';
        $this->postJson($url)->assertUnauthorized();
        $client = Account::create(['phone' => '9876543210', 'role' => 'client']);
        $builder = Account::create(['phone' => '9876543211', 'role' => 'builder']);
        foreach ([$client, $builder] as $account) {
            Sanctum::actingAs($account);
            $this->postJson($url, ['kind' => 'avatar', 'image' => UploadedFile::fake()->createWithContent('fake.png', 'bad')])->assertUnprocessable();
            foreach (['avatar', 'cover', 'avatar'] as $kind) {
                $previous = $account->{$kind.'_url'};
                $result = $this->postJson($url, ['kind' => $kind, 'image' => $this->photo(), 'account_id' => $builder->id])->assertOk();
                $photo = $result->json('data.account.'.$kind.'_url');
                $this->assertNotSame($previous, $photo);
                $key = ltrim(parse_url($photo, PHP_URL_PATH), '/');
                $this->assertStringStartsWith('profile_folder/'.$kind.'s/', $key);
                $s3->assertExists($key);
                $backup->assertExists($key);
                $this->assertSame($photo, $account->fresh()->{$kind.'_url'});
            }
        }
        $this->assertNotSame($client->fresh()->avatar_url, $builder->fresh()->avatar_url);
        $this->assertNotSame($client->fresh()->cover_url, $builder->fresh()->cover_url);
    }

    public function test_failed_profile_upload_preserves_existing_photo(): void
    {
        $backup = Storage::fake('local');
        Storage::shouldReceive('disk')->with('local')->andReturn($backup);
        Storage::shouldReceive('disk')->with('s3')->andReturnSelf();
        Storage::shouldReceive('putFileAs')->once()->andReturn(false);
        $owner = Account::create(['phone' => '9876543210', 'role' => 'client', 'cover_url' => 'https://example.org/old.jpg']);
        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/me/photo', ['kind' => 'cover', 'image' => $this->photo()])->assertStatus(503);
        $this->assertSame('https://example.org/old.jpg', $owner->fresh()->cover_url);
        $this->assertEmpty($backup->allFiles('profile_folder'));
    }

    public function test_mobile_upload_saves_public_object_and_backup_and_returns_only_the_filename(): void
    {
        $s3 = Storage::fake('s3');
        $local = Storage::fake('property_backup');
        $path = '/api/v1/provider/property-media';
        $this->postJson($path)->assertUnauthorized();
        Sanctum::actingAs(Account::create(['phone' => '9876543210', 'legacy_user_id' => 9, 'role' => 'builder'])->refresh());
        $this->postJson($path, ['image' => UploadedFile::fake()->createWithContent('fake.png', 'bad')])->assertUnprocessable();
        $name = $this->postJson($path, ['image' => $this->photo()])->assertCreated()->json('data.filename');
        $this->assertMatchesRegularExpression('/^9-[a-f0-9-]+\.png$/', $name);
        $key = 'property_folder/property_gallary/'.$name;
        $s3->assertExists($key);
        $local->assertExists($key);
        $this->assertSame('public', $s3->getVisibility($key));
        $this->assertSame($s3->get($key), $local->get($key));
    }

    public function test_backup_still_runs_when_remote_storage_fails(): void
    {
        $local = Storage::fake('property_backup');
        Storage::shouldReceive('disk')->with('s3')->andReturnSelf();
        Storage::shouldReceive('putFileAs')->once()->andReturn(false);
        Storage::shouldReceive('disk')->with('property_backup')->andReturn($local);
        Sanctum::actingAs(Account::create(['phone' => '9876543210', 'legacy_user_id' => 9, 'role' => 'builder'])->refresh());
        $this->postJson('/api/v1/provider/property-media', ['image' => $this->photo()])->assertStatus(503);
        $this->assertCount(1, $local->allFiles('property_folder/property_gallary'));
    }

    public function test_mobile_listing_keeps_linked_project_photos_separate(): void
    {
        $row = (object) [
            'source' => 'mobile', 'pro_id' => 42, 'project_id' => 51, 'por_img_1' => 'villa.jpg',
        ];
        $db = $this->app['db'];
        $project = ['id' => 51, 'status' => 1, 'project_baner' => 'banner.jpg'];
        foreach ($db->getSchemaBuilder()->getColumns('project') as $column) {
            if (! $column['nullable'] && $column['default'] === null) {
                $project[$column['name']] ??= 0;
            }
        }
        $db->table('project')->insert($project);
        $db->table('project_galery')->insert(['id' => 1, 'reference_id' => 51, 'type' => 1, 'is_delete' => 0, 'galery_image' => 'project.jpg']);
        LegacyMedia::attach(collect([$row]));
        $this->assertCount(1, $row->projectMedia['gallery']);
        $this->assertSame(LegacyMedia::urls('villa.jpg'), LegacyMedia::images($row));
    }

    public function test_legacy_urls_keep_existing_keys_and_resolve_plans_and_lists(): void
    {
        $base = 'https://investormart.s3.ap-south-1.amazonaws.com/';
        config(['investormart.legacy_media_base_url' => $base]);
        $row = (object) [
            'por_baner' => 'house.jpg', 'por_img_1' => 'a b.jpg,https://example.com/b.png',
            'por_img_2' => 'properties/mobile/9/old.jpg', 'por_img_6' => 'site.png',
            'por_img_7' => 'floor.webp', 'pro_locmap' => 'map.jpg',
        ];
        $this->assertSame([
            $base.'property_folder/prperty_baner/house.jpg',
            $base.'property_folder/property_gallary/a%20b.jpg', 'https://example.com/b.png',
            $base.'properties/mobile/9/old.jpg', $base.'property_folder/property_plan/site.png',
            $base.'property_folder/property_floorplan/floor.webp', $base.'property_folder/propety_map/map.jpg',
        ], LegacyMedia::images($row));
    }

    public function test_legacy_media_skips_missing_project_columns(): void
    {
        $schema = $this->app['db']->getSchemaBuilder();
        $schema->table('project', fn ($table) => $table->dropColumn('project_siteb'));

        $row = (object) ['source' => 'web', 'pro_id' => 42, 'project_id' => 52];
        $project = ['id' => 52, 'status' => 1, 'project_baner' => 'banner.jpg'];
        foreach ($schema->getColumns('project') as $column) {
            if (! $column['nullable'] && $column['default'] === null) {
                $project[$column['name']] ??= 0;
            }
        }
        $this->app['db']->table('project')->insert($project);

        LegacyMedia::attach(collect([$row]));

        $this->assertArrayHasKey('project_baner', $row->projectMedia);
        $this->assertArrayNotHasKey('project_siteb', $row->projectMedia);
    }
}
