<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('property', function (Blueprint $table): void {
            // The SQLite legacy schema already stores mobile_status as text.
            if (DB::getDriverName() === 'mysql') {
                $table->enum('mobile_status', ['pending', 'approved', 'rejected', 'paused', 'archived', 'changes_requested'])->nullable()->change();
            }
            $table->unsignedInteger('review_version')->default(0);
            $table->unsignedBigInteger('reviewed_by_account_id')->nullable();
        });
        Schema::table('property_status_history', function (Blueprint $table): void {
            $table->unsignedBigInteger('acted_by_account_id')->nullable();
        });
    }

    public function down(): void
    {
        DB::table('property')->where('mobile_status', 'changes_requested')->update(['mobile_status' => 'pending', 'status' => 0]);
        Schema::table('property_status_history', fn (Blueprint $table) => $table->dropColumn('acted_by_account_id'));
        Schema::table('property', function (Blueprint $table): void {
            if (DB::getDriverName() === 'mysql') {
                $table->enum('mobile_status', ['pending', 'approved', 'rejected', 'paused', 'archived'])->nullable()->change();
            }
            $table->dropColumn(['review_version', 'reviewed_by_account_id']);
        });
    }
};
