# PharmaDev offline checkout pilot

## Release updates

The hosted app and the Windows workstation use releases built from the same source repository. Deploying code to the hosted app only updates that deployment. To update the workstation, back up its local database and queue, stop the workstation app and sync worker, install the tested release and any missing database migrations, then restart. Record the installed commit for both environments. The installed workstation build can start during an internet outage.

## What the pilot supports

The workstation can open the local catalog and post cash sales against its local PostgreSQL stock. Saving a sale saves the local invoice and its sync record together. The invoice uses a stable OFF reference and the hosted import retains it. The sync process checks for uploads while running and retries temporary network failures. Use the hosted app for procurement, stock changes, seller or supplier edits, online links, refunds, and delivery actions. Local operation writes outside cash checkout are restricted. Browser authentication still uses the local PostgreSQL login records.

This release has a manual starting snapshot, with automatic uploads for supported cash checkouts. The missing parts are continuous online-to-local updates and cloud allocation/dispatch for a shortage that needs a later batch. If the hosted sale cannot be posted against its original stock or price, the request remains in the local ledger and hosted review queue. No matching cloud inventory or payment is created until the transaction is posted. Use this only on a staging branch until those flows are verified. Keep an updated local backup and do not overwrite an offline database containing unsynced sales.

## Set up a workstation on staging

1. Apply migrations 028 and 029 after 027 to the hosted QA database. Confirm the hosted branch uses test accounts and inventory. Register a dedicated QA checkout user and keep its actor ID the same on the two databases.
2. Install PostgreSQL and the PostgreSQL client tools on the Windows PC. Create an empty local database and a password-protected local application role. Configure PostgreSQL and the app to listen on loopback. Keep the workspace private to the designated PC.
3. Create a QA snapshot archive with `pg_dump -Fc` using the authorized direct QA connection. Exclude stored deployment credentials, old sessions, registered browsers and authentication verification tokens. Preserve the QA account identity and transactional UUIDs. The command examples below use PowerShell. Populate the connection variables in your local session and keep the archive in a restricted directory.

   ```powershell
   pg_dump --format=custom --file=pharmadev-workstation-qa.dump `
     --exclude-table-data=public.pharmadev_deployment_credentials `
     --exclude-table-data=public.pharmadev_auth_session `
     --exclude-table-data=public.pharmadev_auth_verification `
     --exclude-table-data=public.pharmadev_auth_rate_limit `
     --exclude-table-data=public.pharmadev_access_browser `
     --exclude-table-data=public.pharmadev_browser_session `
     --exclude-table-data=public.pharmadev_offline_checkout `
     $env:PHARMADEV_QA_SOURCE_URL

   pg_restore --exit-on-error --no-owner --no-privileges `
     --dbname=$env:PHARMADEV_QA_LOCAL_URL pharmadev-workstation-qa.dump
   ```

   A snapshot can still contain login hashes and business records. Use an isolated QA source and an encrypted or access-controlled location. Use a different local Better Auth secret and avoid copying cloud mail credentials or link secrets into the local environment.

4. In the workstation copy, configure `.env.local`. For the app origin, consistently use the address below in your browser. The import key belongs only in the trusted workstation environment and the hosted server deployment.

   ```dotenv
   DATABASE_URL=postgresql://WORKSTATION_USER:WORKSTATION_PASSWORD@127.0.0.1:5432/pharmadev_workstation
   BETTER_AUTH_URL=http://127.0.0.1:3000
   BETTER_AUTH_SECRET=use-a-separate-high-entropy-workstation-secret
   PHARMADEV_DISTRIBUTOR_CODE=primary-distributor
   PHARMADEV_LOCAL_POSTGRES=1
   PHARMADEV_OFFLINE_CLOUD_URL=https://your-staging-workspace.example.com
   PHARMADEV_OFFLINE_IMPORT_KEY=replace-with-a-unique-random-base64url-key
   ```

5. Set the same `PHARMADEV_OFFLINE_IMPORT_KEY` on the hosted deployment and leave `PHARMADEV_LOCAL_POSTGRES` off there. Generate a unique key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`. The key authorizes that workstation to submit cash checkouts on behalf of its enrolled workspace accounts. Keep it out of Git, browser code, logs and customer material.
6. Prepare the build while connected, then run the two commands in separate terminals from the same release folder. The local app can start with the internet disconnected.

   ```powershell
   npm ci
   npm run build
   npm run start -- --hostname 127.0.0.1
   ```

   ```powershell
   node --env-file=.env.local scripts/offline-sync.mjs --watch
   ```

7. Open `http://127.0.0.1:3000`, sign in with the QA account and open POS. Sign in again with the network disconnected to verify your actual local credentials work. Use a saved customer for any invoice with a balance. Use cash in the pilot and collect older invoice balances on the hosted app.

## Staging verification

- Disconnect the internet. Post one cash sale, print the receipt and reboot while still disconnected. Verify local stock, receipt and queue persist.
- Reconnect. Confirm the same OFF reference appears once in the hosted sales ledger, with one payment and the correct lot deduction. Run sync again and confirm it creates no extra posting.
- Post an online sale while the workstation is down, first with enough stock left and then on a separate test where it conflicts. An accepted offline checkout uploads once. A conflict remains visible at `/offline-sync` in the hosted owner session with its original checkout details and reason. The printed local receipt remains valid evidence of the local transaction.
- Take a local PostgreSQL backup before refreshing the workstation snapshot. Refresh from the hosted database into a separate empty local database only when the old queue has no pending or review records. Verify counts, invoice IDs and a sample balance before switching the local service to the refreshed database. Copying a cloud backup over active local work can lose unsynced records.
