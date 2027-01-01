<?php

use App\Models\ProviderSubscription;
use App\Services\Payments\AppleListings;
use App\Services\Payments\GoogleListings;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('investormart:refresh-listing-capacity')
    ->everyMinute()
    ->withoutOverlapping();

Schedule::command('investormart:push')->everyTenSeconds()->withoutOverlapping(5);

Schedule::call(function () {
    $apple = app(AppleListings::class);
    if (! $apple::configured()) {
        return;
    }
    ProviderSubscription::whereIn('status', ['active', 'expired'])->whereNotNull('apple_transaction')
        ->where('apple_environment', config('apple.sandbox') ? 'Sandbox' : 'Production')
        ->where('expires_at', '>', now()->subDays(60))
        ->where(function ($query) {
            $query->whereBetween('expires_at', [now()->subMinutes(10), now()->addMinutes(2)]);
            if (now()->minute === 0) {
                $query->orWhereNotNull('apple_transaction');
            }
        })->with('provider')->chunkById(50, function ($plans) use ($apple) {
            foreach ($plans as $plan) {
                try {
                    $apple->verify($plan->provider, $plan->apple_transaction);
                } catch (Throwable $exception) {
                    report($exception);
                }
            }
        });
})->name('apple-listing-renewals')->everyMinute()->withoutOverlapping();

Schedule::call(function () {
    $google = app(GoogleListings::class);
    if (! $google::configured()) {
        return;
    }
    ProviderSubscription::whereIn('status', ['active', 'expired'])
        ->whereNotNull('google_purchase_token')
        ->where('expires_at', '>', now()->subDays(60))
        ->where(function ($query) {
            $query->whereBetween('expires_at', [now()->subMinutes(10), now()->addMinutes(2)]);
            if (now()->minute === 0) {
                $query->orWhereNotNull('google_purchase_token');
            }
        })->with('provider')->chunkById(50, function ($plans) use ($google) {
            foreach ($plans as $plan) {
                try {
                    $google->verify($plan->provider, $plan->google_purchase_token);
                } catch (Throwable $exception) {
                    report($exception);
                }
            }
        });
})->name('google-listing-renewals')->everyMinute()->withoutOverlapping();
