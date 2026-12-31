<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('im_inquiries', function (Blueprint $table) {
            $table->timestamp('provider_read_at')->nullable();
            $table->timestamp('visit_confirmed_at')->nullable();
            $table->timestamp('client_read_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('im_inquiries', fn (Blueprint $table) => $table->dropColumn(['provider_read_at', 'visit_confirmed_at', 'client_read_at']));
    }
};
