# Set up one PharmaDev client

Each client gets a separate app deployment, Neon project and ImageKit account. You can deploy the same Git repository to multiple hosting projects. Configure each project with its own variables, database and domain.

## A. Update your current PharmaDev

1. Apply patch 028 after patch 027, then run migration `025_superadmin_setup_and_expiry_lots.sql` in your existing Neon database. Keep your current Neon project, ImageKit account, and existing environment values.
2. Open `http://localhost:3000/superAdmin` after restarting development. The development 404 shows **Open admin sign-in (development)** below the two regular 404 buttons. It is shown only on the exact Super Admin URL.
3. Activate, sign in, then use **Getting Started** for the operator guide, **Configuration** to edit distributor identity, or **Database tools** for backups and SQL.

```bash
git -c core.whitespace=cr-at-eol apply --check --ignore-space-change --whitespace=error --exclude=PHARMADEV_CLIENT_SETUP.md pharmadev-028-admin-customers-expiry.patch
git -c core.whitespace=cr-at-eol apply --ignore-space-change --whitespace=error --exclude=PHARMADEV_CLIENT_SETUP.md pharmadev-028-admin-customers-expiry.patch
npm ci
```

## B. Prepare a new client

Create a new Neon project and ImageKit account for the client and create a separate hosting project tied to their domain. In the empty Neon database, apply migrations **001 through 025** in order and run `db/qa/bootstrap.sql` to seed the basic admin settings. Set `PHARMADEV_DISTRIBUTOR_CODE` in the deployment environment. Once you have created the admin account, sign in to **Super Admin → Configuration** to register the client’s legal name and currency.

The bootstrap is for base configuration, including required medicine lookups. The QA scripts below are for a separate test database. Set up actual warehouses, suppliers, medicines, and staff in the new client's app. Avoid copying another client's database or environment file.

### Configure the new deployment

1. Set up the client's ImageKit account and obtain a private API key. Give Deviconix named access to each provider account where possible.
2. Use one private `.env` file per client for local use. An existing `.env.local` can still be used. Import the values into that client's hosting project for production. Keep these files out of Git. Use a client-specific Neon connection string and ImageKit private key. Store real values in your password manager or hosting project.
3. Set `APP_PUBLIC_URL` and `BETTER_AUTH_URL` to the exact origin staff will visit. For development use the same origin in the browser and environment, including the port and choice of `localhost` versus `127.0.0.1`. For the live project use its HTTPS client domain.
4. Generate a fresh value for each of `BETTER_AUTH_SECRET`, `PHARMADEV_ADMIN_ACTIVATION_KEY`, `PHARMADEV_CREDENTIALS_KEY`, `DOCUMENT_SHARE_SECRET`, and `STATEMENT_LINK_SECRET`. Run the following command once **per value**. Keep the activation and credential-encryption keys in your vault.

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

5. Set `PHARMADEV_ADMIN_EMAIL` to your own recovery mailbox. Configure a transactional SMTP sender using either `SMTP_URL` and `SMTP_FROM`, or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM`. If the SMTP account requires a verified sender, use an address it authorizes.
6. Create one hosting project from the shared repository for this client. Use a plan that permits commercial use when client staff begin using it for their operations.

**Existing settings.** Check older environment examples and Git history for credential-looking values. Rotate any that were real and remove them from old examples. For an existing install with valid unique share-link keys, preserve those keys across deployment updates if previously issued links must keep working. Replacing a document signing key invalidates its old signed links. If the statement encryption key used the database URL as its fallback, preserve that value as the dedicated statement encryption key before rotating the database connection, or issue replacement statement links.

### Create your administrator

In an interactive terminal, run the following with your chosen admin email set under `PHARMADEV_ADMIN_EMAIL`. Enter your name and a fresh password at the hidden prompt. Substitute `.env.local` if that is your local file.

```bash
node --env-file=.env scripts/admin-account-sql.mjs
```

Copy the printed SQL into the same client's Neon SQL Editor and execute it. Treat the generated SQL as sensitive because it contains a password hash. Run `npm run dev` locally or deploy normally.

- **Local development** — Visit `/superAdmin`. The 404 page includes a development-only activation link.
- **Production** — Bookmark `https://CLIENT-APP/access/activate#YOUR_ACTIVATION_KEY` privately. Open it, click **Continue**, then sign in with your admin email and password. The activation key stays in the URL fragment until you submit it on the activation page. The activation gives you ten minutes to sign in. After sign-in the grant is attached to your session for up to eight hours. Signing out clears the grant.
- **Recovery** — Activate the browser, choose **Forgot password?**, and open the emailed link in the same browser. Set the new password on that page. Your existing password stays valid until the change succeeds, after which existing admin sessions are revoked. The link expires in 20 minutes and can be used once.

