<?php

namespace App\Services\Listings;

use App\Models\Account;

final class PublicProvider
{
    public static function mask(?string $value): ?string
    {
        $value = trim((string) $value);
        if ($value === '') {
            return null;
        }

        if (preg_match('/^[^@\s]+@([\w.-]+\.[a-z]{2,})$/iu', $value, $matches)) {
            return 'xxxx@'.$matches[1];
        }

        return mb_substr($value, 0, max(0, mb_strlen($value) - 4)).'xxxx';
    }

    public static function text(?string $value): ?string
    {
        if (! filled($value)) {
            return null;
        }
        $plain = trim(strip_tags(html_entity_decode($value, ENT_QUOTES | ENT_HTML5, 'UTF-8')));

        return preg_replace_callback(
            '~[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:https?://|www\.)\S+|\+?\d(?:[\s().-]*\d){6,}~iu',
            static fn (array $m) => self::mask($m[0]), $plain
        );
    }

    public static function make(?Account $account, ?object $legacy = null, ?string $legacyId = null): array
    {
        $legacyId ??= $account?->legacy_user_id;
        $profile = $account?->profile ?? [];
        $type = $account?->provider_type ?: ($legacy->user_type ?? $account?->role);
        $company = self::text($account?->company_name ?: ($legacy->company_name ?? null));
        $name = self::text($account?->name ?: ($legacy->name ?? null));
        $bio = $profile['bio'] ?? $profile['about'] ?? $profile['description'] ?? $legacy->description ?? null;
        $logo = $account?->avatar_url ?? $profile['logo_url'] ?? null;
        $contacts = [
            'WhatsApp' => $profile['whatsapp'] ?? null,
            'Website' => $profile['website'] ?? $profile['website_url'] ?? null,
            'Office' => $profile['address'] ?? $legacy->Address ?? null,
            'Alternate phone' => $profile['alternate_phone'] ?? $legacy->Mobile ?? null,
        ];
        $masked = [];
        foreach ($contacts as $label => $value) {
            if (is_string($value) && filled($value)) {
                $masked[$label] = self::mask($value);
            }
        }

        return [
            'id' => $legacyId ? 'legacy:'.$legacyId : ($account ? 'account:'.$account->id : ''),
            'available' => $account !== null || $legacy !== null,
            'name' => $name ?: $company ?: 'Provider profile unavailable',
            'company' => $company,
            'type' => $type,
            'tagline' => is_string($profile['tagline'] ?? null) ? self::text($profile['tagline']) : null,
            'bio' => is_string($bio) ? self::text($bio) : null,
            'cover_url' => $account?->isProvider() ? $account->cover_url : null,
            'logo_url' => is_string($logo) && str_starts_with($logo, 'https://') ? $logo : null,
            'phone' => self::mask($account?->phone ?: ($legacy->mobile_number ?? null)),
            'email' => self::mask($account?->email ?: ($legacy->email ?? null)),
            'contacts' => (object) $masked,
            'verified' => $account?->phone_verified_at !== null,
        ];
    }
}
