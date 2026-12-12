# Medicine catalog setup

Use an isolated Neon development database or branch. In that branch’s SQL Editor, run `migrations/001_medicine_catalog.sql` once, then run `seeds/001_medicine_catalog.sql`. The seed creates the primary distributor, its warehouse and lookup options, eight starting catalog entries and their initial reference costs. You can rerun the seed without duplicating or overwriting existing entries. It creates no warehouse stock.

Keep your Neon connection string in `.env.local` beside `package.json` as `DATABASE_URL`. Run `migrations/002_distributor_feature_flags.sql` once on the same branch after migration 001. Apply `migrations/003_medicine_catalog_preferences.sql` once after migration 002 to enable saved column preferences.

Run `npm install` and `npm run dev -- --hostname 127.0.0.1`. Open `/superAdmin` to manage **Medicines catalog** and **Medicine images** for the seeded primary distributor. The catalog starts enabled and the image placeholders start disabled unless a saved value overrides the default. Disabling the catalog blocks reads and writes through the Medicines page and its actions. The Feature Manager remains available so you can re-enable it.

If you already seeded the database with the original catalog, apply the one-time rename SQL supplied with this update before starting the app. The updated seed is for new setups.

The development distributor uses the `primary-distributor` code from the seed. The catalog and Feature Manager run on localhost in development until authenticated distributor membership and authorization are implemented. Next.js sets its runtime mode automatically.

## Column preferences

The Medicines page saves column choices in PostgreSQL. During local development, an HTTP-only browser cookie supplies a random profile ID. The same browser profile restores its preferences on reload. A different browser profile starts with the default columns. After account authentication is implemented, use the authenticated account ID for preference ownership.

## Pricing example

Medicine A starts with a $10 reference cost from Company A. Use **Actions → Record purchase cost** and enter $15.

- Leave the checkbox clear to retain the $10 reference and record $15 as the latest observed cost.
- Select **Use this cost as the new reference purchase price** to show $15 as the reference and $10 as the old reference. Earlier cost records are preserved. The selling price stays as entered.
- Costs are in the distributor’s configured currency and apply per base unit. Keep the distributor’s currency and medicine’s base unit consistent with historical records. Actual batch acquisition costs will be stored on receipt lines once batch receiving is implemented.

## Recommended fields

| Area | Recommended fields |
| --- | --- |
| Medicine identity | ID, distributor ID, SKU, medicine name, generic name, optional formula/composition, optional barcode |
| Catalog classification | Category ID, brand ID, base unit ID, prescription-required flag, active/inactive status |
| Pricing | Selling price on the medicine. Supplier, observed unit cost, timestamp and reference-update choice in separate purchase-cost history |
| Tracking | Created and updated timestamps. Add actor IDs once accounts are wired |
| Future inventory | Keep lot, expiry, warehouse, quantities and landed cost on batch, receipt and movement records. Derive available stock from those records |
| Future display settings | Store enabled columns per user or distributor and image availability as a distributor-level feature setting. Keep optional media, pack conversions and alternate barcodes in related tables when needed |

## Medicine pages and ImageKit

Apply `migrations/004_medicine_and_profile_images.sql` once on the same branch, after migration 003. It adds image metadata and an archive timestamp. **Delete** removes a medicine from the catalog while preserving its record, images, and purchase history.

Set `IMAGEKIT_PRIVATE_KEY` in `.env.local` and restart the development server to enable uploads. The key stays on the server. The Medicine images controls under `/superAdmin` govern uploads and image displays. Records without uploaded images use the shared local placeholder when images are enabled.

Each medicine supports one primary image and four secondary images. The upload service accepts JPEG, PNG, and WebP up to 4 MB per file. Upload paths use stable identifiers.

- Medicines: `/pharmadev/distributors/{distributorId}/medicines/{medicineId}/primary` and `/pharmadev/distributors/{distributorId}/medicines/{medicineId}/secondary/{number}`
- Profile photos: `/pharmadev/distributors/{distributorId}/profiles/{profileId}/avatar`

