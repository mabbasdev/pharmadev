# PharmaDev complete QA plan

**Baseline** — Uploaded PharmaDev build, migrations 001–017, Next.js 16.3.5. Run in development against a dedicated Neon QA branch. This plan uses Medicine A–H. All quantities are individual base units and all figures in the core run are in PKR.

Record the branch, build or commit, browser, viewport, Pakistan calendar day, feature settings, and tester. For each test record Pass, Fail, Blocked, or UI only. Capture the document reference, expected result, actual result, and screenshot on a failure. Verify persisted results after a refresh. For stock or payment discrepancies, capture the source record and affected totals before doing further transactions.

## 1. Reset, bootstrap and feature selection

| ID | Action | Expected result |
| --- | --- | --- |
| SET-01 | Select a dedicated QA branch in Neon and stop the app. Check the workspace row using `SELECT code, name, currency FROM public.distributors;`. In the reset script set the existing workspace name and enter its confirmation phrase only after checking the selected branch. Execute the whole file. | All 47 PharmaDev tables are empty, including sales, purchases, ledger, audit rows, flags, and lookup data. Views, functions, triggers, indexes, constraints, and tables remain available. Migration 017 adds a view and functions, so the table count remains 47. |
| SET-02 | Run the bootstrap and point local `.env.local` at the QA branch. Start with `npm run dev`. Open `/superAdmin`. | Workspace **PharmaDev QA**, currency **PKR**, 8 types and 8 units, General category and Unspecified brand. Medicines, warehouses, customers and inventory documents are empty. |
| SET-03 | Manually set SuperAdmin features. Keep parent modules and children needed for this run available. Enable Medicine History if testing it. Refresh. | Availability reflects past saves. Hidden features disappear from navigation and their direct routes are blocked. Disabled features remain visible with an access message. Restore settings after dedicated Hide and Disable tests. |
| SET-04 | Run the medicine QA seed once. Refresh Medicines and recheck one saved feature flag. | Exactly eight QA medicines and eight reference costs are inserted on a clean run. Company A and the matching categories exist. Your feature decisions still apply. There is zero stock and no purchase order, receipt, customer, or sale. |
| SET-05 | On the isolated branch, change one catalog price or threshold, rerun the seed before posting any documents, and verify the change survived. Restore the fixture value before the core run. | Existing SKUs and prices remain as edited, no duplicate cost rows are created, and settings persist. A conflicting barcode belonging to a different SKU rolls back the seed. |
| SET-06 | Open dashboard, Medicines, Warehouses, All Sales, All Purchases, and Customers. | Empty transactional sections render usable states. Medicine and type lookups are populated. A selling warehouse becomes selectable after you create one. |

### What to keep available in SuperAdmin

| Area | Keep available for the full implemented test | Separate UI check or disable |
| --- | --- | --- |
| Inventory | Medicines, Stock Levels, Warehouses, Categories, Transfers, Stock Adjustments, Stock Ledger, Expiry Management, Barcode Management, Batches, Order Templates, Medicine History | Standalone Brands and Units management screens use local content. Medicine forms still use database-backed lookup values. |
| Purchases and Sales | Purchase Orders, Goods Received, All Purchases, Returns, Suppliers, POS, All Sales, Sales History, Invoices, Sales Returns | Quotations is a UI flow. |
| Customers and reporting | Customers, Groups, Transactions, History, Reports and all report children, Notifications | Standalone Finance screens are UI flows. The accounting sign-off uses live purchase and sales reports. |
| Settings and access | Invoice, Notifications, workspace currency, optional medicine images, optional expiry email | General, Pharmacy Profile, Business, Payment, Security, Tax and Appearance settings require separate persistence checks. Staff & Access, Authentication and Prescriptions are UI-only for this sign-off. Header theme persistence is a separate browser check. |

## 2. Test data and manual setup

Seeded medicine names are Medicine A through Medicine H. The generic name and formula are `Compound A` and `Example composition A` and follow the same pattern through H. The 13-digit barcodes are `0000000000001` through `0000000000008`. Brand is Unspecified for all. Type and base unit use the same value below. Images and stock start empty.

