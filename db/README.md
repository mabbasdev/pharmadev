# Medicine catalog setup

Use an isolated Neon development database or branch. In that branch’s SQL Editor, run `migrations/001_medicine_catalog.sql` once, then run `seeds/001_demo_medicine_catalog.sql`. The seed creates the demo distributor, its warehouse and lookup options, eight fictional catalog entries and their initial reference costs. You can rerun the seed without duplicating or overwriting existing entries. It creates no warehouse stock.

Keep your existing connection string in `.env.local` beside `package.json`. Set these values alongside it.

```dotenv
PHARMADEV_DEV_INVENTORY=true
PHARMADEV_DEV_DISTRIBUTOR=demo-distributor
PHARMADEV_MEDICINE_IMAGES=false
```

Run `npm install` and `npm run dev -- --hostname 127.0.0.1`, then open `/inventory/medicines`. This catalog assumes one configured development distributor and is enabled only in Next.js development mode. Run it on localhost. Authenticated distributor membership and authorization are required before this feature can be enabled for deployment.

Run `migrations/002_distributor_feature_flags.sql` once on the same branch, after migration 001. Open `/superAdmin` on the localhost dev server and toggle **Medicine images**. The database setting takes precedence over `PHARMADEV_MEDICINE_IMAGES`, which supplies the starting value until you first save the switch. Changes apply to the list and detail dialog on the next visit or refresh. Super Admin is available only under the same local development setup as the catalog. The Columns menu controls table visibility for the current page session.

## Pricing example

Demo Medicine A starts with a $10 reference cost from Company A. Use **Actions → Record purchase cost** and enter $15.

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

The stock column displays a dash until inspected receipts and warehouse stock movements are wired.
