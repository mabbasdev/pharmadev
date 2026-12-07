-- Destructive: run only on the selected, dedicated QA branch, with the app stopped.
-- The Super Admin handler verifies the QA target, key, and typed confirmation before running this file.
BEGIN;
SET LOCAL search_path TO pg_catalog, public;
SET LOCAL lock_timeout TO '5s';
SELECT set_config('pharmadev.qa_reset_confirmation', :'qa_reset_confirmation', true);

DO $reset$
DECLARE
  expected_workspace_name constant text := 'PharmaDev QA';
  confirmation constant text := current_setting('pharmadev.qa_reset_confirmation', true);
  tables constant text[] := ARRAY[
    'customer_lifecycle_audit', 'customer_statement_links', 'customer_transaction_preferences', 'distributor_feature_flags',
    'distributors', 'expiry_email_attempts', 'expiry_notification_settings', 'goods_receipt_drafts', 'inventory_batches',
    'inventory_cost_layers', 'inventory_documents', 'inventory_ledger', 'inventory_metadata_audit',
    'inventory_order_drafts', 'inventory_order_templates', 'inventory_shipment_requests', 'invoice_settings',
    'medicine_brands', 'medicine_catalog_events', 'medicine_catalog_preferences', 'medicine_categories',
    'medicine_images', 'medicine_purchase_costs', 'medicine_types', 'medicine_units',
    'medicine_warehouse_stock', 'medicines', 'pos_customer_groups', 'pos_customer_history',
    'pos_customers', 'pos_delivery_dispatches', 'pos_item_refund_lines', 'pos_item_refunds',
    'pos_sale_payments', 'profile_images', 'purchase_order_history', 'purchase_returns',
    'purchase_settlements', 'sale_fulfillment', 'sale_invoice_numbers', 'sale_reversals',
    'sale_revisions', 'sale_table_preferences', 'stock_alert_cycles', 'suppliers',
    'warehouses', 'workspace_alert_email_attempts', 'workspace_notification_reads'
  ];
  table_list text;
  actual_workspace text;
BEGIN
  IF confirmation IS DISTINCT FROM 'RESET PHARMADEV QA' THEN
    RAISE EXCEPTION 'Confirm the isolated QA branch before resetting.';
  END IF;

  IF to_regclass('public.goods_receipt_drafts') IS NULL THEN
    RAISE EXCEPTION 'Migration 018 was not detected. Check the selected database.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM unnest(tables) AS t(name)
    WHERE to_regclass(format('%I.%I', 'public', t.name)) IS NULL
  ) THEN
    RAISE EXCEPTION 'A table expected from migrations 001–018 is missing.';
  END IF;

  -- Fail closed if the public schema differs from the reviewed application schema.
  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r','p','f','m')
      AND NOT (c.relname = ANY(tables))
      AND NOT EXISTS (
        SELECT 1 FROM pg_depend d
        WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e'
      )
  ) THEN
    RAISE EXCEPTION 'Unexpected public table or materialized view. Review the reset list before proceeding.';
  END IF;

  SELECT name INTO STRICT actual_workspace FROM public.distributors
  WHERE code = 'primary-distributor' FOR UPDATE;
  IF actual_workspace IS DISTINCT FROM expected_workspace_name
     OR (SELECT count(*) FROM public.distributors) <> 1 THEN
    RAISE EXCEPTION 'Unexpected workspace name or multiple distributors. Reset cancelled.';
  END IF;

  SELECT string_agg(format('%I.%I', 'public', t.name), ', ' ORDER BY t.name)
  INTO table_list FROM unnest(tables) AS t(name);

  EXECUTE 'TRUNCATE TABLE ' || table_list || ' RESTART IDENTITY RESTRICT';
END
$reset$;

SELECT
  (SELECT count(*) FROM public.distributors) AS workspaces,
  (SELECT count(*) FROM public.medicines) AS medicines,
  (SELECT count(*) FROM public.inventory_documents) AS inventory_documents,
  (SELECT count(*) FROM public.purchase_settlements) AS purchase_settlements,
  (SELECT count(*) FROM public.goods_receipt_drafts) AS goods_receipt_drafts;
COMMIT;