| SKU | Category | Type and unit | Rx | Status | Sell | Reference cost | Low threshold |
| --- | --- | --- | --- | --- | ---: | ---: | ---: |
| QA-A | Pain Relief | Tablet | No | Active | 20.00 | 10.00 | 5 |
| QA-B | Allergy Care | Capsule | Yes | Active | 12.50 | 7.50 | 5 |
| QA-C | Digestive Care | Bottle | No | Active | 9.75 | 5.25 | 3 |
| QA-D | Pain Relief | Tablet | Yes | Active | 30.00 | 17.20 | 5 |
| QA-E | Allergy Care | Tablet | No | Active | 4.50 | 2.25 | 2 |
| QA-F | Digestive Care | Capsule | Yes | Inactive | 15.00 | 8.00 | 2 |
| QA-G | Allergy Care | Bottle | No | Active | 22.00 | 13.10 | 2 |
| QA-H | Pain Relief | Capsule | Yes | Active | 26.00 | 14.00 | 2 |

| Entity | Create or configure manually |
| --- | --- |
| Warehouses | MAIN / Main Warehouse / Islamabad, EAST / East Warehouse / Rawalpindi, TEMP / Temporary Warehouse / QA only. Keep TEMP empty. |
| Suppliers | Company A is seeded so initial reference costs have a supplier. Register Company B and verify the toast and saved record. Enter QA Vendor directly on a third-party receipt later. |
| Groups | New 0%, Verified 0%, VIP 10%. Create or edit the groups in the app. |
| Customers | Ayesha QA / Individual / VIP / 03000000001. Bilal QA / Individual / New / 03000000002. East QA Pharmacy / Pharmacy / Verified / 03000000003. Give the pharmacy a location you control. |
| Order Template | QA Restock with A × 60 at 10.00, B × 20 at 7.50, C × 10 at 5.25. Total 90 units and 802.50. |
| Invoice | Business name PharmaDev QA, QA Office, Islamabad, footer QA Receipt V1, 80 mm. |
| Alerts | Use an inbox you control. Enable expiry email, in-app stock and stock email. Set 3-day expiry lead and 1-hour repeat. |
| Extra fixtures | QA Unused category is seeded for rename/delete. Use a separate scratch category and temporary medicine with a unique SKU to test creation. Reserve E for out-of-stock, G for archive, H for stock adjustment and expiry. |

## 3. Core transaction run

Keep all core postings on the same Pakistan day. Use MAIN. Set extra sale discounts and tax to zero. VIP group pricing still applies. Keep lot-level selling prices blank.

| ID | Input | Expected result |
| --- | --- | --- |
| PO-01 | Create PO-101 for Company A from QA Restock. Review order date and suggested reference in the form. | 90 ordered, 90 remaining, 802.50, Open / Unpaid. No stock posts. |
| GR-01 | Start from the order or choose it in Goods Received. Accept GR-101-A. Receive A × 40 at 10.00 unbatched and B × 20 at 7.50 in B-L1 expiring 180 days ahead. Leave amount paid blank. | 550.00. 30 units outstanding. PO Partially received / Unpaid. GR-101-B shown as planned, and GR-101-A links back to the PO. |
| GR-02 | Receive against PO-101 again. Accept GR-101-B. A × 20 at 10.00 unbatched and C × 10 at 5.25 in C-L1 expiring 180 days ahead. Leave amount paid blank. | 252.50. PO Received / Unpaid with 0 outstanding; both linked receipts are visible. |
| GR-03 | Post VEND-001, standalone from QA Vendor, A × 9 at 12.00. | 108.00; A reaches 69 saleable units, PO column blank. |
| GR-04 | Post GRN-102, standalone from Company B, D × 3 at 17.20. | 51.60; D low against threshold 5; E out of stock. |
| EX-01 | Assign 20 A from GR-101-A into A-SOON, expiring 2 days ahead. | A-SOON has 20. Physical and saleable A remain 69. The remaining units retain their previous lot allocation. |
| PP-01 | On GR-101-A record payments of 200 and 350 via two distinct methods. | GR balance 550 → 350 → 0. PO payment Partially paid. GR-101-B still has 252.50 due. Payment history carries amount, method, and receipt. |
| PR-01 | Return 2 B from GR-101-A for Supplier return, then record refund receipts of 5 and 10. | Credit 15; B stock 18; refund settled; PO-101 reopens 2 B outstanding. |
| PR-02 | Revoke VEND-001 before selling or moving any of its units. Use reason Duplicate invoice. | Credit 108; A stock 60; no cash refund due on the unpaid receipt. Revocation remains traceable. |
| SA-01 | Walk-in sale 2 A, tender 50 cash. | Total 40, change 10, A stock 58. Invoice has a reference and its receipt is printable. |
| SA-02 | Sell 2 B to Ayesha QA. Collect 10 at checkout and 12.50 from Sale Details. | Subtotal 25, VIP total 22.50, due 12.50 → 0. B stock 16. |
| SR-01 | Refund 1 B on SA-02 into stock and pay cash refund. | Refund 11.25, B stock 17. Customer closing balance 0. The refund and original are cross-linked. |

