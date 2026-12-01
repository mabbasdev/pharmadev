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

The catalog, Stock Levels, Barcode Management, the dashboard inventory summary, and the POS medicine picker share medicine identities from the catalog. Stock is In stock above the medicine threshold, Low stock when positive and at or below the threshold, or Out of stock at zero. The default threshold is 10 base units. A medicine without a warehouse quantity shows Not recorded. The seed creates no stock. Warehouse quantities can be recorded with Stock Levels once migration 006 is applied.

Open `/superAdmin` and turn off **Hide** and **Disable** for **Medicine History** to show its Inventory link and routes. Catalog deletion archives the entry with its references and history intact.

**Project currency** in `/superAdmin` updates the distributor-wide display currency. The numerical amounts remain as stored, including earlier purchase costs. This setting does not apply exchange rates.

## Medicine types and warehouse stock management

Apply `migrations/006_medicine_types_and_stock_management.sql` after migration 005. It adds a dedicated Type field and leaves the existing base unit intact. Existing records with exact matching base-unit names receive the matching Type. Choose a Type when adding a medicine or editing an unclassified record.

Open **Inventory > Stock Levels > Manage stock** and select a warehouse. The quantity is the new available balance at that warehouse. Set it to 0 to record no available stock. The low-stock threshold and Active/Inactive status apply to the medicine across all warehouses. Stock totals are calculated from the recorded warehouse balances. Changes appear in Medicine History when its feature is on. Stock Levels starts available. Its **Hide** and **Disable** controls in `/superAdmin` govern access and updates.

## Feature access and Stock Levels columns

Apply `migrations/007_feature_access_controls.sql` after migration 006. Open `/superAdmin` and expand a module to manage its subfeatures. **Hide** removes an entry and returns 404 for direct requests. **Disable** leaves the entry visible and routes it to a contact-your-administrator message. Module restrictions apply to subfeatures. With both switches on, Hide takes precedence.

Stock Levels saves its **Columns** preferences separately from Medicines for the current browser profile. Feature access settings apply to the configured local development distributor. The login, registration, and password-reset pages are front-end flows and still require an authentication backend.
