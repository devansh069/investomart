<?php

namespace App\Http\Controllers\Api\V1\Provider;

use App\Http\Controllers\Api\V1\ApiController;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class PushDeviceController extends ApiController
{
    public function sync(Request $request): JsonResponse
    {
        $session = $request->user()->currentAccessToken()?->id;
        abort_unless($session, 401);
        if ($request->isMethod('delete')) {
            DB::table('im_push_devices')->where('session_id', $session)->delete();

            return $this->success([]);
        }
        $input = $request->validate([
            'platform' => ['required', 'in:ios,android'],
            'token' => ['required', 'string', 'max:200', 'regex:/^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]+\]$/D'],
        ]);
        DB::transaction(function () use ($session, $input) {
            $devices = DB::table('im_push_devices');
            // Rebinding a phone also removes queued alerts belonging to its previous session.
            (clone $devices)->where('token', $input['token'])->where('session_id', '!=', $session)->delete();
            $devices->upsert([array_merge($input, [
                'session_id' => $session, 'created_at' => now(), 'updated_at' => now(),
            ])], ['session_id'], ['token', 'platform', 'updated_at']);
        });

        return $this->success([]);
    }
}