### Reconcile before testing edge cases

| Screen | Expected |
| --- | --- |
| Stock Levels → MAIN | A 58, B 17, C 10, D 3 |
| Sales Reports | Gross 62.50, refunds 11.25, net sales 51.25 |
| Profit & Loss | Net cost of goods sold 27.50, gross profit 23.75 |
| Purchase Reports | Gross receipts 962.10, credits 123.00, net cost 839.10 |
| Tax Reports | Net sales tax 0.00 |
| Ayesha QA transactions and statement | Closing balance 0.00 |

When a report displays only net figures, reconcile against its receipt, credit or refund lines. Use the same date and filters inside and outside the export. Set the Expiry Reports window to include A-SOON.

## 4. Inventory coverage

| ID | Exercise | Acceptance |
| --- | --- | --- |
| CAT-01 | Search A by name, generic name, formula, SKU and barcode. Combine category, brand and stock-status filters. Clear filters. | Results come from the seeded record and compound correctly. |
| CAT-02 | Quick View A, close with Escape, outside click and close button. Use Details and Edit. Change a field, refresh, check history, then undo. | Catalog, detail and history stay aligned. Keyboard focus returns sensibly after dialogs close. |
| CAT-03 | Create a new medicine, then try its SKU and barcode on separate records. Check required name, unit and valid prices. | Unique record succeeds. Duplicates or invalid input leave the catalog unchanged. |
| CAT-04 | Rename QA Unused, delete it, attempt deletion of a category in use, then archive G. | Unused record can be removed. Referenced records remain consistent. Archived G leaves active results and is traceable. |
| CAT-05 | Record reference cost 10, then 12 on A, selecting reference on each save. Save another purchase cost as history only. | Current reference 12, old 10. The history-only entry and historical receipt costs remain traceable. |
| INV-01 | Toggle Stock Levels columns, filter MAIN/EAST, change D threshold, verify after refresh. | Warehouse counts and medicine-level status are consistent with the threshold. |
| INV-02 | Receive opening H × 10 in a valid lot at 14. Adjust −2 with a reason, then count 9. | Physical stock 10 → 8 → 9 with document and ledger history. Excessive adjustment and stale count are rejected. |
| INV-03 | Assign one H to a past expiry and inspect expiry/stock/POS. | Physical stays 9, saleable becomes 8, POS cannot sell 9. |
| INV-04 | Search expiry by SKU, name and lot. Review lot date, warehouse distribution, assignment history and any available lot controls. | Results update from the same inventory records. Invalid dates, excessive allocation and unavailable lots are rejected. |
| WH-01 | Request TR-101 for 5 A from MAIN to EAST. Approve and receive. Try repeating receipt, receiving before approval, and an excessive transfer. | After the valid transfer MAIN has 53 and EAST has 5. Combined A remains 58. Invalid actions do not post duplicate stock. |
| WH-02 | Create/edit an empty warehouse, attempt duplicate code and transfer to same warehouse. Test deleting TEMP and deleting MAIN with stock. | Duplicate/invalid transfer rejected. TEMP can be removed. MAIN must satisfy the stock check. Historical documents retain warehouse context. |
| INV-05 | Create a medicine group and a reusable template. Edit quantities, check optional unit price and computed totals, then use each where supported. Try a repeated item and archive a disposable group. | Selection, totals, validation, version checking and archive reflect consistently. A reusable group is separate from the physical lot displayed in Expiry. |
| BAR-01 | Look up A by its 13-digit barcode. Use available label and print flows. Scan or key the code in POS. Try one unknown code. | Leading zeroes survive and lookup/labels resolve to A; unknown code does not add a different item. |
| IMG-01 | With ImageKit configured, toggle medicine images on. Upload a PNG and JPEG as primary/secondary, refresh, try an oversized file, and test image disable. | Correct images persist; invalid upload is rejected; label and picture controls follow policy. |

## 5. Purchases and returns

