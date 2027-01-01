<?php

use App\Http\Controllers\Api\V1\Admin\AdminController;
use App\Http\Controllers\Api\V1\Admin\PropertyReviewController;
use App\Http\Controllers\Api\V1\Admin\LegacyPropertyAdminController;
use App\Http\Controllers\Api\V1\Auth\AuthController;
use App\Http\Controllers\Api\V1\Inquiries\InquiryController;
use App\Http\Controllers\Api\V1\Listings\FavoriteController;
use App\Http\Controllers\Api\V1\Listings\PropertyMasterController;
use App\Http\Controllers\Api\V1\Listings\PublicListingController;
use App\Http\Controllers\Api\V1\Payments\PlanController;
use App\Http\Controllers\Api\V1\Payments\RazorpayWebhookController;
use App\Http\Controllers\Api\V1\Provider\LegacyPropertyMediaController;
use App\Http\Controllers\Api\V1\Provider\ListingMediaController;
use App\Http\Controllers\Api\V1\Provider\ProviderListingController;
use App\Http\Controllers\Api\V1\System\HealthController;
use App\Http\Controllers\Api\V1\Provider\PushDeviceController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::get('/health', HealthController::class)->name('api.v1.health');
    Route::post('/webhooks/razorpay', RazorpayWebhookController::class);

    Route::prefix('auth')->group(function (): void {
        Route::post('/otp/request', [AuthController::class, 'requestOtp'])->middleware('throttle:otp.request');
        Route::post('/otp/verify', [AuthController::class, 'verifyOtp'])->middleware('throttle:otp.verify');
    });

    Route::get('/listings', [PublicListingController::class, 'index']);
    Route::get('/listings/{source}/{id}', [PublicListingController::class, 'show'])->whereIn('source', ['native', 'legacy_property']);
    Route::prefix('property-masters')->group(function (): void {
        Route::get('/categories', [PropertyMasterController::class, 'categories']);
        Route::get('/cities', [PropertyMasterController::class, 'cities']);
        Route::get('/cities/{cityId}/localities', [PropertyMasterController::class, 'localities'])->whereNumber('cityId');
        Route::get('/projects', [PropertyMasterController::class, 'projects']);
        Route::get('/amenities', [PropertyMasterController::class, 'amenities']);
    });
    Route::get('/plans', [PlanController::class, 'index']);

    Route::prefix('internal/admin')->middleware('legacy.admin.api')->group(function (): void {
        Route::get('/properties', [LegacyPropertyAdminController::class, 'index']);
        Route::post('/properties/bulk-review', [LegacyPropertyAdminController::class, 'bulkReview']);
        Route::get('/properties/{id}', [LegacyPropertyAdminController::class, 'show'])->whereNumber('id');
        Route::post('/properties/{id}/review', [LegacyPropertyAdminController::class, 'review'])->whereNumber('id');
    });

    $propertyReviews = static function (): void {
        Route::get('/properties', [PropertyReviewController::class, 'index']);
        Route::get('/properties/{id}', [PropertyReviewController::class, 'show'])->whereNumber('id');
        Route::patch('/properties/{id}/review', [PropertyReviewController::class, 'review'])->whereNumber('id');
    };

    Route::get('/local-review/inquiries', [AdminController::class, 'inquiries'])
        ->middleware(\App\Http\Middleware\LocalPropertyReview::class);
    Route::prefix('local-review')->middleware(\App\Http\Middleware\LocalPropertyReview::class)->group($propertyReviews);

    Route::middleware('auth:sanctum')->group(function () use ($propertyReviews): void {
        Route::post('/me/photo', [AuthController::class, 'photo'])->middleware('throttle:12,1');
        Route::get('/me', [AuthController::class, 'me']);
        Route::put('/me/location-permission', [AuthController::class, 'updateLocationPermission']);
        Route::post('/me/phone/otp', [AuthController::class, 'requestOtp'])
            ->middleware('throttle:otp.request')->name('profile.phone.otp');
        Route::patch('/me', [AuthController::class, 'updateMe']);
        Route::post('/auth/logout', [AuthController::class, 'logout']);

        Route::get('/favorites', [FavoriteController::class, 'index']);
        Route::put('/favorites/{source}/{id}', [FavoriteController::class, 'toggle'])->whereIn('source', ['native', 'legacy_property']);
        Route::get('/me/alerts', [InquiryController::class, 'alerts']);
        Route::patch('/me/alerts/{id}', [InquiryController::class, 'read'])->whereUuid('id');
        Route::match(['put', 'delete'], '/me/push-device', [PushDeviceController::class, 'sync'])->middleware('account.role:client,builder,owner,broker');
        Route::post('/conversations', [InquiryController::class, 'open'])->middleware('throttle:60,1');
        Route::get('/conversations/{id}', [InquiryController::class, 'show'])->whereUuid('id');
        Route::get('/me/queries', [InquiryController::class, 'queries']);
        Route::get('/me/inquiries', [InquiryController::class, 'mine']);
        Route::get('/inquiries/{id}/messages', [InquiryController::class, 'messages'])->whereUuid('id');
        Route::post('/inquiries/{id}/messages', [InquiryController::class, 'send'])->whereUuid('id')->middleware('throttle:60,1');
        Route::post('/inquiries', [InquiryController::class, 'store']);

        Route::middleware('account.role:builder,owner,broker')->prefix('provider')->group(function (): void {
            Route::match(['put', 'delete'], '/push-device', [PushDeviceController::class, 'sync']);
            Route::get('/dashboard', [ProviderListingController::class, 'dashboard']);
            Route::get('/listings', [ProviderListingController::class, 'index']);
            Route::get('/listings/{id}/edit', [ProviderListingController::class, 'edit'])->whereNumber('id');
            Route::post('/listings', [ProviderListingController::class, 'store']);
            Route::post('/property-media', [LegacyPropertyMediaController::class, 'upload']);
            Route::patch('/listings/{id}', [ProviderListingController::class, 'update'])->whereNumber('id');
            Route::patch('/listings/{id}/status', [ProviderListingController::class, 'updateStatus'])->whereNumber('id');
            Route::post('/listings/{id}/media/upload-url', [ListingMediaController::class, 'uploadUrl']);
            Route::post('/listings/{id}/media', [ListingMediaController::class, 'attach']);
            Route::get('/inquiries', [InquiryController::class, 'providerIndex']);
            Route::patch('/inquiries/{id}/status', [InquiryController::class, 'updateStatus']);
            Route::post('/visibility', [ProviderListingController::class,'visibility']);
            Route::post('/apple-purchases', [PlanController::class,'apple'])->middleware('throttle:30,1');
            Route::post('/google-purchases', [PlanController::class, 'google'])->middleware('throttle:30,1');
        });

        Route::middleware('account.role:admin')->prefix('admin')->group(function () use ($propertyReviews): void {
            Route::group([], $propertyReviews);
            Route::get('/dashboard', [AdminController::class, 'dashboard']);
            Route::get('/listings', [AdminController::class, 'listings']);
            Route::patch('/listings/{id}/review', [AdminController::class, 'reviewListing']);
            Route::get('/inquiries', [AdminController::class, 'inquiries']);
            Route::patch('/inquiries/{id}', [AdminController::class, 'updateInquiry']);
        });
    });
});
