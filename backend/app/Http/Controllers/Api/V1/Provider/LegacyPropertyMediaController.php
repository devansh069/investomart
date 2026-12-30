<?php

namespace App\Http\Controllers\Api\V1\Provider;

use App\Http\Controllers\Api\V1\ApiController;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

class LegacyPropertyMediaController extends ApiController
{
    public function upload(Request $request): JsonResponse
    {
        $owner = $request->user()->legacy_user_id;
        abort_if($owner === null, 422, 'Your provider account is not linked to a legacy user.');
        $file = $request->validate([
            'image' => ['required', 'file', 'image', 'dimensions:min_width=1,min_height=1', 'mimetypes:image/jpeg,image/png,image/webp', 'max:10240'],
        ])['image'];

        $extension = match ($file->getMimeType()) {
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
        };
        $filename = $owner.'-'.Str::uuid().'.'.$extension;
        $folder = config('investormart.legacy_property_media_prefix');
        $uploaded = $backedUp = false;
        try {
            $uploaded = (bool) Storage::disk('s3')->putFileAs($folder, $file, $filename, [
                'visibility' => 'public', 'ContentType' => $file->getMimeType(),
            ]);
        } catch (Throwable $error) {
            report($error);
        }

        // Preserve a local copy even if S3 rejected the upload.
        try {
            $backedUp = (bool) Storage::disk('property_backup')->putFileAs($folder, $file, $filename);
        } catch (Throwable $error) {
            report($error);
        }

        if (! $uploaded || ! $backedUp) {
            $message = $uploaded ? 'Could not save the local photo backup.' : 'Could not upload the photo to S3.';
            return $this->failure($message, 'MEDIA_STORAGE_UNAVAILABLE', 503);
        }

        return $this->success(['filename' => $filename], 'Photo uploaded.', 201);
    }
}
