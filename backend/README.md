# InvestorMart API

Standalone Laravel 13 API for the InvestorMart mobile applications and the existing administration interface.

## Runtime

- PHP 8.3+
- Laravel 13
- MySQL in staging/production
- Laravel Sanctum for mobile access tokens
- S3-compatible media storage
- Apple StoreKit 2 for premium listing plans. See [setup and testing](../APPLE_LISTINGS.md).

## Local setup

```powershell
Copy-Item .env.example .env
composer install
php artisan key:generate
php artisan test
php artisan serve
```

The generated local `.env` may continue using SQLite for framework tests. Configure MySQL only after importing a local copy of the legacy dump and reviewing the additive migrations.

## Quality checks

```powershell
composer quality
```

## API conventions

- Base path: `/api/v1`
- JSON request and response bodies
- Sanctum bearer tokens for authenticated mobile/admin endpoints
- Controllers, request validation, and business services separated by feature
- External providers accessed through contracts so OTP, storage, and payment vendors can be changed without controller rewrites
- All new InvestorMart domain tables use an `im_` prefix; Sanctum uses `app_personal_access_tokens`

See [ARCHITECTURE.md](docs/ARCHITECTURE.md) for module boundaries and [DEPLOYMENT.md](docs/DEPLOYMENT.md) for the AWS handoff.

## Mobile property photos

Start the local API with `./serve-local.sh` from the backend directory. This sets a 10 MB file limit and 12 MB request limit. On deployment configure PHP and the web server for the same limits. Keep the Laravel document root at `public/` and provide persistent writable storage at `property_folder/property_gallary/` under the backend root.

Builders POST one multipart `image` to `/api/v1/provider/property-media`. The API writes a public S3 object and a private backup on the server using the same relative path. The returned filename goes into the property submission. Uploads happen before review, so anyone with a direct S3 link can see the photo while the listing is pending. Failed or abandoned submissions can leave files behind.

The API uses AWS_DEFAULT_REGION=ap-south-1 and AWS_BUCKET=investormart. Configure AWS credentials on the server only. The bucket must accept public-read object ACLs. The mobile app reads HTTPS images directly and retries the alternate gallery folder for older records.
