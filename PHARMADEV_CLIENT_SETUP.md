# Set up one PharmaDev client

This guide starts from patch 025. Each client gets a separate app deployment, Neon project and ImageKit account. Deploy from the same Git repository and configure each project with its own variables. Keep the same domain and database throughout a client's onboarding.

## 1. Apply the patch and check the database

```bash
git -c core.whitespace=cr-at-eol apply --check --whitespace=error pharmadev-026-client-auth.patch
git -c core.whitespace=cr-at-eol apply --whitespace=error pharmadev-026-client-auth.patch
npm ci
```

For an existing installation, verify migrations 001 through 023 have already been applied. Make a backup or Neon branch and apply `db/migrations/024_client_auth.sql` once in the SQL Editor on that branch. When the branch is verified, apply 024 once in the client's production database. Migration 024 adds access tables and customer fields. It does not require a reset or reseed.

For a new client, create the Neon project under their agreed account, apply the files in `db/migrations` in numeric order, then seed the initial distributor and lookup configuration. For a clean workspace, run this on the **empty, migrated** database:

```sql
INSERT INTO distributors (code, name, currency)
VALUES ('primary-distributor', 'CLIENT LEGAL NAME', 'PKR')
ON CONFLICT (code) DO NOTHING;
```

Then create the actual brands, categories, units, types, and warehouses through the ERP. Use the existing catalog seed only if you want the bundled starter catalog records. Set `PHARMADEV_DISTRIBUTOR_CODE` to the row you actually configured.

## 2. Configure the deployment

1. Set up the client's ImageKit account and obtain a private API key. Give Deviconix named access to each provider account where possible.
2. Add the variables from `client.env.example` to `.env.local` for development and to the client's hosting project for production. Use a client-specific Neon connection string and ImageKit private key. Store real values in your password manager or hosting project.
3. Set `APP_PUBLIC_URL` and `BETTER_AUTH_URL` to the exact origin staff will visit. For development use the same origin in the browser and environment, including the port and choice of `localhost` versus `127.0.0.1`. For the live project use its HTTPS client domain.
4. Generate a fresh value for each of `BETTER_AUTH_SECRET`, `PHARMADEV_ADMIN_ACTIVATION_KEY`, `PHARMADEV_CREDENTIALS_KEY`, `DOCUMENT_SHARE_SECRET`, and `STATEMENT_LINK_SECRET`. Run the following command once **per value**. Keep the activation and credential-encryption keys in your vault.

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

5. Set `PHARMADEV_ADMIN_EMAIL` to your own recovery mailbox. Configure a transactional SMTP sender using either `SMTP_URL` and `SMTP_FROM`, or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM`. If the SMTP account requires a verified sender, use an address it authorizes.
6. Create one hosting project from the shared repository for this client. Use a plan that permits commercial use when client staff begin using it for their operations.

**Existing settings.** Check older environment examples and Git history for credential-looking values. Rotate any that were real and remove them from old examples. For an existing install with valid unique share-link keys, preserve those keys across deployment updates if previously issued links must keep working. Replacing a document signing key invalidates its old signed links. If the statement encryption key used the database URL as its fallback, preserve that value as the dedicated statement encryption key before rotating the database connection, or issue replacement statement links.

## 3. Create your administrator

In an interactive terminal, from the application directory, run the following with the admin email set in `.env.local`. Enter your name and choose a strong, unique password when prompted.

```bash
node --env-file=.env.local scripts/admin-account-sql.mjs
```

Copy the printed SQL into the same client's Neon SQL Editor and execute it. Treat the generated SQL as sensitive because it contains a password hash. Run `npm run dev` locally or deploy normally.

- **Local development** — Visit `/superAdmin`. The 404 page includes a development-only activation link.
- **Production** — Bookmark `https://CLIENT-APP/access/activate#YOUR_ACTIVATION_KEY` privately. Open it, click **Continue**, then sign in with your admin email and password. The activation key stays in the URL fragment until you submit it on the activation page. The activation expires after eight hours and signs no one in by itself.
- **Recovery** — Activate the browser, choose **Forgot password?**, and open the emailed link in the same browser. Set the new password on that page. Your existing password stays valid until the change succeeds, after which existing admin sessions are revoked. The link expires in 20 minutes and can be used once.

## 4. Create the first staff account

1. In `/superAdmin` open **Client access → Staff accounts**.
2. Enter the name that should appear as **Issued by**, the client's login email, and a strong password of at least 12 characters. Select **Generate SQL**, then **Copy SQL**.
3. Switch to the matching client database in Neon. Paste and run the query once. Refresh the admin page to see the account.
4. Share the client's app URL and deliver the initial password through your chosen secure channel. Staff use `/login` with their email and password. Direct signup and self-service recovery are disabled.
5. For a staff password change, generate a fresh query with the **same email**, intended invoice name, and new password, then run it in the same database. Their account ID remains the same and their active sessions end. An existing revocation stays in place until you restore access in the console.

The first three distinct browser profiles that sign in successfully occupy the deployment's three slots. Tabs in the same browser profile share a slot. Signing out keeps the slot available for reuse by that browser. Clearing cookies or moving to a new browser profile requires a new slot. Release an old browser from **Registered browsers** if the limit is reached. Adjust the limit as needed. Keep an independent browser profile for your administrator if you are also testing the staff account.

## 5. Run an onboarding check

1. In a private window, confirm that `/superAdmin` returns 404 in production and `/sales/pos` redirects to staff sign-in.
2. Sign in as the first staff user. Create a pharmacy customer with a license number, optional expiry date, contact person, email and address. Confirm that the customer directory and profile display the details.
3. Create a new sale. Compare **Issued by** and **License #** in the invoice preview, printable invoice, PDF, and read-only link. New sales and credit notes use the signed-in staff name. New invoices snapshot the pharmacy license at issuance. Individual customers show a dash in that field. Older documents keep their existing snapshots.
4. Publish a targeted message and acknowledge it using **Thanks for reminding**. Confirm the count increases in the private console. Try a browser revocation and restore, and a workspace suspension and restore. Suspension blocks staff access and public share URLs on that deployment.
5. Confirm the admin recovery email is deliverable. Test this before handing off the app. For image uploads, test the client's own ImageKit account before onboarding.

The credentials table tracks provider account labels and password-vault references. Its ImageKit override is encrypted, write-only, and takes effect for future uploads. Neon connection changes and Better Auth secret changes go through the hosting project's server environment variables and a redeploy because the app uses them to reach the console in the first place.

## Git commit

```bash
git add .
git commit -m "feat: add per-client authentication and access controls"
```
