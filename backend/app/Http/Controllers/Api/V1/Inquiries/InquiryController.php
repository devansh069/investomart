<?php

namespace App\Http\Controllers\Api\V1\Inquiries;

use App\Http\Controllers\Api\V1\ApiController;
use App\Models\Account;
use App\Models\Inquiry;
use App\Services\BuilderPush;
use App\Services\Listings\CatalogueService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class InquiryController extends ApiController
{
    public function store(Request $request, CatalogueService $catalogue): JsonResponse
    {
        /** @var Account $client */
        $client = $request->user();
        $validated = $request->validate([
            'listing_source' => ['required', Rule::in(['native', 'legacy_property'])], 'listing_id' => ['required', 'string', 'max:64'],
            'channel' => ['required', Rule::in(['form', 'whatsapp', 'call'])], 'name' => ['nullable', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:20'], 'email' => ['nullable', 'email:rfc', 'max:160'],
            'message' => ['required_if:metadata.purpose,message', 'nullable', 'string', 'max:5000'], 'move_in_date' => ['nullable', 'string', 'max:64'], 'metadata' => ['nullable', 'array'],
            'metadata.purpose' => ['sometimes', Rule::in(['enquiry', 'visit', 'message', 'callback'])],
            'metadata.visit_date' => ['required_if:metadata.purpose,visit', 'nullable', 'date_format:Y-m-d', 'after_or_equal:'.now('Asia/Kolkata')->toDateString()],
        ]);
        $listing = $catalogue->find($validated['listing_source'], $validated['listing_id']);
        if ($listing === null) {
            return $this->failure('Property not found.', 'LISTING_NOT_FOUND', 404);
        }

        // Only the catalogue may supply the uploader identity, never the client.
        $metadata = $validated['metadata'] ?? [];
        unset($metadata['uploader']);
        $metadata['property_title'] = $listing['title'];
        $metadata['purpose'] ??= $validated['channel'] === 'call' ? 'callback' : 'enquiry';
        if ($validated['listing_source'] === 'legacy_property' && ! empty($listing['provider']['type'])) {
            $metadata['uploader'] = $listing['provider']['id'];
        }

        $provider = $catalogue->resolveProvider($validated['listing_source'], $validated['listing_id']);
        if ($metadata['purpose'] === 'message') {
            abort_unless($client->role === 'client' && (($provider?->isProvider() && $provider->id !== $client->id) || (! $provider && isset($metadata['uploader']))),
                422, 'This listing has no available message recipient.');
        }
        $inquiry = Inquiry::query()->create([
            'listing_source' => $validated['listing_source'], 'listing_id' => $validated['listing_id'],
            'provider_account_id' => $provider?->id,
            'client_account_id' => $client->id, 'channel' => $validated['channel'], 'status' => 'new',
            'client_name' => $validated['name'] ?? $client->name, 'client_phone' => $validated['phone'] ?? $client->phone,
            'client_email' => $validated['email'] ?? null, 'message' => $validated['message'] ?? null,
            'move_in_date' => $validated['move_in_date'] ?? null, 'metadata' => $metadata,
        ]);

        BuilderPush::inquiry($inquiry, $listing['title']);

        return $this->success(['inquiry' => $this->present($inquiry, $listing)], 'Your enquiry has been recorded.', 201);
    }

    public function mine(Request $request, CatalogueService $catalogue): JsonResponse
    {
        $items = Inquiry::select('im_inquiries.*')->selectSub(
            DB::table('im_inquiry_messages')->select('body')->whereColumn('inquiry_id', 'im_inquiries.id')
                ->latest('id')->limit(1), 'last_message'
        )->where('client_account_id', $request->user()->id)->where('metadata->purpose', 'message')
            ->latest('updated_at')->get();

        return $this->success(['inquiries' => $items->map(fn ($item) => $this->present($item, $catalogue->find($item->listing_source, $item->listing_id)) + ['last_message' => $item->last_message])]);
    }

    private function thread(Request $request, string $id): Inquiry
    {
        $account = $request->user()->id;

        return Inquiry::whereKey($id)->where('metadata->purpose', 'message')
            ->where(fn ($q) => $q->where('provider_account_id', $account)->orWhere('client_account_id', $account))
            ->firstOrFail();
    }

    public function messages(Request $request, string $id): JsonResponse
    {
        $thread = $this->thread($request, $id);
        $messages = DB::table('im_inquiry_messages')->where('inquiry_id', $thread->id)
            ->orderBy('id')->get()->map(fn ($row) => [
                'id' => (string) $row->id, 'text' => $row->body,
                'sender' => $row->sender_id == $request->user()->id ? 'me' : 'other',
                'time' => Carbon::parse($row->created_at)->toIso8601String(),
            ]);

        return $this->success(['messages' => $messages]);
    }

    public function send(Request $request, string $id, CatalogueService $catalogue): JsonResponse
    {
        $thread = $this->thread($request, $id);
        abort_unless($request->user()->role === 'client' && $thread->client_account_id == $request->user()->id, 403);
        $owner = $catalogue->resolveProvider($thread->listing_source, $thread->listing_id);
        $listing = $catalogue->find($thread->listing_source, $thread->listing_id);
        $pending = ! $thread->provider_account_id && ! $owner && isset($thread->metadata['uploader'])
            && $thread->metadata['uploader'] === ($listing['provider']['id'] ?? null);
        abort_unless($listing && ($pending || ($owner && $owner->id == $thread->provider_account_id && $owner->isProvider())), 409, 'The listing provider has changed.');
        $text = $request->validate(['text' => ['required', 'string', 'max:5000']])['text'];
        $sender = $request->user()->id;
        DB::table('im_inquiry_messages')->insert([
            'inquiry_id' => $id, 'sender_id' => $sender, 'body' => $text, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $thread->forceFill(['provider_read_at' => null, 'updated_at' => now()])->save();
        BuilderPush::inquiry($thread, $listing['title'] ?? null, true);

        return $this->messages($request, $id);
    }

    public function alerts(Request $request): JsonResponse
    {
        $user = $request->user();
        $provider = $user->isProvider();
        $query = Inquiry::query();
        if ($provider) {
            $query->where('provider_account_id', $user->id)->latest('updated_at');
        } else {
            $query->where('client_account_id', $user->id)->whereNotNull('visit_confirmed_at')->latest('visit_confirmed_at');
        }
        $rows = $query->get(['id', 'listing_id', 'listing_source', 'metadata', 'channel', 'provider_read_at', 'client_read_at', 'updated_at', 'visit_confirmed_at']);
        $legacyTitles = DB::table('property')->whereIn('pro_id', $rows->where('listing_source', 'legacy_property')->pluck('listing_id'))->pluck('pro_name', 'pro_id');
        $items = $rows->map(function ($item) use ($provider, $legacyTitles) {
            $purpose = $provider ? ($item->metadata['purpose'] ?? ($item->channel === 'call' ? 'callback' : 'enquiry')) : 'visit_accepted';

            return [
                'id' => $item->id, 'event' => $purpose,
                'title' => match ($purpose) {
                    'visit' => 'Visit request', 'visit_accepted' => 'Visit confirmed', 'callback' => 'Contact request',
                    'message' => 'New message', default => 'Property enquiry',
                },
                'property' => $item->metadata['property_title'] ?? $legacyTitles[$item->listing_id] ?? 'Property #'.$item->listing_id,
                'date' => $item->metadata['visit_date'] ?? null,
                'time' => $provider ? $item->updated_at->toIso8601String() : Carbon::parse($item->visit_confirmed_at)->toIso8601String(),
                'unread' => ! ($provider ? $item->provider_read_at : $item->client_read_at),
            ];
        });

        return $this->success(['alerts' => $items]);
    }

    public function read(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        $q = DB::table('im_inquiries')->where('id', $id);
        if ($user->isProvider()) {
            $q->where('provider_account_id', $user->id)->update(['provider_read_at' => now()]);
        } else {
            $q->where('client_account_id', $user->id)->whereNotNull('visit_confirmed_at')->update(['client_read_at' => now()]);
        }

        return $this->success([]);
    }

    public function providerIndex(Request $request, CatalogueService $catalogue): JsonResponse
    {
        $inquiries = Inquiry::query()->where('provider_account_id', $request->user()->id)->latest('updated_at')->get();

        return $this->success(['inquiries' => $inquiries->map(fn (Inquiry $inquiry) => $this->present($inquiry, $catalogue->find($inquiry->listing_source, $inquiry->listing_id)))->values()]);
    }

    public function updateStatus(Request $request, string $id, CatalogueService $catalogue): JsonResponse
    {
        $validated = $request->validate(['status' => ['required', Rule::in(['new', 'contacted', 'site_visit', 'interested', 'accepted', 'closed'])]]);
        $inquiry = Inquiry::query()->whereKey($id)->where('provider_account_id', $request->user()->id)->first();
        abort_if($inquiry === null, 404, 'Inquiry not found.');
        if ($validated['status'] === 'accepted') {
            abort_unless(($inquiry->metadata['purpose'] ?? '') === 'visit', 422, 'Only visit requests can be confirmed.');
            $title = $inquiry->metadata['property_title'] ?? $catalogue->find($inquiry->listing_source, $inquiry->listing_id)['title'] ?? 'Property #'.$inquiry->listing_id;
            $metadata = array_merge($inquiry->metadata, ['property_title' => $title]);
            DB::transaction(function () use ($inquiry, $metadata, $title) {
                $changed = Inquiry::whereKey($inquiry->id)->whereNull('visit_confirmed_at')
                    ->where('provider_account_id', $inquiry->provider_account_id)
                    ->update(['status' => 'accepted', 'visit_confirmed_at' => now(), 'provider_read_at' => now(),
                        'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR)]);
                if ($changed) {
                    BuilderPush::visitAccepted($inquiry, $title);
                }
            });
        } else {
            abort_if($inquiry->visit_confirmed_at, 409, 'Visit already confirmed.');
            $inquiry->update(['status' => $validated['status'], 'contacted_at' => $validated['status'] === 'contacted' ? now() : $inquiry->contacted_at]);
        }

        return $this->success(['inquiry' => $this->present($inquiry->fresh(), null)]);
    }

    /** @param array<string, mixed>|null $listing @return array<string, mixed> */
    public function present(Inquiry $inquiry, ?array $listing): array
    {
        return [
            'id' => $inquiry->id, 'listing_source' => $inquiry->listing_source, 'listing_id' => $inquiry->listing_id,
            'channel' => $inquiry->channel, 'status' => strtoupper($inquiry->status), 'customer_name' => $inquiry->client_name,
            'customer_phone' => $inquiry->client_phone, 'customer_email' => $inquiry->client_email, 'message' => $inquiry->message,
            'purpose' => $inquiry->metadata['purpose'] ?? ($inquiry->channel === 'call' ? 'callback' : 'enquiry'),
            'visit_date' => $inquiry->metadata['visit_date'] ?? null,
            'move_in_date' => $inquiry->move_in_date, 'created_at' => $inquiry->created_at?->toIso8601String(),
            'property' => $listing, 'property_title' => $inquiry->metadata['property_title'] ?? null,
        ];
    }
}
