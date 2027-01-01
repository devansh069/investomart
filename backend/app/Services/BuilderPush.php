<?php

namespace App\Services;

use App\Models\Account;
use App\Models\Inquiry;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class BuilderPush
{
    public static function devices(): Builder
    {
        return DB::table('im_push_devices as d')
            ->join('app_personal_access_tokens as s', 's.id', '=', 'd.session_id')
            ->join('im_accounts as a', 'a.id', '=', 's.tokenable_id')
            ->where('s.tokenable_type', (new Account)->getMorphClass())
            ->where('s.created_at', '>', now()->subMinutes(config('sanctum.expiration')))
            ->where(fn ($q) => $q->whereNull('s.expires_at')->orWhere('s.expires_at', '>', now()))
            ->where('a.is_active', true)->whereIn('a.role', ['builder', 'broker', 'owner', 'client']);
    }

    public static function legacyReview(int $id, string $decision, ?string $reason): void
    {
        if (! config('push.enabled')) {
            return;
        }
        $row = DB::table('property')->where('pro_id', $id)->first(['userid', 'pro_name']);
        if (! $row || ! (int) $row->userid) {
            return;
        }
        $owner = Account::where('legacy_user_id', $row->userid)->value('id');
        self::review($owner, 'legacy_property:'.$id, $row->pro_name, $decision, $reason);
    }

    public static function review(?int $owner, string $id, ?string $name, string $decision, ?string $reason): void
    {
        $title = match ($decision) {
            'approved' => 'Property approved',
            'rejected' => 'Property rejected',
            'changes_requested' => 'Property edits requested',
            default => null,
        };
        if (! $title) {
            return;
        }
        $body = self::plainText($name) ?: 'Your property';
        $reason = self::plainText($reason);
        if ($decision !== 'approved' && $reason) {
            $body .= ' — '.$reason;
        }
        self::enqueue($owner, $title, $body, ['event' => $decision, 'propertyId' => $id, 'tab' => 'listings']);
    }

    public static function inquiry(Inquiry $inquiry, ?string $name, bool $reply = false): void
    {
        if ($inquiry->client_account_id == $inquiry->provider_account_id) {
            return;
        }
        $event = $reply ? 'message' : ($inquiry->metadata['purpose'] ?? ($inquiry->channel === 'call' ? 'callback' : 'enquiry'));
        $title = match ($event) {
            'callback' => 'New callback request',
            'visit' => 'New site visit request',
            'message' => 'New message',
            default => 'New enquiry',
        };
        $body = self::plainText($name) ?: 'Open your enquiries for details.';
        if ($event === 'visit' && isset($inquiry->metadata['visit_date'])) {
            $body .= ' — '.$inquiry->metadata['visit_date'];
        }
        self::enqueue($inquiry->provider_account_id, $title, $body, [
            'event' => $event, 'inquiryId' => $inquiry->id, 'tab' => 'inquiries',
        ]);
    }

    public static function message(Inquiry $thread, string $title, bool $fromProvider): void
    {
        self::enqueue($fromProvider ? $thread->client_account_id : $thread->provider_account_id,
            'New message', self::plainText($title), [
                'event' => 'message', 'inquiryId' => $thread->id, 'tab' => $fromProvider ? 'notifications' : 'inquiries',
            ]);
    }

    public static function visitAccepted(Inquiry $inquiry, string $property): void
    {
        self::enqueue($inquiry->client_account_id, 'Visit confirmed',
            self::plainText($property).' — '.($inquiry->metadata['visit_date'] ?? ''), [
                'event' => 'visit_accepted', 'inquiryId' => $inquiry->id, 'tab' => 'notifications',
            ]);
    }

    private static function plainText(?string $text): string
    {
        return Str::squish(preg_replace(
            '/[#*0-9]\x{FE0F}?\x{20E3}|[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}][\x{FE0F}\x{200D}\x{E0020}-\x{E007F}]*/u',
            ' ', $text ?? ''
        ));
    }

    private static function enqueue(?int $owner, string $title, string $body, array $data): void
    {
        if (! $owner || ! config('push.enabled')) {
            return;
        }
        $data['accountId'] = (string) $owner;
        $payload = json_encode(['title' => $title, 'body' => Str::limit($body, 230), 'data' => $data,
            'channelId' => 'builder', 'sound' => 'default', 'priority' => 'high', 'ttl' => 86400], JSON_THROW_ON_ERROR);
        try {
            $query = self::devices()->where('a.id', $owner);
            if ($data['tab'] !== 'notifications') {
                $query->where('a.role', '!=', 'client');
            }
            foreach ($query->pluck('d.id') as $device) {
                DB::table('im_push_outbox')->insert(['device_id' => $device, 'payload' => $payload,
                    'created_at' => now(), 'updated_at' => now(), 'available_at' => now()]);
            }
        } catch (\Throwable $error) {
            // A device may be removed concurrently. Never ask the sender to repeat a saved enquiry.
            report($error);
        }
    }
}
