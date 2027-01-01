<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const READ_INDEXES = [
        'enquiry1' => ['idx_enq_is_read', ['is_read']],
        'project_review' => ['idx_rev_status_read', ['status', 'is_read']],
        'project' => ['idx_proj_read_status', ['is_read', 'status']],
        'property' => ['idx_prop_read_status', ['is_read', 'status']],
    ];

    public function up(): void
    {
        if (! Schema::hasTable('luxury_categories')) {
            Schema::create('luxury_categories', function (Blueprint $table): void {
                $table->engine = 'InnoDB';
                $table->charset = 'utf8mb4';
                $table->integer('id', true);
                $table->string('name', 150);
                $table->string('slug', 180);
                $table->integer('sort_order')->default(0);
                $table->boolean('status')->default(true);
                $table->timestamp('created_at')->nullable()->useCurrent();
                $table->index('slug', 'idx_slug');
                $table->index('status', 'idx_status');
            });
        }

        Schema::table('project', function (Blueprint $table): void {
            if (! Schema::hasColumn('project', 'luxury_cat_id')) {
                $table->integer('luxury_cat_id')->default(0)->after('category');
            }
            if (! Schema::hasIndex('project', 'idx_luxury_cat_id')) {
                $table->index('luxury_cat_id', 'idx_luxury_cat_id');
            }
        });

        foreach (self::READ_INDEXES as $name => [$index, $columns]) {
            Schema::table($name, function (Blueprint $table) use ($name, $index, $columns): void {
                // Older legacy dumps predate the website's read flags.
                if (! Schema::hasColumn($name, 'is_read')) {
                    $table->boolean('is_read')->default(false);
                }
                if (! Schema::hasIndex($name, $index)) {
                    $table->index($columns, $index);
                }
            });
        }
    }

    public function down(): void
    {
        // Preserve shared website data, including pre-existing categories and read flags.
        foreach (self::READ_INDEXES as $name => [$index]) {
            if (Schema::hasIndex($name, $index)) {
                Schema::table($name, fn (Blueprint $table) => $table->dropIndex($index));
            }
        }
        if (Schema::hasIndex('project', 'idx_luxury_cat_id')) {
            Schema::table('project', fn (Blueprint $table) => $table->dropIndex('idx_luxury_cat_id'));
        }
    }
};