In local development, a profile photo is associated with an HTTP-only browser cookie until user accounts are implemented. ImageKit delivery URLs are public. Replacing or removing an image updates its app attachment. Previously uploaded assets remain in ImageKit.

## Stock availability, Medicine History, and currency

Apply `migrations/005_inventory_history.sql` once after migration 004. It adds a warehouse availability projection and records catalog and warehouse quantity changes prospectively. The migration preserves saved creation and archive timestamps and takes an initial snapshot of each existing catalog record. It cannot reconstruct changes made before this migration.

The catalog, Stock Levels, Barcode Management, the dashboard inventory summary, and the POS medicine picker share medicine identities from the catalog. Stock is In stock above the medicine threshold, Low stock when positive and at or below the threshold, or Out of stock at zero. The default threshold is 10 base units. A medicine without a warehouse quantity shows Not recorded. The seed creates no stock. Use Goods Received to post warehouse receipts and Stock Adjustments to record physical count differences.

Open `/superAdmin` and turn off **Hide** and **Disable** for **Medicine History** to show its Inventory link and routes. Catalog deletion archives the entry with its references and history intact.

**Project currency** in `/superAdmin` updates the distributor-wide display currency. The numerical amounts remain as stored, including earlier purchase costs. This setting does not apply exchange rates.

## Medicine types and warehouse stock management

Apply `migrations/006_medicine_types_and_stock_management.sql` after migration 005. It adds a dedicated Type field and leaves the existing base unit intact. Existing records with exact matching base-unit names receive the matching Type. Choose a Type when adding a medicine or editing an unclassified record.

Open **Inventory > Stock Levels > Manage stock** and select a warehouse. The quantity shows the recorded countable balance. Use this screen to edit the low-stock threshold and Active/Inactive status, which apply to the medicine across warehouses. Stock Levels starts available. Its **Hide** and **Disable** controls in `/superAdmin` govern access and updates.

## Feature access and Stock Levels columns

Apply `migrations/007_feature_access_controls.sql` after migration 006. Open `/superAdmin` and expand a module to manage its subfeatures. **Hide** removes an entry and returns 404 for direct requests. **Disable** leaves the entry visible and routes it to a contact-your-administrator message. Module restrictions apply to subfeatures. With both switches on, Hide takes precedence.

Stock Levels saves its **Columns** preferences separately from Medicines for the current browser profile. Feature access settings apply to the configured local development distributor. The login, registration, and password-reset pages are front-end flows and still require an authentication backend.

## Batch inventory ledger

Apply `migrations/008_batch_inventory_ledger.sql` after migration 007. Use a Neon development branch when reconciling your first opening balances. Existing warehouse quantities remain visible as **Unassigned stock**. In **Goods Received**, choose **Assign existing unallocated stock to lots** to convert counted quantities into verified lots and retain their costs. Unassigned, held, expired and in-transit stock is excluded from POS. No migration invents lot numbers, dates or costs.

Post a receipt with a unique supplier delivery reference. Each receipt line records its own cost. The Batch selling price overrides the catalog price when present. Eligible lots are allocated by expiry in the selected warehouse, with prices and costs saved on the posted invoice. The selected customer name is a receipt label. Cash, card and mobile payment choices record how payment was taken. An external payment provider does not process them.

Stock adjustments require a reason and post a signed movement on a receipt layer. Transfer dispatch removes the source quantity. An outstanding shipment can be received once at the destination or returned in full to its source. Draft orders copy reusable templates, and linked receipts enforce the remaining ordered quantity. The **Inventory Ledger** reconciliation uses received + adjustments - sold = on hand + in transit. Reported sales profit is gross profit, excluding tax and operating expenses. Posted movements, costs and document details are immutable. Currency selection is locked after the first posting to preserve comparability. Expiry is evaluated against the Asia/Karachi calendar date. Authenticated operator attribution still depends on the planned authentication backend.

## Reusable batches and individual stock units

