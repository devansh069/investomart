<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $this->price(1999);
    }

    public function down(): void
    {
        $this->price(2000);
    }

    private function price(int $rupees): void
    {
        $plan = DB::table('im_listing_plans')->where('code', 'premium_100');
        $metadata = json_decode($plan->value('metadata') ?? '{}', true);
        $metadata['display_price'] = $rupees;
        $plan->update(['price_paise' => $rupees * 100, 'metadata' => json_encode($metadata)]);
    }
};
