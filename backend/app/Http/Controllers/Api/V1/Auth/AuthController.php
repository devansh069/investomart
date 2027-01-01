<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Contracts\Messaging\OtpSender;
use App\Http\Controllers\Api\V1\ApiController;
use App\Models\Account;
use App\Models\Inquiry;
use App\Models\OtpChallenge;
use App\Services\Accounts\AccountProvisioner;
use App\Services\Support\PhoneNumber;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AuthController extends ApiController
{
    public function requestOtp(Request $request, OtpSender $sender): JsonResponse
    {
        $validated = $request->validate(['phone' => ['required', 'string', 'max:30'], 'country_code' => ['nullable', 'string', 'max:8']]);
        $phone = PhoneNumber::normalize($validated['phone'], $validated['country_code'] ?? '+91');
        $changingPhone = $request->routeIs('profile.phone.otp');
        if ($changingPhone) {
            $this->checkNewPhone($request->user(), $phone['phone']);
        }
        $localTestOtp = $this->localTestOtp($phone['phone']);

        if ($localTestOtp === null) {
            $latestChallenge = OtpChallenge::query()
                ->where('country_code', $phone['country_code'])
                ->where('phone', $phone['phone'])
                ->latest('sent_at')
                ->first();
            if ($latestChallenge !== null && $latestChallenge->sent_at->gt(now()->subSeconds((int) config('investormart.otp.resend_seconds')))) {
                return $this->failure('Please wait before requesting another OTP.', 'OTP_RESEND_COOLDOWN', 429);
            }
            $maximumSends = 1 + (int) config('investormart.otp.max_resends_per_hour');
            $sendsInLastHour = OtpChallenge::query()
                ->where('country_code', $phone['country_code'])
                ->where('phone', $phone['phone'])
                ->where('sent_at', '>=', now()->subHour())
                ->count();
            if ($sendsInLastHour >= $maximumSends) {
                return $this->failure('OTP request limit reached. Please try again later.', 'OTP_RESEND_LIMIT_REACHED', 429);
            }
        }
        $isStagingTestPhone = app()->environment('staging')
            && filled(config('services.otp.staging_test_phone'))
            && hash_equals((string) config('services.otp.staging_test_phone'), $phone['phone'])
            && filled(config('services.otp.staging_test_code'));
        $otp = $localTestOtp ?? ($isStagingTestPhone
            ? (string) config('services.otp.staging_test_code')
            : (string) random_int(100000, 999999));
        $expiry = now()->addSeconds((int) config('investormart.otp.expiry_seconds'));

        // A resend replaces the older code. Leaving two live challenges would
        // allow an earlier SMS to authenticate the account after a newer code
        // has been issued.
        OtpChallenge::query()
            ->where('country_code', $phone['country_code'])
            ->where('phone', $phone['phone'])
            ->whereNull('verified_at')
            ->where('expires_at', '>', now())
            ->update(['expires_at' => now()]);

        $challenge = OtpChallenge::query()->create([
            'id' => (string) Str::uuid(), 'country_code' => $phone['country_code'], 'phone' => $phone['phone'],
            'code_hash' => Hash::make($otp), 'sent_at' => now(), 'expires_at' => $expiry,
            'request_fingerprint' => $changingPhone ? 'profile:'.$request->user()->id : hash('sha256', $request->ip().'|'.$request->userAgent()),
        ]);

        try {
            if ($localTestOtp === null && ! $isStagingTestPhone) {
                $sender->send($phone['country_code'], $phone['phone'], $otp);
            }
        } catch (\Throwable $exception) {
            $challenge->delete();
            report($exception);

            return $this->failure('We could not send an OTP right now. Please try again.', 'OTP_DELIVERY_FAILED', 503);
        }

        $response = [
            'challenge_id' => $challenge->id,
            'expires_at' => $expiry->toIso8601String(),
            'resend_after_seconds' => (int) config('investormart.otp.resend_seconds'),
        ];
        // The OTP is exposed only for the local development log driver. Live
        // SMS configurations never receive it in an API response.
        if (app()->environment('local') && config('services.otp.driver') === 'log') {
            $response['development_otp'] = $otp;
        }

        return $this->success($response, 'OTP sent successfully.', 202);
    }

    public function verifyOtp(Request $request, AccountProvisioner $provisioner): JsonResponse
    {
        $validated = $request->validate([
            'challenge_id' => ['required', 'uuid'],
            'phone' => ['required', 'string', 'max:30'],
            'otp' => ['required', 'digits:6'],
        ]);
        $phone = PhoneNumber::normalize($validated['phone']);
        $challenge = OtpChallenge::query()->whereKey($validated['challenge_id'])->where('phone', $phone['phone'])->first();
        if (str_starts_with((string) $challenge?->request_fingerprint, 'profile:')) {
            return $this->failure('Use a login OTP to sign in.', 'OTP_INVALID', 422);
        }

        if ($challenge === null || $challenge->verified_at !== null || $challenge->expires_at->isPast()) {
            return $this->failure('This OTP has expired. Request a new one.', 'OTP_EXPIRED', 422);
        }
        if ($challenge->attempts >= (int) config('investormart.otp.max_attempts')) {
            return $this->failure('Too many incorrect attempts. Request a new OTP.', 'OTP_ATTEMPTS_EXCEEDED', 429);
        }

        $challenge->increment('attempts');
        if (! Hash::check($validated['otp'], $challenge->code_hash)) {
            return $this->failure('The OTP is incorrect.', 'OTP_INVALID', 422);
        }

        $challenge->update(['verified_at' => now()]);
        $account = $provisioner->findOrCreate($phone['country_code'], $phone['phone']);
        if (! $account->is_active) {
            return $this->failure('This account is disabled.', 'ACCOUNT_DISABLED', 403);
        }

        // AccountProvisioner uses this transient response-only attribute to
        // tell the app whether first-time role setup is needed. Remove it
        // before Eloquent persists the verification timestamp.
        $requiresRoleSelection = (bool) ($account->getAttribute('requires_role_selection') ?? false);
        unset($account->requires_role_selection);
        $account->forceFill(['phone_verified_at' => now()])->save();
        Inquiry::linkPendingFor($account);
        $account->setAttribute('requires_role_selection', $requiresRoleSelection);
        $expiresAt = now()->addMinutes(config('sanctum.expiration'));
        $token = $account->createToken('mobile-app', ['*'], $expiresAt)->plainTextToken;

        return $this->success(['access_token' => $token, 'expires_at' => $expiresAt->toIso8601String(), 'token_type' => 'Bearer', 'account' => $this->account($account)]);
    }

    public function photo(Request $request): JsonResponse
    {
        $data = $request->validate([
            'kind' => ['required', 'in:avatar,cover'],
            'image' => ['required', 'file', 'image', 'max:10240', 'dimensions:min_width=1,min_height=1', 'mimetypes:image/jpeg,image/png,image/webp'],
        ]);
        $file = $data['image'];
        $folder = 'profile_folder/'.$data['kind'].'s';
        $name = Str::uuid().'.'.$file->extension();
        $key = $folder.'/'.$name;
        $column = $data['kind'].'_url';
        $base = rtrim(config('investormart.legacy_media_base_url'), '/');
        $url = $base.'/'.$key;
        $uploaded = false;
        try {
            $backup = Storage::disk('local')->putFileAs($folder, $file, $name);
            if (!$backup) {
                throw new \RuntimeException('Profile backup failed.');
            }
            $uploaded = Storage::disk('s3')->putFileAs($folder, $file, $name, [
                'visibility' => 'public', 'ContentType' => $file->getMimeType(),
            ]);
            if (!$uploaded) {
                throw new \RuntimeException('Profile upload failed.');
            }
            $account = $request->user();
            $account->forceFill([$column => $url])->saveOrFail();
        } catch (\Throwable $e) {
            report($e);
            rescue(fn () => Storage::disk('local')->delete($key));
            if ($uploaded) {
                rescue(fn () => Storage::disk('s3')->delete($key));
            }
            return $this->failure('Could not save your photo. Please try again.', 'PHOTO_UPLOAD_FAILED', 503);
        }

        return $this->success(['account' => $this->account($account->refresh())]);
    }

    public function me(Request $request): JsonResponse
    {
        $token = $request->user()->currentAccessToken();
        $deadline = $token->created_at->copy()->addMinutes(config('sanctum.expiration'));

        return $this->success([
            'account' => $this->account($request->user()),
            'expires_at' => $deadline->min($token->expires_at ?? $deadline)->toIso8601String(),
        ]);
    }

    public function updateLocationPermission(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'location_permission' => ['required', Rule::in(['granted', 'denied', 'undetermined'])],
        ]);
        $request->user()->fill($validated)->save();

        return $this->success($validated);
    }

    private function checkNewPhone(Account $account, string $phone): void
    {
        if ($account->isAdmin() || in_array($phone, config('investormart.admin_mobile_numbers', []), true)
            || Account::query()->where('phone', $phone)->exists()
            || DB::table('app_users')->where('mobile_number', $phone)->exists()) {
            throw ValidationException::withMessages(['phone' => 'This number cannot be used for this account.']);
        }
    }

    private function verifyPhoneChange(Account $account, array $input): void
    {
        $phone = PhoneNumber::normalize($input['phone']);
        $this->checkNewPhone($account, $phone['phone']);
        $challenge = OtpChallenge::query()->whereKey($input['challenge_id'])
            ->where('request_fingerprint', 'profile:'.$account->id)
            ->where('phone', $phone['phone'])->whereNull('verified_at')->where('expires_at', '>', now());
        $attempt = clone $challenge;
        if (! $attempt->where('attempts', '<', config('investormart.otp.max_attempts'))->increment('attempts')
            || ! Hash::check($input['otp'], $challenge->value('code_hash'))
            || ! $challenge->update(['verified_at' => now()])) {
            throw ValidationException::withMessages(['otp' => 'Invalid or expired verification code.']);
        }
        $account->phone = $phone['phone'];
        $account->country_code = $phone['country_code'];
        $account->phone_verified_at = now();
    }

    public function updateMe(Request $request, AccountProvisioner $provisioner): JsonResponse
    {
        /** @var Account $account */
        $account = $request->user();
        $validated = $request->validate([
            'phone' => ['sometimes', 'required', 'string', 'max:30'],
            'challenge_id' => ['required_with:phone', 'uuid'],
            'otp' => ['required_with:phone', 'digits:6'],
            'name' => ['nullable', 'string', 'max:120'], 'email' => ['nullable', 'email:rfc', 'max:160'],
            'company_name' => ['nullable', 'string', 'max:160'], 'avatar_url' => ['nullable', 'url', 'max:2048'],
            'preferred_city' => ['nullable', 'string', 'max:120'],
            'location_prompted' => ['nullable', 'boolean'],
            'role' => ['nullable', Rule::in(['client', 'builder', 'owner', 'broker'])],
            'profile' => ['nullable', 'array'],
        ]);

        if (isset($validated['phone'])) {
            $this->verifyPhoneChange($account, $validated);
        }
        unset($validated['phone'], $validated['challenge_id'], $validated['otp']);

        if ($account->isAdmin()) {
            unset($validated['role']);
        }
        if (isset($validated['role'])) {
            $validated['provider_type'] = $validated['role'] === 'client' ? null : $validated['role'];
        }
        $locationPrompted = (bool) ($validated['location_prompted'] ?? false);
        unset($validated['location_prompted']);
        if (($locationPrompted || array_key_exists('preferred_city', $validated)) && $account->location_prompted_at === null) {
            $account->location_prompted_at = now();
        }
        $account->fill($validated)->save();
        $account = $provisioner->syncLegacyAccount($account);

        return $this->success(['account' => $this->account($account)], 'Profile updated.');
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()?->delete();

        return $this->success([], 'You have been signed out.');
    }

    /** @return array<string, mixed> */
    private function account(Account $account): array
    {
        return [
            'id' => (string) $account->id, 'phone' => $account->country_code.$account->phone,
            'country_code' => $account->country_code, 'name' => $account->name, 'email' => $account->email,
            'role' => $account->role, 'provider_type' => $account->provider_type,
            'inquiries_count' => Inquiry::query()->where('client_account_id', $account->id)
                ->where(fn ($query) => $query->whereNull('metadata->purpose')->orWhere('metadata->purpose', '!=', 'message'))
                ->count(),
            'company_name' => $account->company_name, 'avatar_url' => $account->avatar_url, 'cover_url' => $account->cover_url,
            'preferred_city' => $account->preferred_city,
            'location_prompted' => $account->location_prompted_at !== null || filled($account->preferred_city),
            'profile' => $account->profile ?? [], 'is_admin' => $account->isAdmin(),
            // This transient flag is set only when a mobile number did not
            // already exist in the legacy user table. It lets the mobile app
            // ask for the initial account type once, without asking on login.
            'requires_role_selection' => (bool) ($account->getAttribute('requires_role_selection') ?? false),
        ];
    }

    private function localTestOtp(string $phone): ?string
    {
        if (! app()->environment('local')) {
            return null;
        }

        foreach (explode(',', (string) config('investormart.otp.local_test_accounts')) as $entry) {
            [$configuredPhone] = array_pad(explode(':', trim($entry), 2), 1, '');
            $configuredPhone = preg_replace('/\D+/', '', $configuredPhone) ?? '';

            if ($configuredPhone !== '' && hash_equals($configuredPhone, $phone)) {
                $code = (string) config('investormart.otp.local_test_code');

                return preg_match('/^\d{6}$/', $code) ? $code : null;
            }
        }

        return null;
    }
}