Apply `migrations/009_reusable_batches_and_editable_stock.sql` after 008. The migration carries forward previously unassigned warehouse balances as ordinary stock without inventing manufacturer lots or costs. Known manufacturer lots remain available under **Expiry Management**. The Inventory Ledger screen was removed.

Use **Convert boxes** on supported quantity inputs to calculate boxes multiplied by units per box, plus any loose units. For example, one box of 20 leaves plus three loose leaves is 23 leaves. Existing recorded quantities keep their unit. The Leaf unit is available for medicines whose stock is counted by leaf.

A **Medicine Batch** is a reusable list with a number, fixed medicine quantities and purchase prices. Purchase Orders can use a batch, an order template or individual medicines. Batch prices are per individual unit and are copied to the order. Shipments can copy a complete batch or use individual lines. A shipment remains in transit until received, then its medicines appear in the destination warehouse. Orders and shipment records retain the batch number and original lines even if the batch is changed or deleted.

Stock without a manufacturer lot can be received, sold and transferred. Revenue remains available where the purchase cost is unknown. The cost and gross profit are shown as unavailable for affected totals.

## Warehouse shipment approvals and POS payments

Apply `migrations/010_shipment_approval_and_pos_customers.sql` after 009 on the same development branch. The migration retains posted shipments and sales and treats previously posted sales as fully paid.

In **Stock Transfers > New transfer**, select the source warehouse, choose its available medicines or search for individual medicines, and submit for approval. You can change the generated reference before submitting if it is unused. Approval validates current stock and dispatches the shipment. Receiving adds the quantities to the destination. Returning puts them back in the source.

Open a warehouse and use **Delete warehouse**. If it holds stock, request a relocation to another warehouse, approve it and confirm receipt. Return to the warehouse to delete it. Pending and in-transit transfers block deletion. Past sales and shipments retain their warehouse references.

Manage customer groups and discount rates in **Customers > Customer Groups**. In POS, select a saved individual or pharmacy to apply its group discount and see outstanding invoices. Payments are applied to the selected invoice. A saved account is required to leave a sale partially paid or unpaid, so it can be found again. Open **Invoice and receipt** to print a modern invoice or a 58 mm or 80 mm thermal receipt. Select the matching paper size in the printer settings.

## Checkout, sales and invoice formats

Apply `migrations/011_sales_checkout_and_invoices.sql` after 010 on the same branch. Existing sales receive short invoice references in posting order for their month. Stored sales, stock movements and payment amounts are preserved.

In Point of Sale, enter items, tax and discounts under **Order**. Continue to **Payment** to review totals, use exact payment or round cash up to the next whole currency unit, or leave a balance for a saved customer. Select earlier unpaid invoices in the Payment step to collect their remaining balances alongside the new sale. Either all selected payments and the sale post together, or none do.

Change the business name, contact details, footer and default thermal paper width in **Settings > Invoice**. New sales keep the branding present at checkout. Invoices issued before 011 use the current branding. All Sales stores column preferences for the current browser profile. An invoice PDF downloads using its invoice number as the filename.

**Issue Refund** records a full reversal of the sale and its collected payment. Select **Return the units to stock** only when the stock is back in the warehouse and eligible to sell. **Delete Sale** archives a sale from the lists. A sale with collected payments must be refunded before it can be archived. Posted payment and inventory history remain available.

## Sales history, delivery locations and item refunds

Apply `012_sales_delivery_and_returns.sql` after migration 011. **Sales History** includes active and archived sales, original invoices, payments and linked credit notes.

Save a delivery address or a precise latitude and longitude on a private customer or pharmacy profile. **Customer History** records changes starting with this migration. Paid sales can be marked dispatched from the sale or invoice screen. New sales capture the location on file at checkout. Existing sales with no saved snapshot use the current location at dispatch. A dispatch stores its destination so later profile edits do not change a link already shared with a rider.

Choose **Issue Refund** from the sale menu. Set the quantities for the items being returned and select Restock only for eligible units. The return credits the outstanding balance first, with any excess recorded as a payout. Each return saves a numbered credit note linked to the original invoice and posts its revenue and stock changes. Issue any payout using your payment channel and record it here. A partially refunded sale remains active until all remaining items are reversed.

