# Property review portal

Use the existing Laravel backend and database. Run the backend migrations before first use.

From the repository root, start each process in its own terminal.

```sh
cd backend && ./serve-local.sh
```

```sh
cd admin && npm ci && npm run dev
```

Open http://127.0.0.1:5173 directly. Anyone using this local portal can review properties without signing in. Run Laravel with APP_ENV=local and artisan serve. Keep Vite on loopback. The portal is for local use only. Local decisions record the timestamp and feedback without an administrator ID.

Approval publishes the listing. Request edits sends feedback to My Properties and allows the owner to resubmit. Rejection is final for that submission. Both feedback actions require a reason.
