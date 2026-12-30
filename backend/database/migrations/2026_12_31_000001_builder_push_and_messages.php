<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('im_push_devices', function (Blueprint $table) {
            $table->engine = 'InnoDB';
            $table->id();
            $table->foreignId('session_id')->unique()->constrained('app_personal_access_tokens')->cascadeOnDelete();
            $table->string('token', 200)->unique();
            $table->string('platform', 10);
            $table->timestamps();
        });
        Schema::create('im_push_outbox', function (Blueprint $table) {
            $table->engine = 'InnoDB';
            $table->id();
            $table->foreignId('device_id')->constrained('im_push_devices')->cascadeOnDelete();
            $table->json('payload');
            $table->string('ticket')->nullable();
            $table->unsignedInteger('attempts')->default(0);
            $table->timestamp('available_at')->index();
            $table->timestamps();
        });
        Schema::create('im_inquiry_messages', function (Blueprint $table) {
            $table->engine = 'InnoDB';
            $table->id();
            $table->foreignUuid('inquiry_id')->constrained('im_inquiries')->cascadeOnDelete();
            $table->foreignId('sender_id')->constrained('im_accounts')->cascadeOnDelete();
            $table->text('body');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('im_inquiry_messages');
        Schema::dropIfExists('im_push_outbox');
        Schema::dropIfExists('im_push_devices');
    }
};
