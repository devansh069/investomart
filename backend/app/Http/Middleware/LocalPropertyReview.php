<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class LocalPropertyReview
{
    public function handle(Request $request, Closure $next): Response
    {
        abort_unless(app()->environment('local')
            && PHP_SAPI === 'cli-server'
            && in_array($request->server('REMOTE_ADDR'), ['127.0.0.1', '::1'], true)
            && in_array($request->getHost(), ['127.0.0.1', 'localhost'], true)
            && $request->header('X-Local-Review') === 'vite'
            && $request->header('Sec-Fetch-Site') === 'same-origin', 403);

        return $next($request);
    }
}