**Super Admin** groups controls for business operations, staff and access, workspace tools, and configuration. Customer locations, customer history, rider dispatch and sales history can be controlled separately.

## Categories, customer statements, reporting and expiry alerts

Apply migration `013_customer_statements_reporting_expiry.sql` after 012 and install dependencies with `npm ci`. The category screen now uses the default distributor’s real records. A category referenced by a medicine is protected from deletion to preserve that relationship. Reassign the medicine first. Category images are optional PNG, JPEG or WebP files up to 250 KB.

Customer records can be archived from their profile and found again in **All Customers → Show archived**. Statements retain posted invoices, payments, credits and payouts for archived profiles. The selected period shows opening and closing balances. Public links share a read-only snapshot of the selected dates for up to 30 days. Replacing a link, revoking it, or archiving its customer cancels access. Copy the link when it is created. It is reachable only from devices that can open the app's host.

Sales, Purchase, Customer and Inventory reports export PDF and XLSX for the selected dates. Use a shorter date range if an export exceeds 5,000 rows. Inventory reports show stock movements. The dashboard reports gross posted sales before refunds, purchase receipt cost, and net sales revenue after refunds, excluding sales tax. Dates use Pakistan time. Revenue in the dashboard card is month-to-date regardless of the chart period.

Expiry alerts use the dated-lot inventory, including quantities in transit. In **Settings → Notifications**, enter the recipient and lead days and enable the digest. Super Admin can turn off **Expiry alert emails** under Notifications. The workspace bell and notifications page use the same saved read status.

Migration 014 expands the expiry email job to include stock alerts and configurable intervals. Keep mail credentials and the optional manual test secret server-side.

### Migration 014 — Lot expiry, stock alerts, sales reports and customer audit

Apply `db/migrations/014_expiry_stock_sales_profiles.sql` after migration 013, before starting the updated app. Date-only lots stay valid through the end of their existing expiry date in Pakistan time. Adding a time sets an exact cutoff. Unbatched inventory has no lot expiry.

Set the recipient and repeat interval in **Settings → Notifications**. Configure the database and SMTP and start with `npm run dev`. The dashboard checks for due expiry and stock digests when a visible tab opens or returns to the foreground, then about every 30 seconds while it stays visible. When all dashboard tabs are hidden or closed, checks resume on the next dashboard visit. PostgreSQL enforces the saved repeat interval across tabs and browsers.

On Vercel, set the database and SMTP variables for the deployment. The same dashboard requests run the digest check during use. The SMTP credentials stay server-side. Existing production access restrictions on the inventory and settings screens still apply.

Both test and automatic emails include HTML and plain text. Set optional `ALERT_EMAIL_BRAND_NAME`, `ALERT_EMAIL_SUBJECT`, and `ALERT_EMAIL_ACCENT` (six-digit hex, such as `#b6df48`) in the server environment to customize the template. Set `APP_PUBLIC_URL` to the HTTPS origin recipients can open and restart the app after changing environment variables.

Set `APP_PUBLIC_URL` to the app origin when using a reverse proxy so exported references point to the public deployment. New statement links can be copied again after a refresh. Use a stable, random, server-only `STATEMENT_LINK_SECRET` before generating them if you expect to rotate database credentials. Previously generated statement links remain valid until expiry or revocation and must be replaced once for the profile to recover the URL.

### Migration 015 — Purchase workflow and stock expiry assignments

Apply `db/migrations/015_purchase_workflow_expiry_assignment.sql` after migration 014. Purchase receipts become the source of record for All Purchases. Existing receipts appear automatically and show unpaid until supplier payments are recorded. Returns post stock reductions and purchase credits, and refund receipts are recorded separately. Deleting an unreceived draft preserves it in order history. Revoking a partially received order closes its remaining quantities and preserves the receipts.

Use **Expiry Management → Assign expiry** to move selected units into dated lots. Assignment preserves stock totals and unit costs, and it retains the original supplier receipt for later returns.