| ID | Exercise | Acceptance |
| --- | --- | --- |
| PUR-01 | Register Company B; retry duplicate; inspect supplier details and associated purchase list. | Success toast, duplicate rejected, linked records match supplier. |
| PUR-02 | Create draft H × 5 at 14, edit to 7, then revoke with reason. Delete one draft and two selected drafts separately. | Total changes to 98; closed orders remain in history; existing posted receipts are protected. |
| PUR-03 | Create a new order of 60 units. | Ordered 60 and remaining 60 until a receipt is posted. |
| PUR-04 | On a separate PO of 100 units at 1, receive 60 and pay 60 in the receipt form. Post the remainder later without payment. | First delivery is paid, the planned second part shows 40 and no stock. On posting the second part, order Received / Partially paid with 40 due. Settle the second part as 15 by Card and 25 by Cash and verify all three transactions. |
| PUR-05 | On another 100 order, post all stock with a 60 payment. Try posting a fresh receipt with payment above the receipt total. | First is Received / Partially paid, 40 due. Overpayment does not post the receipt or stock. |
| PUR-06 | Try a duplicate PO or GR number, quantities greater than remaining, and a second payment submission. | Validation prevents duplicate documents and unexpected ledger/payment rows. IDs and references remain traceable after refresh. |
| PUR-07 | Search by PO and supplier, try relevant status filters, and check each list and cross-link. Print/download PO and open its QR link if configured. | Order, schedule, individual posted delivery, and All Purchases agree. Standalone receipt has no linked PO. |
| PUR-08 | Attempt a return above available stock and a revocation on a purchase whose units were sold. | Operation refuses invalid quantities; no new credit, refund or stock movement. |

Run PUR-04 and PUR-05 after core reconciliation. They change purchase totals.

## 6. Sales, customers and public documents

| ID | Exercise | Acceptance |
| --- | --- | --- |
| POS-01 | Check warehouse switching, inactive F, unstocked E, empty cart, multiple item lines, removal, and excessive quantity. | Catalog availability follows the selected warehouse. Empty/invalid carts cannot post and warehouse quantities stay correct. |
| POS-02 | Switch between Exact and Round up on one C for 9.75. In a separate sale test one A at 20 plus 10% tax. | C rounds to 10 cash with 0.25 change. A shows 2 tax and 22 total. Verify invoice and Tax Reports. |
| POS-03 | Test explicit discount and VIP group discount using separate receipts. Compare checkout, receipts and reports. Pay one sale using Cash, Card, or Mobile as appropriate. | Checkout totals, customer group, tender, paid amount and method agree. Noncash amounts do not create cash change. |
| POS-04 | Sell 2 C for 19.50 to Bilal on credit. Try deleting his profile while the balance is open. Use the eligible revision flow to change the sale to 1 C and collect 9.75. | Deletion is blocked while money is owed. Original and replacement invoice references link, corrected stock/amounts agree, balance ends at zero. |
| POS-05 | Record partial and final payment. Retry a payment above the balance. Audit a sales return without restock and attempt a quantity beyond refundable stock. | Payment history and balances agree. Rejected actions create no duplicate row. A refund without restock leaves physical stock unchanged. |
| SALE-01 | Filter All Sales, inspect invoice, reopen the receipt, print in 80 mm and 58 mm, and inspect archived/voided sale history where available. | Number, line items, totals, tender, and status are traceable; history retains original records. |
| SALE-02 | Create a paid pharmacy sale, set the applicable fulfillment state and open dispatch directions. | Correct customer/address opens in Maps and fulfillment is visible in sales and report filters. |
| CUS-01 | Create/edit customer/group data, try incomplete or duplicate entries where validation applies, archive a settled customer, and restore. Review audit and history. | Valid records persist; archive removes the customer from active choices and preserves transaction history. |
| CUS-02 | Filter Customer Transactions by date and customer. Change columns and reload. Download a statement in PDF and Excel. Generate a statement link, open privately, revoke, then retry. | Date/balances and files reconcile; column persistence follows the implementation; revoked statement link stops opening. |
| DOC-01 | Set APP_PUBLIC_URL and a private DOCUMENT_SHARE_SECRET. Open the PO, sale invoice and credit-note links in a private browser. Try changing the token. | The matching document opens read-only. Bad or missing token does not reveal document data. A QR intended for a second device uses an address it can reach. |
| DOC-02 | Change invoice footer to QA Receipt V2 and width to 58 mm, then post another sale. | New receipt uses the new settings; an existing receipt retains saved settings. |

## 7. Reports, dashboard, notifications and UI

