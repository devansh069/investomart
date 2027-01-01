<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('im_provider_subscriptions', function (Blueprint $table): void {
            $table->string('google_token_hash', 64)->nullable()->unique()->after('apple_environment');
            $table->text('google_purchase_token')->nullable()->after('google_token_hash');
            $table->string('google_order_id', 80)->nullable()->after('google_purchase_token');
        });
    }

    public function down(): void
    {
        Schema::table('im_provider_subscriptions', function (Blueprint $table): void {
            $table->dropUnique(['google_token_hash']);
            $table->dropColumn(['google_token_hash', 'google_purchase_token', 'google_order_id']);
        });
    }
};
