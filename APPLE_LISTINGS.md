# Builder listing plans

## Activate Apple checkout

Use the InvestorMart app with bundle ID `com.investormart.app`. In App Store Connect configure **auto-renewable subscriptions** in one group named InvestorMart Premium. Set the duration of every product to 1 month. Rank Premium 200 highest, followed by Premium 100, Premium 50 and Premium 20. Use a monthly automatic renewal description, complete localization and review information, and confirm the actual storefront prices. The iPhone buy button uses StoreKit’s price. Android has no checkout.

| Name | Product ID | Target India price | Total slots |
|---|---|---:|---:|
| Premium 20 | `com.investormart.app.premium20.month` | ₹499 | 20 |
| Premium 50 | `com.investormart.app.premium50.month` | ₹999 | 50 |
| Premium 100 | `com.investormart.app.premium100.month` | ₹1,999 | 100 |
| Premium 200 | `com.investormart.app.premium200.month` | ₹3,999 | 200 |

Use [Apple’s In-App Purchase key instructions](https://developer.apple.com/help/app-store-connect/configure-in-app-purchase-settings/generate-keys-for-in-app-purchases/). Store the private key outside the repository and public web root, readable only by the backend. The EAS Submit and push keys serve different purposes.

In backend/.env set the following for a dedicated TestFlight backend.

```dotenv
APPLE_IAP_ISSUER_ID=
APPLE_IAP_KEY_ID=
APPLE_IAP_PRIVATE_KEY_PATH=/absolute/private/path/SubscriptionKey_KEYID.p8
APPLE_IAP_SANDBOX=true
```

Use a separate production database and set APPLE_IAP_SANDBOX=false for live sales. The backend queries [Apple’s Get All Subscription Statuses API](https://developer.apple.com/documentation/appstoreserverapi/get-all-subscription-statuses) using the configured environment. It checks the product, transaction, bundle, environment, ownership and account token. Verification retries use the same transaction ID. The scheduler checks every minute around the expiry boundary and hourly for refunds and billing recovery for up to 60 days after expiry. The apple_transaction column stores the original transaction ID for the subscription chain.

## Deployment

Run from backend on a fresh deployment.

```sh
composer install
php artisan config:clear
php artisan migrate
php artisan investormart:refresh-listing-capacity
```

Keep the Laravel scheduler running. Use `php artisan schedule:work` locally. The first refresh assigns existing approved listings in approval order and starts their terms at assignment. Legacy website records without linked provider accounts keep their existing behavior. The app uses im_property_terms for legacy rows and im_listings for native rows. Website queries outside Laravel must join the terms table separately to respect these restrictions.

Build a new native iOS binary with the local Expo module included. For this project's local TestFlight profile run `eas build --platform ios --profile testflight-local` from frontend and submit the resulting build. Expo Go cannot run this module.

## TestFlight check

1. Sign in as a builder. Open the dashboard flyer and check the ten free slots. Each free listing has three calendar months from activation. Relisting before expiry keeps its original end date. Explicit renewal after expiry starts a new term if a free slot is available.
2. With all ten slots full, choose List again on a held property. Buy Premium 20. Verify 20 total slots, selected listing first, original free dates unchanged and one shared premium end date. Plans do not stack. Apple automatically bills each month until cancellation. Manage or cancel through Apple Subscriptions. The current period remains available after cancellation until Apple reports expiry.
3. Sign in on Android with the same account. Check the same capacity, then delist a free listing and move a premium property to the free slot.
4. Check an interrupted transaction by reopening the app and tapping Restore purchases & refresh. Completed purchases are stored against the builder account. Pending transactions finish after backend confirmation.
5. For clock-controlled expiry and refund tests run `php artisan test --filter ListingTermsTest` in backend. These tests simulate Apple responses. They do not charge a card.
