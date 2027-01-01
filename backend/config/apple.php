<?php

return [
    'bundle' => 'com.investormart.app',
    'issuer' => env('APPLE_IAP_ISSUER_ID'),
    'key' => env('APPLE_IAP_KEY_ID'),
    'path' => env('APPLE_IAP_PRIVATE_KEY_PATH'),
    'sandbox' => env('APPLE_IAP_SANDBOX', false),
];
