<?php

namespace App\Console\Commands;

use App\Services\BuilderPush;
use Illuminate\Console\Command;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class DeliverBuilderPush extends Command
{
    protected $signature = 'investormart:push';

    protected $description = 'Send queued builder alerts and check Expo delivery receipts';

    public function handle(): int
    {
        if (! config('push.enabled')) {
            return self::SUCCESS;
        }
        $outbox = DB::table('im_push_outbox');
        (clone $outbox)->where('created_at', '<', now()->subDay())->delete();
        foreach ((clone $outbox)->where('available_at', '<=', now())->orderBy('id')->limit(100)->get() as $row) {
            $job = (clone $outbox)->where('id', $row->id);
            if (! (clone $job)->where('available_at', '<=', now())->update(['available_at' => now()->addMinutes(2)])) {
                continue;
            }
            $token = BuilderPush::devices()->where('d.id', $row->device_id)->value('d.token');
            if (! $token) {
                $job->delete();

                continue;
            }
            $client = Http::acceptJson()->timeout(12)->connectTimeout(4);
            if ($key = config('push.access_token')) {
                $client->withToken($key);
            }
            $url = 'https://exp.host/--/api/v2/push/';
            try {
                $response = $row->ticket
                    ? $client->post($url.'getReceipts', ['ids' => [$row->ticket]])
                    : $client->post($url.'send', [['to' => $token] + json_decode($row->payload, true)]);
                $result = $response->json('data')[$row->ticket ?: 0] ?? [];
                $error = $result['details']['error'] ?? $response->json('errors.0.code') ?? 'NoReceipt';
            } catch (ConnectionException) {
                $result = [];
                $error = 'ConnectionFailed';
            }
            if (($result['status'] ?? '') === 'ok') {
                if ($row->ticket) {
                    $job->delete();

                    continue;
                }
                if (isset($result['id'])) {
                    $job->update(['ticket' => $result['id'], 'attempts' => 0, 'available_at' => now()->addMinutes(15)]);

                    continue;
                }
            }
            if ($error === 'DeviceNotRegistered') {
                DB::table('im_push_devices')->where('id', $row->device_id)->where('token', $token)->delete();
                $job->delete();

                continue;
            }
            Log::warning('Builder push delivery issue', ['job' => $row->id, 'code' => $error]);
            if ($row->attempts >= 5 || $error === 'MessageTooBig') {
                $job->delete();

                continue;
            }
            $job->update(['attempts' => $row->attempts + 1, 'available_at' => now()->addSeconds(30 * 2 ** $row->attempts)]);
        }

        return self::SUCCESS;
    }
}
