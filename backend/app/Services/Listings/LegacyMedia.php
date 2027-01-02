<?php

namespace App\Services\Listings;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

final class LegacyMedia
{
    private const PROJECT_FIELDS = [
        'project_baner', 'spotlight_baner', 'project_site', 'project_siteb',
        'location_plan', 'payment_plan', 'project_logo', 'project_rera_qr_code', 'brochure',
    ];

    /** Batch related media so the catalogue never needs one query per listing. */
    public static function attach(Collection $rows): Collection
    {
        if ($rows->isEmpty()) {
            return $rows;
        }
        $projectColumns = Schema::hasTable('project')
            ? array_values(array_intersect(self::PROJECT_FIELDS, Schema::getColumnListing('project')))
            : [];
        $projectIds = $rows->pluck('project_id')->filter()->unique();
        $projects = ($projectIds->isNotEmpty() && Schema::hasTable('project'))
            ? DB::table('project')->where('status', 1)
                ->whereIn('id', $projectIds)
                ->get(['id', ...$projectColumns])->keyBy('id')
            : collect();
        $gallery = Schema::hasTable('project_galery')
            ? DB::table('project_galery')->where('is_delete', 0)
                ->where(function ($q) use ($rows, $projects) {
                    $q->where(fn ($q) => $q->where('type', 2)->whereIn('reference_id', $rows->pluck('pro_id')))
                        ->orWhere(fn ($q) => $q->where('type', 1)->whereIn('reference_id', $projects->keys()));
                })->orderBy('id')->get(['type', 'reference_id', 'galery_image'])
                ->groupBy(fn ($item) => $item->type.':'.$item->reference_id)
            : collect();

        foreach ($rows as $row) {
            $row->projectMedia = [];
            $project = $projects->get($row->project_id);
            if ($project) {
                foreach ($projectColumns as $field) {
                    $folder = $field === 'brochure' ? 'project/brochure' : 'project_folder/'.$field;
                    $row->projectMedia[$field] = self::urls($project->{$field} ?? null, $folder);
                }
            }
            $row->galleryMedia = [];
            foreach ($gallery->get('2:'.$row->pro_id, []) as $item) {
                array_push($row->galleryMedia, ...self::urls($item->galery_image, 'galery_image'));
            }
            if ($project) {
                $row->projectMedia['gallery'] = [];
                foreach ($gallery->get('1:'.$row->project_id, []) as $item) {
                    array_push($row->projectMedia['gallery'], ...self::urls($item->galery_image, 'galery_image'));
                }
            }
        }
        return $rows;
    }

    public static function images(object $row): array
    {
        $images = self::urls($row->por_baner ?? null, 'property_folder/prperty_baner');
        for ($i = 1; $i <= 7; $i++) {
            $folder = ($row->source ?? '') === 'mobile' ? null : match ($i) {
                6 => 'property_folder/property_plan',
                7 => 'property_folder/property_floorplan',
                default => null,
            };
            array_push($images, ...self::urls($row->{'por_img_'.$i} ?? null, $folder));
        }
        if (preg_match('/\.(jpg|jpeg|png|webp|gif)(\?.*)?$/i', (string) ($row->pro_locmap ?? ''))) {
            array_push($images, ...self::urls($row->pro_locmap, 'property_folder/propety_map'));
        }
        array_push($images, ...($row->galleryMedia ?? []));
        // Mobile listings have their own photo set, independent of the selected project.
        if (($row->source ?? '') !== 'mobile') {
            foreach (['gallery', 'project_baner', 'spotlight_baner', 'project_site', 'project_siteb', 'location_plan', 'payment_plan'] as $field) {
                array_push($images, ...($row->projectMedia[$field] ?? []));
            }
        }

        return array_values(array_unique(array_filter($images, fn ($url) => ! preg_match('/\.pdf($|\?)/i', $url))));
    }

    public static function urls(?string $value, ?string $folder = null): array
    {
        $base = rtrim(config('investormart.legacy_media_base_url'), '/');
        $folder ??= config('investormart.legacy_property_media_prefix');
        $urls = [];
        foreach (explode(',', (string) $value) as $item) {
            $file = trim($item);
            if ($file === '' || $file === '0') {
                continue;
            }
            if (preg_match('~^https?://~i', $file)) {
                $urls[] = $file;
                continue;
            }
            $file = ltrim($file, '/');
            $key = str_contains($file, '/') ? $file : $folder.'/'.$file;
            $urls[] = $base.'/'.implode('/', array_map(fn ($part) => rawurlencode(rawurldecode($part)), explode('/', $key)));
        }
        return $urls;
    }
}