To send a one-off test email, save an alert recipient and enable at least one email alert in Settings. Run `curl -sS -X POST "http://localhost:3000/api/expiry-email?test=1" -H "Authorization: Bearer YOUR_EXPIRY_CRON_SECRET"`. A successful response reports `test-sent`. This sends to the saved recipient and leaves the automatic digest interval untouched.

### Migration 016 - Purchase documents and balances

Apply `db/migrations/016_purchase_documents.sql` after migration 015. New purchase orders and goods receipts support generated codes and searchable medicine selection. Existing references and balances are preserved. Set `APP_PUBLIC_URL` and a stable private `DOCUMENT_SHARE_SECRET` to enable read-only document QR links in the current development app.

### Migration 017 — Purchase delivery parts

Apply after migration 016. Adds linked delivery references, atomic receipt payments, Mobile as a payment method, and audited bulk deletion for drafts. Existing receipts retain their original document codes.

### Migration 018 — Goods receipt drafts and purchase dashboard

Apply migration 018 after 017. A new goods receipt can be saved as an unreceived draft with no payment. You can review and delete it or post it after the delivery arrives. Posted receipts are corrected through returns or revocation. The Dashboard displays net posted purchases, net supplier payments, and pending receipt balances separately.

### QA maintenance from Super Admin

Apply migration 019 to the dedicated QA branch before using third-party receipts. On the development machine, install PostgreSQL client tools (`psql`, `pg_dump`, and `pg_restore`) and make them available on PATH. Use a `pg_dump` major version at least as recent as the server.

Set these server-only values in `.env.local`:

```dotenv
PHARMADEV_QA_DATABASE_URL=
PHARMADEV_QA_ADMIN_KEY=
```

Use the direct, non-pooler connection string from the dedicated QA branch. The app's existing `DATABASE_URL` must point to the same branch and database. Set a random maintenance key of at least 32 characters. Restart the app, keep it local, and open **Super Admin → QA database tools**. The tools are available only in development and require the key on each request.

1. Download a database backup. The custom archive can be inspected with `pg_restore --list` and restored with `pg_restore --no-owner --no-acl --exit-on-error` into a separate empty test database. The download is limited to 64 MiB and two minutes.
2. On an existing workspace named **PharmaDev QA**, type `RESET PHARMADEV QA` and choose **Reset database data**. It clears the allowlisted application tables and preserves schema objects. Start with **Bootstrap workspace** if the QA database has an empty, migrated schema.
3. Bootstrap the workspace and apply feature switches. Choose **Insert all medicine data**, then **Insert basic config data** for the original QA fixtures and the QA Restock template. For delivery or email tests, set the QA pharmacy address and recipient in the app after seeding.

### Migration 022 — Medicines export, saved lists and stock corrections

Apply `db/migrations/022_medicine_catalog_stock_controls.sql` after Migration 021.

- **Medicines:** PDF and Excel downloads include all rows matching the current filters and the selected columns. For read-only sharing, configure `APP_PUBLIC_URL` and `DOCUMENT_SHARE_SECRET`. A link shows current matching rows for seven days and excludes purchase costs. Shared links follow the catalog's existing development-mode and feature access controls.
- **Saved medicine lists:** Select an expiry month to suggest an editable number such as `LOT-1-08:2027`. This label does not change a lot's actual expiry. Saving checks saleable stock across active warehouses. Order templates can still plan purchases without stock on hand. Shipments recheck stock in the source warehouse.
- **Stock corrections:** Receive supplier deliveries and documented opening stock in Goods Received. Use Stock Adjustments to count a specific receipt layer and record a reason. The adjustment stores the counted quantity and its difference, and keeps the original source and cost. Existing audit records remain available.

### Migration 023 — Sales invoices, settings and deliveries

Apply `db/migrations/023_invoices_settings_delivery.sql` after 022 on your existing workspace. Keep the current data. The 022 QA reset has a schema allowlist and will reject the additional 023 tables.

