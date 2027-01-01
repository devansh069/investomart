<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('im_accounts', fn (Blueprint $t) => $t->uuid('apple_listing_token')->nullable()->unique());
        Schema::table('im_provider_subscriptions', function (Blueprint $t) {
            $t->string('apple_transaction', 40)->nullable()->unique();
            $t->string('apple_environment', 16)->nullable();
        });
        foreach (['property', 'im_listings'] as $table) {
            Schema::table($table, function (Blueprint $t) use ($table) {
                if ($table === 'property') {
                    $t->string('capacity_status', 20)->default('eligible')->index();
                }
                $t->string('slot_type', 12)->nullable();
                $t->dateTime('slot_start')->nullable();
                $t->dateTime('slot_end')->nullable()->index();
                $t->dateTime('free_until')->nullable();
            });
        }
        $this->prices(10);
    }

    private function prices(int $offset): void
    {
        foreach ([20, 50, 100, 200] as $total) {
            DB::table('im_listing_plans')->where('code', 'premium_'.$total)->update(['additional_slots' => $total - $offset]);
        }
    }

    public function down(): void
    {
        $this->prices(0);
        Schema::table('im_accounts', fn (Blueprint $t) => $t->dropColumn('apple_listing_token'));
        Schema::table('im_provider_subscriptions', fn (Blueprint $t) => $t->dropColumn(['apple_transaction', 'apple_environment']));
        foreach (['property', 'im_listings'] as $table) {
            Schema::table($table, function (Blueprint $t) use ($table) {
                $t->dropColumn(['slot_type', 'slot_start', 'slot_end', 'free_until']);
                if ($table === 'property') {
                    $t->dropColumn('capacity_status');
                }
            });
        }
    }
};
