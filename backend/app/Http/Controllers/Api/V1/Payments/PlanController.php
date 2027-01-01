<?php

namespace App\Http\Controllers\Api\V1\Payments;

use App\Http\Controllers\Api\V1\ApiController;
use App\Models\ListingPlan;
use App\Services\Payments\AppleListings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PlanController extends ApiController
{
    public function index(): JsonResponse
    {
        $products = AppleListings::products();
        $plans = ListingPlan::where('is_active', true)->orderBy('additional_slots')->get()
            ->map(function ($plan) use ($products) {
                $total = 10 + $plan->additional_slots;

                return ['code' => $plan->code, 'name' => $plan->name, 'price' => $plan->price_paise / 100,
                    'total_slots' => $total, 'additional_slots' => $plan->additional_slots,
                    'duration_months' => 1, 'product_id' => $products[$total] ?? null];
            });

        return $this->success(['base_slots' => 10, 'plans' => $plans]);
    }

    public function apple(Request $request, AppleListings $apple): JsonResponse
    {
        $data = $request->validate(['listing' => ['nullable', 'string', 'max:80'], 'transaction' => ['required', 'string', 'regex:/^[0-9]{1,30}$/D']]);
        $apple->verify($request->user(), $data['transaction'], $data['listing'] ?? null);

        return $this->success(['processed' => true]);
    }
}