1. Enter the organization name, contact details and logo in **Settings → General**. Logo uploads use ImageKit and accept PNG or JPEG up to 512 KB. For Medica, enter **MEDICA HEALTHCARE DISTRIBUTION (PVT) LTD** in Organization name.
2. Enter the approved payment terms and warranty in **Settings → Invoice**. Use A4 and two-sided printing with long-edge binding for a monochrome printout. The A4 download uses color and includes the terms on the reverse page if they are configured.
3. Save the issuer name in **Settings → My Profile** before posting a new invoice. This checkout issuer reflects the development browser profile. Customer codes use the earliest recorded customer entry for legacy accounts, and the joining timestamp in Pakistan time for new accounts. New invoices record the available checkout details as a snapshot. Historical fields without a snapshot can be blank.
4. In **Delivery**, create a rider, assign a pending delivery, then dispatch, mark picked up, and mark delivered. Delivery personnel PDFs and delivery exports use the workspace controls. Public rider links only show name, vehicle and verification and can be revoked or replaced. CNIC and license images are kept in the local-development workspace and excluded from shared pages and PDFs.

Set `APP_PUBLIC_URL` to the working workspace origin for share links. Existing signed sales invoice links include the customer and delivery details printed on the invoice when available. Share them with the intended recipient.

## Seller workspace

Apply `db/migrations/026_seller_workspace.sql` after 025 and before starting the updated app. The distributor creates seller logins from **Sellers** and resets their passwords from **Settings → Security**. Existing workspace accounts keep distributor-level access. The existing device limit is shared across the deployment.

New sales record the signed-in operator. The original seller keeps attribution when the distributor revises an invoice. Older sales without an operator ID appear as historical activity. Archiving a seller preserves sales and returns. Expiring read-only history links require the deployment’s `APP_PUBLIC_URL`.

Use a staging branch to test two seller logins, both owners’ and sellers’ sales, previous-balance payments, partial refunds, invoice revisions, session revocation, branded documents, and public-link expiry or revocation before deploying.

## Seller operations and sale alerts

Apply `db/migrations/027_seller_operations.sql` after 026. Sellers can use the active customer directory and create customers. Their delivery lists, exports, rider assignments and status updates are scoped to shipments for their sales. The distributor manages delivery personnel records.

Configure the existing SMTP settings for sale emails. On a posted sale, PharmaDev queues one email and one in-app notification for each active distributor account and for the seller who posted it. Owner checkouts notify active distributor accounts. Revisions and checkout retries do not add new sale alerts. Pending email attempts are retried while someone uses the workspace. Email includes the invoice reference and sale ID. Walk-in notes appear on internal sale details.

On staging, use an owner and two seller logins. Test customer creation, walk-in checkout, notifications and independent read status, scoped delivery transitions, sales report exports, and a profile photo and PDF. Test separate seller comparison, a custom period, and narrow viewport layouts.

## Supplier profiles and offline checkout

Apply migrations 028 and 029 after 027. Supplier profiles and QA reset commands expect the updated schema. Use the preferred supplier on medicines for catalog lookup. Invoice supplier attribution follows the posted lot's receipt source. The license attachment requires workspace access and is excluded from public supplier history.

See [Offline workstation setup](OFFLINE_WORKSTATION.md) for the local PostgreSQL checkout pilot, release updates, and staging reconciliation.

## Purchase document snapshots

Apply migrations 030 and 031 after 029, or apply 031 alone if 030 is already installed. Back up the target before migrating. Use the current `db/qa/reset.sql` with the migration 031 schema on disposable QA targets only.

Migration 031 captures branding and available item identity for existing purchases as of the upgrade. New purchase orders and posted receipts and returns capture their own document identity. Invoice and receipt reprints use the saved branding and line details. Payment status, outstanding balance and refund totals continue to reflect subsequent transactions. For existing orders, an authorized order revision can change the supplier or the ordered lines.

In QA, export a purchase order, receipt, invoice and purchase return. Rename the distributor, supplier and medicine, then compare each reprint with its earlier export. Check that a subsequent supplier payment updates the balance without changing the saved branding or item identity.
