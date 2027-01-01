<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private function fields(Blueprint $t): void
    {
        $t->string('capacity_status', 20)->default('eligible')->index();
        $t->string('slot_type', 12)->nullable();
        $t->dateTime('slot_start')->nullable();
        $t->dateTime('slot_end')->nullable()->index();
        $t->dateTime('free_until')->nullable();
    }

    public function up(): void
    {
        Schema::create('im_property_terms', function (Blueprint $t) {
            $t->engine = 'InnoDB';
            $t->unsignedBigInteger('pro_id')->primary();
            $this->fields($t);
        });
        $columns = ['pro_id', 'capacity_status', 'slot_type', 'slot_start', 'slot_end', 'free_until'];
        DB::table('im_property_terms')->insertUsing($columns, DB::table('property')->select($columns)
            ->whereNotNull('slot_type')->orWhere('capacity_status', '!=', 'eligible'));
        Schema::table('property', function (Blueprint $t) {
            if (DB::getDriverName() === 'sqlite') {
                $t->dropIndex(['capacity_status']);
                $t->dropIndex(['slot_end']);
            }
            $t->dropColumn(['capacity_status', 'slot_type', 'slot_start', 'slot_end', 'free_until']);
        });
    }

    public function down(): void
    {
        Schema::table('property', fn (Blueprint $t) => $this->fields($t));
        foreach (DB::table('im_property_terms')->cursor() as $term) {
            DB::table('property')->where('pro_id', $term->pro_id)->update((array) $term);
        }
        Schema::drop('im_property_terms');
    }
};
