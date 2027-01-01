<?php

namespace App\Http\Controllers\Api\V1\Payments;

use App\Http\Controllers\Api\V1\ApiController;
use App\Models\ListingPlan;
use App\Services\Payments\AppleListings;
use App\Services\Payments\GoogleListings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PlanController extends ApiController
{
    public function index(): JsonResponse
    {
        $appleProducts = AppleListings::products();
        $googleProducts = GoogleListings::products();
        $plans = ListingPlan::where('is_active', true)->orderBy('additional_slots')->get()
            ->map(function ($plan) use ($appleProducts, $googleProducts) {
                $total = 10 + $plan->additional_slots;

                return [
                    'code' => $plan->code,
                    'name' => $plan->name,
                    'price' => $plan->price_paise / 100,
                    'total_slots' => $total,
                    'additional_slots' => $plan->additional_slots,
                    'duration_months' => 1,
                    'product_id' => $appleProducts[$total] ?? null,
                    'android_product_id' => $googleProducts[$total] ?? null,
                ];
            });

        return $this->success(['base_slots' => 10, 'plans' => $plans]);
    }

    public function apple(Request $request, AppleListings $apple): JsonResponse
    {
        $data = $request->validate(['listing' => ['nullable', 'string', 'max:80'], 'transaction' => ['required', 'string', 'regex:/^[0-9]{1,30}$/D']]);
        $apple->verify($request->user(), $data['transaction'], $data['listing'] ?? null);

        return $this->success(['processed' => true]);
    }

    public function google(Request $request, GoogleListings $google): JsonResponse
    {
        $data = $request->validate([
            'listing' => ['nullable', 'string', 'max:80'],
            'purchase_token' => ['required', 'string', 'max:1000', 'regex:/\A[A-Za-z0-9._-]+\z/'],
        ]);
        $google->verify($request->user(), $data['purchase_token'], $data['listing'] ?? null);

        return $this->success(['processed' => true]);
    }
}