### Create the first staff account

1. In `/superAdmin` open **Client access → Staff accounts**.
2. Enter the name that should appear as **Issued by**, the client's login email, and a strong password of at least 12 characters. Select **Generate SQL**, then **Copy SQL**.
3. Switch to the matching client database in Neon. Paste and run the query once. Refresh the admin page to see the account.
4. Share the client's app URL and deliver the initial password through your chosen secure channel. Staff use `/login` with their email and password. Direct signup and self-service recovery are disabled.
5. For a staff password change, generate a fresh query with the **same email**, intended invoice name, and new password, then run it in the same database. Their account ID remains the same and their active sessions end. An existing revocation stays in place until you restore access in the console.

The first three distinct browser profiles that sign in successfully occupy the deployment's three slots. Tabs in the same browser profile share a slot. Signing out keeps the slot available for reuse by that browser. Clearing cookies or moving to a new browser profile requires a new slot. Release an old browser from **Registered browsers** if the limit is reached. Adjust the limit as needed. Keep an independent browser profile for your administrator if you are also testing the staff account.

### Run an onboarding check

1. In a private window, confirm that `/superAdmin` returns 404 in production and `/sales/pos` redirects to staff sign-in.
2. Sign in as the first staff user. Create a pharmacy customer with a license number, optional expiry date, contact person, email and address. Confirm that the customer directory and profile display the details.
3. Create a new sale. Compare **Issued by** and **License #** in the invoice preview, printable invoice, PDF, and read-only link. New sales and credit notes use the signed-in staff name. New invoices snapshot the pharmacy license at issuance. Individual customers show a dash in that field. Older documents keep their existing snapshots.
4. Publish a targeted message and acknowledge it using **Thanks for reminding**. Confirm the count increases in the private console. Try a browser revocation and restore, and a workspace suspension and restore. Suspension blocks staff access and public share URLs on that deployment.
5. Confirm the admin recovery email is deliverable. Test this before handing off the app. For image uploads, test the client's own ImageKit account before onboarding.

The credentials table tracks provider account labels and password-vault references. Its ImageKit override is encrypted, write-only, and takes effect for future uploads. Neon connection changes and Better Auth secret changes go through the hosting project's server environment variables and a redeploy because the app uses them to reach the console in the first place.

## C. Database maintenance

Open **Super Admin → Database tools**. Save the base settings and current module SQL before a reset so they remain available after the login records are cleared.

| Operation | How to run it |
|---|---|
| Save a complete backup | Install PostgreSQL client tools on your computer, add the client's direct Neon connection under `PHARMADEV_BACKUP_DATABASE_URL`, then run `node --env-file=.env scripts/client-backup.mjs`. Substitute `.env.local` if appropriate. The file goes into `backups/` with the distributor name and timestamp. Keep dumps private. |
| Download from the help book | In local development, set the same direct connection and a random `PHARMADEV_QA_ADMIN_KEY` of 32 or more characters. Restart the app, sign in to Super Admin, and enter the maintenance key under **Download database backup**. Use the terminal command for hosted deployments and backups over 64 MB. |
| Reset data and retain the schema | Use the reset SQL from the help book. Back up first and verify the destination and distributor identity. Change the confirmation placeholder only when ready. A reset deletes accounts and sessions along with business data. Run the basic admin seed, generate and run a fresh admin account query, then register the distributor in Super Admin. Reapply saved module settings after registration if needed. |
| Seed QA data | On an isolated branch, use the legal name **PharmaDev QA**, code **primary-distributor**, and **PKR**. Use **Super Admin → QA Data** to run the warehouse, medicine, and basic operating data seeds in order. |

The PostgreSQL archive covers the client's database, including its schema and records. External ImageKit assets and provider configuration are managed separately. Keep the client’s auth, credential encryption, and share-link secrets in your vault so you can recover the deployment with its existing records.

## Git commit

```bash
git commit -m "feat: improve client onboarding, customer management and lot expiry"
```