| ID | Exercise | Acceptance |
| --- | --- | --- |
| REP-01 | Verify the core snapshot for Sales, Purchases, Profit & Loss and Tax. Filter date boundaries in Pakistan time, warehouse and other supported dimensions. Test empty dates and export PDF/Excel. | On-screen totals and export totals match source documents and selected filters. Empty windows have no unrelated records. |
| REP-02 | Inspect Inventory report, stock ledger and Dashboard after a purchase, sale, return and transfer. Change dashboard period. Review inventory category grouping. | Displayed stock and trends reconcile with the applicable date, category and warehouse selection. |
| REP-03 | Review Expiry Report with A-SOON in range, Customers Report with Ayesha, invoice references, and available creditor/payment history. | Rows link to the correct source and show correct cost, movement, expiry window and closing balance. |
| NOT-01 | Observe alerts for low D, unstocked E, and A-SOON. Mark a notification read and refresh. Set D threshold to 2 and expiry lead to 1 day. | D and A-SOON stop qualifying under the new thresholds; read state persists. Record any incorrect return/revocation label separately from ledger correctness. |
| NOT-02 | With a QA inbox and test SMTP configured, send immediate test and one eligible digest. Retry the digest within the selected interval. | Test returns `test-sent`; verify inbox. First eligible digest returns `sent`; repeat returns `already-attempted`. `no-alerts` is expected when nothing qualifies. |
| ADM-01 | Before posting, try PKR → USD → PKR. After core posting, attempt currency change again. | Currency changes on an empty workspace and the accounting guard blocks change once qualifying data exists. |
| ADM-02 | Test a child feature and then its parent in Hide and Disable modes, direct navigation, and restored access. | Navigation and direct-route behavior match the policy and child dependencies. Restore your intended final states. |
| UI-01 | Test desktop and narrow viewport, dark and light themes, sidebar collapse/hover, dropdown keyboard access, search, forms, modal focus and route refresh. | Controls stay reachable; text/validation are legible; dropdowns and calendars use the active theme; theme persists in the browser. |
| UI-02 | Verify Medicines, Stock Levels, All Sales, Purchase Orders, All Purchases and Customer Transactions preferences. Test two browser profiles. | Refresh retains saved preferences where implemented; browser-local choices do not imply shared settings. |
| UI-03 | Visit Finance, Prescriptions, Quotations, Staff, Authentication and standalone Settings/Brands/Units pages only if you want visual checks. Try a harmless edit and confirm persistence independently. | Record visuals separately. Exclude screens backed by local/static data from database and authorization sign-off. |

For SMTP, configure server-side `SMTP_URL` and a sender, set a test recipient in Notifications, and enable one email alert. From Git Bash with the app running:

```bash
read -rsp "Paste EXPIRY_CRON_SECRET: " PHARMADEV_TEST_SECRET
echo
curl -sS -X POST "http://localhost:3000/api/expiry-email?test=1" \
  -H "Authorization: Bearer $PHARMADEV_TEST_SECRET"
unset PHARMADEV_TEST_SECRET
```

Repeat the command without `?test=1` for the digest check. Use your dev server port. Leave real recipients out of the QA configuration.

## 8. Source review and sign-off

- The app uses the `primary-distributor` workspace in development. The reset therefore targets the whole reviewed QA schema and requires one matching workspace. Select the actual QA branch in Neon before confirming it. The reset leaves unrelated schemas untouched and stops on unreviewed public tables or materialized views.
- The package scripts start/build/lint the app. Neither bundled seed is an application startup step. The archived database README describes the older `CAT-001` through `CAT-008` seed; skip that seed and the smaller purchasing fixture for this run. The new bootstrap and medicine seed use insert-only conflict handling for your existing rows.
- Purchase reference costs, images, inventory quantities and old purchase prices have separate storage or are derived. The medicine seed records the initial supplier reference cost and leaves generated identifiers, timestamps, stock and images to the app or database.
- The uploaded environment example contains a database connection credential and a document-share secret. Replace it with the blank template, rotate the exposed values, and use your new QA database URL and secrets only in your local configuration. The document-share secret signs public document links, so regenerate affected links after rotation.
- The reset and seed were replayed against the actual archived migrations in a disposable PostgreSQL-compatible database. This verifies the scripts and preservation of schema objects, a saved toggle and an edited seeded price on rerun. Use this plan to verify the application flows on your environment. Authentication and production authorization remain outside this build’s sign-off.

**Pass the run** when exact core figures reconcile, rejected actions leave stock and money unchanged, and you can trace each receipt, PO, sale, credit and refund by reference. Record the first divergence before replaying any transaction.
