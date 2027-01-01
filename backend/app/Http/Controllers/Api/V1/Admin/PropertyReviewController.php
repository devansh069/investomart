<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\V1\ApiController;
use App\Services\BuilderPush;
use App\Services\Listings\LegacyPropertyService;
use App\Services\Listings\ListingPresenter;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class PropertyReviewController extends ApiController
{
    private const STATES = ['pending', 'changes_requested', 'approved', 'rejected'];

    private function submissions(): Builder
    {
        return DB::table('property')->where('source', 'mobile')->where('is_delete', 0);
    }

    public function index(Request $request): JsonResponse
    {
        $request->validate(['status' => ['sometimes', Rule::in(self::STATES)], 'search' => ['nullable', 'string', 'max:100']]);
        $query = $this->submissions();
        if ($request->filled('search')) {
            $search = trim($request->input('search'));
            $query->where(function ($q) use ($search) {
                $q->where('pro_name', 'like', '%'.$search.'%');
                if (ctype_digit($search)) {
                    $q->orWhere('pro_id', (int) $search);
                }
            });
        }
        $counts = (clone $query)->selectRaw('mobile_status, count(*) as total')
            ->groupBy('mobile_status')->pluck('total', 'mobile_status');
        $page = $query->where('mobile_status', $request->input('status', 'pending'))
            ->orderByDesc('submitted_at')->orderByDesc('pro_id')
            ->paginate(20, ['pro_id as id', 'pro_name as title', 'submitted_at', 'review_version', 'property_type']);

        return $this->success([
            'items' => $page->items(), 'counts' => $counts,
            'page' => $page->currentPage(), 'pages' => $page->lastPage(),
        ]);
    }

    public function show(int $id, LegacyPropertyService $properties, ListingPresenter $presenter): JsonResponse
    {
        abort_unless($this->submissions()->where('pro_id', $id)->exists(), 404);
        $row = $properties->find($id);

        return $this->success([
            'listing' => $presenter->legacy($row),
            'version' => $row->review_version, 'state' => $row->mobile_status,
            'submitted_at' => $row->submitted_at,
            'history' => DB::table('property_status_history')->where('property_id', $id)
                ->orderByDesc('id')->get(['to_status', 'reason', 'acted_at', 'acted_by_account_id', 'acted_by_admin_id']),
        ]);
    }

    public function review(Request $request, int $id): JsonResponse
    {
        $input = $request->validate([
            'decision' => ['required', Rule::in(['approved', 'rejected', 'changes_requested'])],
            'version' => ['required', 'integer', 'min:0'],
            'reason' => ['required_unless:decision,approved', 'nullable', 'string', 'max:2000'],
        ]);
        $decision = $input['decision'];
        $approved = $decision === 'approved';
        $reason = $input['reason'] ?? null;
        $actor = $request->user()?->id;
        DB::transaction(function () use ($id, $actor, $input, $approved, $decision, $reason) {
            // Conditional update also protects the existing non-transactional legacy tables.
            $changed = $this->submissions()->where('pro_id', $id)->where('mobile_status', 'pending')
                ->where('review_version', $input['version'])->update([
                    'status' => $approved ? 1 : 0, 'mobile_status' => $decision,
                    'review_version' => DB::raw('review_version + 1'), 'reviewed_by_account_id' => $actor,
                    'approved_by' => null, 'approved_at' => $approved ? now() : null,
                    'rejection_reason' => $approved ? null : $reason,
                ]);
            abort_unless($changed === 1, 409, 'This submission has changed. Refresh the queue.');
            DB::table('property_status_history')->insert([
                'property_id' => $id, 'from_status' => 'pending', 'to_status' => $decision,
                'reason' => $reason, 'acted_by_account_id' => $actor, 'acted_at' => now(), 'source' => 'admin_api',
            ]);
        });

        if ($approved) {
            app(\App\Services\Listings\ListingCapacityService::class)->approved($id);
        }
        BuilderPush::legacyReview($id, $decision, $reason);
        return $this->success(['state' => $decision]);
    }
}
