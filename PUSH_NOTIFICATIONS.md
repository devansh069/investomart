# Builder push notifications

InvestorMart uses Expo Push Service for both Android and iOS. Logged-in clients receive visit confirmations and new messages. Builders, brokers and owners receive alerts for their listings. The API identifies the recipient from the authenticated client or assigned listing provider. In-app alerts work independently of push credentials.

## Configure the native app

1. Link the frontend to your Expo Application Services project. Use the existing project UUID in `frontend/.env` and your EAS build environment. The application identifier is `com.investormart.app` on both platforms.
2. In Firebase, register the Android app. Download its client configuration as `frontend/google-services.json`. For remote builds set GOOGLE_SERVICES_JSON as an EAS file variable containing this file. Upload the separate FCM v1 service account key to EAS Credentials for Android.
3. In EAS Credentials for iOS, configure the Apple Push Notifications service key for the app and enable Push Notifications for its App ID. Use a provisioning profile with push support.
4. Set a reachable HTTPS EXPO_PUBLIC_API_BASE_URL ending in /api/v1 for installed builds. Build fresh native binaries and install them on test devices. Expo Go skips registration.

```dotenv
# frontend/.env
EXPO_PUBLIC_EAS_PROJECT_ID=your-project-uuid
GOOGLE_SERVICES_JSON=./google-services.json
```

```sh
cd frontend
npx eas-cli credentials
npx eas-cli build --profile preview --platform all
```

Keep the Apple private key, Firebase service account JSON and Expo access token out of the app bundle and version control.

## Configure Laravel

Enable enhanced push security for the project in Expo and add the corresponding server access token.

```dotenv
# backend/.env
BUILDER_PUSH_ENABLED=true
EXPO_ACCESS_TOKEN=your-expo-access-token
```

```sh
cd backend
php artisan migrate
php artisan config:clear
php artisan schedule:work
```

Use one scheduler per environment. In production run Laravel schedule:run from cron every minute or supervise schedule:work. The scheduled push task runs every 10 seconds. Restart long-running processes after configuration changes.

## Test delivery

Sign in as the listing provider on both phones and allow notifications. Submit a property and request edits, resubmit and approve it. Reject another submission with a reason. Review alerts open My Properties. Long reasons are shortened in the notification and available in full in My Properties.

From a separate customer account submit an enquiry, a callback, a visit and a message on the approved listing. Send a follow-up from Inbox. Form alerts open the exact enquiry. Clients can start a conversation from a property. Providers can start one from an assigned enquiry. Send a message in each direction and verify that tapping the recipient’s alert opens the same conversation. Chat messages stay separate from enquiry forms. Confirm a visit as its assigned provider and check that the client receives one confirmation in their home bell and via push. The lock screen shows the property title and relevant review feedback or visit date. Customer contact details and chat text are excluded.

Check im_push_devices for registrations and im_push_outbox for pending sends or receipts. Treat both as private. Expo ticket acceptance is not proof of device delivery. The scheduler checks receipts after 15 minutes, removes invalid tokens, and logs delivery errors. Logout removes the session's registration and pending deliveries. Previously submitted alerts may still arrive. No alerts are queued before registration or while disabled.

See [Expo setup](https://docs.expo.dev/push-notifications/push-notifications-setup/), [Android FCM configuration](https://docs.expo.dev/push-notifications/fcm-credentials/) and [delivery receipts](https://docs.expo.dev/push-notifications/sending-notifications/).
