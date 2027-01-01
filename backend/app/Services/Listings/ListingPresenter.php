<?php

namespace App\Services\Listings;

use App\Models\Account;
use App\Models\Listing;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class ListingPresenter
{
    /** @var array<string, string>|null */
    private ?array $amenityLookup = null;

    /** @var array<string, array{name: string}>|null */
    private ?array $builderLookup = null;

    /** @var array<string, array<string, mixed>>|null */
    private ?array $userLookup = null;

    /** @var array<string, string>|null */
    private ?array $unitLookup = null;

    /** @return array<string, mixed> */
    public function native(Listing $listing): array
    {
        $listing->loadMissing(['provider', 'media']);
        $images = $listing->media->map(fn ($media): ?string => $media->url ?: $this->mediaUrl($media->object_key))->filter()->values()->all();
        $primary = $listing->primary_image_url ?: ($images[0] ?? null);
        $details = $listing->details ?? [];
        foreach ($details as $key => $value) {
            if (preg_match('/phone|mobile|whatsapp|email|contact|website/i', $key)) {
                unset($details[$key]);
            } elseif (is_string($value) && $key !== 'video_url') {
                $details[$key] = PublicProvider::text($value);
            }
        }

        return [
            'id' => 'native:'.$listing->id,
            'source' => 'native',
            'source_id' => $listing->id,
            'reference' => $listing->reference,
            'read_only' => false,
            'title' => $listing->title,
            'provider' => PublicProvider::make($listing->provider),
            'type' => $listing->property_type,
            'listing_type' => $listing->listing_type,
            'bhk' => $this->bedrooms($listing->bedrooms),
            'bedrooms_label' => $listing->bedrooms,
            'bathrooms' => $listing->bathrooms,
            'price' => (float) $listing->price,
            'price_display' => $this->priceDisplay((float) $listing->price, $listing->listing_type, $listing->price_period),
            'deposit' => $listing->deposit === null ? null : (float) $listing->deposit,
            'area_sqft' => $listing->area === null ? null : (float) $listing->area,
            'area_unit' => $listing->area_unit,
            'furnishing' => $listing->furnishing,
            'city' => $listing->city,
            'location' => $listing->location,
            'address' => $listing->address,
            'description' => PublicProvider::text($listing->description),
            'amenities' => $listing->amenities ?? [],
            'image_url' => $primary,
            'images' => $images,
            'status' => $this->status($listing),
            'approval_status' => $listing->approval_status,
            'provider_status' => $listing->provider_status,
            'capacity_status' => $listing->capacity_status,
            ...$this->term($listing),
            'posted_at' => $listing->created_at?->toIso8601String(),
            'views_count' => $listing->views_count,
            'inquiries_count' => 0,
            'details' => $details,
        ];
    }

    /** @param object $property @return array<string, mixed> */
    public function legacy(object $property, bool $readOnly = true): array
    {
        $galleryImages = LegacyMedia::images($property);
        $image = $galleryImages[0] ?? LegacyMedia::urls($property->por_logo ?? null, 'property_folder/propety_logo')[0] ?? null;

        $amenities = $this->legacyAmenities($property);
        $price = $this->legacyPrice($property);
        $listingTypeRaw = ($property->resolved_listing_type ?? null) ?: ($property->pro_for ?? null) ?: 'Sale';
        $listingType = str_contains(strtolower((string) $listingTypeRaw), 'rent') ? 'Rent' : 'Sale';

        $provider = $this->legacyProvider($property);
        $furnishing = $this->legacyFurnishing($property);
        $address = $this->firstNonEmpty($property->por_locationmap ?? null, $property->landmarks ?? null);
        $areaUnit = $this->legacyAreaUnit($property->por_sq1 ?? null);
        $details = $this->legacyDetails($property, $provider['builder_name']);
        unset($provider['builder_name']);

        $bhk = $this->bedrooms($this->firstNonEmpty($property->por_bed ?? null, $property->configuration ?? null));
        $hasDeposit = preg_match('/^Security Deposit: ([0-9.]+)$/', (string) ($property->por_other_pro ?? ''), $deposit);
        $bathrooms = $this->positiveNumeric($property->pro_bath ?? null);
        $areaSqft = $this->positiveNumeric($this->firstNonEmpty($property->por_size ?? null, $property->super_area ?? null));

        return [
            'id' => 'legacy_property:'.$property->pro_id,
            'source' => 'legacy_property',
            'source_id' => (string) $property->pro_id,
            'reference' => 'IM-'.$property->pro_id,
            'read_only' => $readOnly,
            ...($readOnly ? [] : [
                'review_note' => $property->rejection_reason ?? null,
                'review_version' => $property->review_version ?? 0,
            ]),
            'title' => $this->firstNonEmpty($property->pro_name ?? null, $property->proj ?? null) ?? 'Property listing',
            'provider' => $provider,
            'type' => $this->firstNonEmpty($property->resolved_property_type ?? null, $property->property_type ?? null, $property->pro_type ?? null) ?? 'Property',
            'listing_type' => $listingType,
            'bhk' => $bhk,
            'bedrooms_label' => $bhk === null ? null : $this->firstNonEmpty($property->por_bed ?? null, $property->configuration ?? null),
            'bathrooms' => $bathrooms,
            'price' => $price,
            'price_display' => $price === null ? null : $this->formatIndianPrice($price, $listingType),
            'deposit' => $hasDeposit ? (float) $deposit[1] : null,
            'area_sqft' => $areaSqft,
            'area_unit' => $areaUnit,
            'furnishing' => $furnishing,
            'city' => $this->firstNonEmpty($property->resolved_city ?? null, $property->pro_city ?? null) ?? '',
            'location' => $this->firstNonEmpty($property->resolved_location ?? null, $property->por_location ?? null) ?? '',
            'address' => $address,
            'description' => PublicProvider::text($property->por_overview ?? null),
            'amenities' => $amenities,
            'image_url' => $image,
            'images' => $galleryImages,
            'project_media' => $property->projectMedia ?? [],
            'status' => $this->legacyWorkflowStatus($property),
            'approval_status' => $this->legacyApprovalStatus($property),
            'provider_status' => in_array(($property->mobile_status ?? null), ['paused', 'archived'], true) ? $property->mobile_status : 'active',
            'capacity_status' => $property->capacity_status ?? 'eligible',
            ...$this->term($property),
            'posted_at' => $this->firstNonEmpty($property->add_time ?? null, $property->time ?? null),
            'views_count' => (int) ($property->pageview ?? 0),
            'inquiries_count' => 0,
            'details' => $details,
        ];
    }

    private function status(Listing $listing): string
    {
        if ($listing->approval_status === 'draft') {
            return 'DRAFT';
        }
        if ($listing->approval_status === 'pending') {
            return 'PENDING';
        }
        if ($listing->approval_status === 'rejected') {
            return 'REJECTED';
        }
        if ($listing->provider_status === 'archived') {
            return 'ARCHIVED';
        }
        if ($listing->provider_status === 'paused') {
            return 'PAUSED';
        }
        return $this->visibility($listing);
    }

    private function term(object $row): array
    {
        return ['slot_type'=>$row->slot_type ?? null,
            'slot_start'=>isset($row->slot_start) ? \Illuminate\Support\Carbon::parse($row->slot_start)->toIso8601String() : null,
            'slot_end'=>isset($row->slot_end) ? \Illuminate\Support\Carbon::parse($row->slot_end)->toIso8601String() : null];
    }

    private function visibility(object $row): string
    {
        if (($row->capacity_status ?? '') === 'delisted') return 'PAUSED';
        if (isset($row->slot_end) && $row->slot_end <= now()->toDateTimeString()) {
            return $row->slot_type === 'free' ? 'EXPIRED' : 'PLAN_HOLD';
        }
        return ($row->capacity_status ?? '') === 'plan_hold' ? 'PLAN_HOLD' : 'ACTIVE';
    }

    private function bedrooms(?string $value): ?int
    {
        if (preg_match('/\d+/', (string) $value, $matches) === 1) {
            $num = (int) $matches[0];

            return $num > 0 ? $num : null;
        }

        return null;
    }

    private function numeric(mixed $value): ?float
    {
        $number = preg_replace('/[^0-9.]/', '', (string) $value) ?? '';

        return $number === '' ? null : (float) $number;
    }

    private function positiveNumeric(mixed $value): ?float
    {
        $num = $this->numeric($value);

        return ($num !== null && $num > 0) ? $num : null;
    }

    private function legacyPrice(object $property): ?float
    {
        foreach ([$property->por_inr ?? null, $property->avg_price ?? null, $property->por_rent ?? null] as $candidate) {
            $stored = $this->numeric($candidate);
            if ($stored !== null && $stored > 0) {
                return $stored;
            }
        }

        $unitTotal = ((int) ($property->crore ?? 0) * 10000000)
            + ((int) ($property->lakh ?? 0) * 100000)
            + ((int) ($property->thousand ?? 0) * 1000)
            + ((int) ($property->hundred ?? 0) * 100);

        if ($unitTotal > 0) {
            return (float) $unitTotal;
        }

        $fallbackMoney = $this->numeric($property->por_money ?? null);

        return ($fallbackMoney !== null && $fallbackMoney > 100) ? $fallbackMoney : null;
    }

    private function formatIndianPrice(float $price, string $listingType): string
    {
        $suffix = strtolower($listingType) === 'rent' ? ' /month' : '';
        if ($price >= 10000000) {
            $cr = rtrim(rtrim(number_format($price / 10000000, 2, '.', ''), '0'), '.');

            return '₹'.$cr.' Cr';
        }
        if ($price >= 100000) {
            $lakh = rtrim(rtrim(number_format($price / 100000, 2, '.', ''), '0'), '.');

            return '₹'.$lakh.' Lakh';
        }

        return '₹'.number_format($price, 0, '.', ',').$suffix;
    }

    /** @return list<string> */
    private function legacyAmenities(object $property): array
    {
        $map = $this->loadAmenityLookup();
        $result = [];
        $seen = [];

        $add = static function (string $label) use (&$result, &$seen): void {
            $clean = trim(preg_replace('/\s+/', ' ', $label) ?? '');
            if ($clean === '') {
                return;
            }
            $key = strtolower($clean);
            if (! isset($seen[$key])) {
                $seen[$key] = true;
                $result[] = $clean;
            }
        };

        $rawAmenities = (string) ($property->amenities ?? '');
        foreach (explode(',', $rawAmenities) as $token) {
            $trimmed = trim($token);
            if ($trimmed === '') {
                continue;
            }
            if (ctype_digit($trimmed) && isset($map[$trimmed])) {
                $add($map[$trimmed]);
            } elseif (! ctype_digit($trimmed)) {
                $add($trimmed);
            }
        }

        $booleanColumns = [
            'garden' => 'Garden',
            'reserve_Parking' => 'Reserved Parking',
            'visitor_Parking' => 'Visitor Parking',
            'swimming' => 'Swimming Pool',
            'powerbackup' => 'Power Backup',
            'lift' => 'Lift',
            'club' => 'Club House',
            'security' => '24/7 Security',
            'gym' => 'Gym',
        ];
        foreach ($booleanColumns as $col => $label) {
            if ((int) ($property->{$col} ?? 0) > 0) {
                $add($label);
            }
        }

        return $result;
    }

    private function legacyProvider(object $property): array
    {
        $userId = trim((string) ($property->userid ?? ''));
        $provider = $this->loadUserLookup()[$userId] ?? null;
        if ($provider === null) {
            $provider = PublicProvider::make(null, null, $userId);
            $provider['phone'] = PublicProvider::mask($property->por_contact ?? null);
        }
        $builders = $this->loadBuilderLookup();

        $rawBuilder = trim((string) ($property->por_builder ?? ''));
        $isPlaceholder = in_array($rawBuilder, ['', '-1', '0', 'null', 'NULL'], true);
        $builder = (! $isPlaceholder && ctype_digit($rawBuilder) && isset($builders[$rawBuilder]))
            ? $builders[$rawBuilder]
            : null;

        $nonNumericBuilderName = (! $isPlaceholder && ! preg_match('/^-?\d+$/', $rawBuilder)) ? $rawBuilder : null;
        $builderName = $builder['name'] ?? $nonNumericBuilderName;

        // A development company is distinct from the person who posted a listing.
        $provider['builder_name'] = PublicProvider::text($builderName);
        $provider['verified'] = (int) ($property->is_verified ?? 0) === 1;

        return $provider;
    }

    private function legacyFurnishing(object $property): ?string
    {
        $raw = $this->firstNonEmpty($property->pro_ptype ?? null);
        if ($raw === null) {
            $plan = $this->firstNonEmpty($property->por_plan ?? null);
            if ($plan !== null && str_contains(strtolower($plan), 'furnish')) {
                $raw = $plan;
            }
        }
        if ($raw === null) {
            return null;
        }

        return match (strtolower($raw)) {
            'semi furnished', 'semi-furnished' => 'Semi-Furnished',
            'fully furnished', 'furnished' => 'Fully Furnished',
            'unfurnished' => 'Unfurnished',
            default => $raw,
        };
    }

    private function legacyAreaUnit(mixed $value): string
    {
        $key = trim((string) $value);
        if ($key === '') {
            return 'Sq Ft';
        }
        $units = $this->loadUnitLookup();
        if (isset($units[$key])) {
            return $units[$key];
        }

        return ctype_digit($key) ? 'Sq Ft' : $key;
    }

    /** @return array<string, mixed> */
    private function legacyDetails(object $property, ?string $builderName): array
    {
        $floor = $this->firstNonEmpty($property->floor_number ?? null);
        if ($floor === null && ! blank($property->floorNumber ?? null) && (int) $property->floorNumber > 0) {
            $floor = ! blank($property->totalFloorNumber ?? null) && (int) $property->totalFloorNumber > 0
                ? "{$property->floorNumber} out of {$property->totalFloorNumber}"
                : (string) $property->floorNumber;
        }
        if ($floor !== null && in_array(strtolower(trim($floor)), ['0', '0 out of 0'], true)) {
            $floor = null;
        }

        $parkingCount = (int) ($property->car_parking ?? 0) ?: (int) ($property->reserve_Parking ?? 0);
        $balconies = (int) ($property->pro_bal ?? 0);
        $bookingRaw = $this->firstNonEmpty($property->booking_amount ?? null);
        $bookingFormatted = ($bookingRaw !== null && ctype_digit($bookingRaw) && (int) $bookingRaw > 0)
            ? '₹'.number_format((float) $bookingRaw, 0, '.', ',')
            : ($bookingRaw !== null && $bookingRaw !== '0' ? $bookingRaw : null);

        $candidates = [
            'possession_status' => $this->firstNonEmpty($property->pro_pstatus ?? null),
            'property_age' => $this->firstNonEmpty($property->property_age ?? null),
            'floor' => $floor,
            'balconies' => $balconies > 0 ? (string) $balconies : null,
            'facing' => $this->firstNonEmpty($property->facing ?? null),
            'overlooking' => $this->firstNonEmpty($property->overlooking ?? null, $property->flat_view ?? null),
            'ownership' => $this->firstNonEmpty($property->type_of_ownership ?? null),
            'transaction_type' => $this->firstNonEmpty($property->transaction_type ?? null, $property->transactionType ?? null),
            'parking' => $parkingCount > 0 ? "{$parkingCount} Covered" : $this->firstNonEmpty($property->parking ?? null),
            'booking_amount' => $bookingFormatted,
            'price_breakup' => $this->firstNonEmpty($property->price_breakup ?? null),
            'maintenance' => $this->firstNonEmpty($property->maintenance ?? null),
            'unit_no' => $this->firstNonEmpty($property->unit_no ?? null),
            'flooring' => $this->firstNonEmpty($property->flooring ?? null),
            'water_availability' => $this->firstNonEmpty($property->water_availability ?? null),
            'electricity_status' => $this->firstNonEmpty($property->status_of_electricity ?? null),
            'additional_rooms' => $this->firstNonEmpty($property->additional_rooms ?? null),
            'project_name' => PublicProvider::text($property->proj ?? null),
            'video_url' => $this->firstNonEmpty($property->video_link ?? null),
            'builder_name' => $builderName,
            'legacy_project_id' => $property->project_id ?? $property->projid ?? null,
        ];

        if (($property->source ?? null) === 'mobile') {
            foreach ([
                'sub_type' => 'por_sub', 'configuration' => 'configuration', 'unit_size' => 'por_sq2',
                'total_floors' => 'totalFloorNumber', 'plan' => 'por_plan', 'possession_date' => 'pro_posdate',
                'completion_date' => 'completiondatem', 'available_from_month' => 'availFromMonth',
                'price_unit' => 'por_unit', 'price_per_unit' => 'ppunit', 'average_price' => 'avg_price',
                'project_area' => 'project_area', 'super_area' => 'super_area', 'total_units' => 'total_unit',
                'total_towers' => 'total_tower', 'pooja_rooms' => 'pooja_rooms', 'study_rooms' => 'study_rooms',
                'servant_rooms' => 'servant_rooms', 'other_rooms' => 'others_rooms', 'landmarks' => 'landmarks',
                'nearby_bus' => 'bus', 'nearby_railway' => 'rls', 'nearby_atm' => 'atm', 'nearby_school' => 'school',
                'nearby_hospital' => 'hospital', 'other_features' => 'por_other_feat', 'rent_details' => 'por_rent',
                'broker_excuse' => 'brokerExcuse', 'flat_view' => 'flat_view',
            ] as $label => $column) {
                $candidates[$label] = PublicProvider::text($property->{$column} ?? null);
            }
        }

        return array_filter($candidates, static fn ($val): bool => $val !== null && $val !== '');
    }

    private function firstNonEmpty(mixed ...$values): ?string
    {
        foreach ($values as $value) {
            $str = trim((string) ($value ?? ''));
            if ($str !== '') {
                return $str;
            }
        }

        return null;
    }

    /** @return array<string, string> */
    private function loadAmenityLookup(): array
    {
        if ($this->amenityLookup !== null) {
            return $this->amenityLookup;
        }
        $this->amenityLookup = [];
        if (Schema::hasTable('amenities')) {
            foreach (DB::table('amenities')->select('id', 'name')->get() as $row) {
                $this->amenityLookup[(string) $row->id] = trim((string) $row->name);
            }
        }

        return $this->amenityLookup;
    }

    /** @return array<string, array{name: string}> */
    private function loadBuilderLookup(): array
    {
        if ($this->builderLookup !== null) {
            return $this->builderLookup;
        }
        $this->builderLookup = [];
        if (Schema::hasTable('builder_img')) {
            foreach (DB::table('builder_img')->select('cid', 'cname')->get() as $row) {
                $this->builderLookup[(string) $row->cid] = [
                    'name' => trim((string) $row->cname),
                ];
            }
        }

        return $this->builderLookup;
    }

    private function loadUserLookup(): array
    {
        if ($this->userLookup !== null) {
            return $this->userLookup;
        }
        $this->userLookup = [];
        if (! Schema::hasTable('app_users')) {
            return [];
        }
        $columns = array_intersect(['id', 'name', 'company_name', 'description', 'mobile_number',
            'Mobile', 'email', 'Address', 'user_type'], Schema::getColumnListing('app_users'));
        $users = DB::table('app_users')->where('status', 1)->where('isdelete', 0)
            ->whereIn('id', DB::table('property')->select('userid')->distinct())
            ->get(array_values($columns));
        $accounts = Account::query()->whereIn('legacy_user_id', $users->pluck('id'))->where('is_active', true)
            ->get()->keyBy('legacy_user_id');
        foreach ($users as $user) {
            $this->userLookup[$user->id] = PublicProvider::make($accounts->get($user->id), $user, (string) $user->id);
        }

        return $this->userLookup;
    }

    /** @return array<string, string> */
    private function loadUnitLookup(): array
    {
        if ($this->unitLookup !== null) {
            return $this->unitLookup;
        }
        $this->unitLookup = [];
        if (Schema::hasTable('sqf')) {
            foreach (DB::table('sqf')->select('id', 'name')->get() as $row) {
                $this->unitLookup[(string) $row->id] = trim((string) $row->name);
            }
        }

        return $this->unitLookup;
    }

    private function legacyWorkflowStatus(object $property): string
    {
        return match ($property->mobile_status ?? null) {
            'changes_requested' => 'CHANGES_REQUESTED', 'rejected' => 'REJECTED', 'paused' => 'PAUSED', 'archived' => 'ARCHIVED',
            'pending' => 'PENDING', default => (int) ($property->status ?? 0) === 1 ? $this->visibility($property) : 'PENDING',
        };
    }

    private function legacyApprovalStatus(object $property): string
    {
        return ($property->mobile_status ?? null) ?: ((int) ($property->status ?? 0) === 1 ? 'approved' : 'pending');
    }

    private function priceDisplay(float $price, string $listingType, ?string $period): string
    {
        $display = '₹'.number_format($price, 0, '.', ',');

        return strtolower($listingType) === 'rent' && $period !== null ? $display.' '.$period : $display;
    }

    private function mediaUrl(?string $objectKey): ?string
    {
        if (blank($objectKey)) {
            return null;
        }

        $base = config('investormart.media_public_base_url');

        return blank($base) ? null : $base.'/'.ltrim($objectKey, '/');
    }
}
