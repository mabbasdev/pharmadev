-- Run on a disposable branch first. Take a full backup before using this script.
-- Change the three values below only after checking the selected Neon database.
BEGIN;
SET LOCAL search_path TO pg_catalog, public;
SET LOCAL lock_timeout TO '5s';
SELECT set_config('pharmadev.reset_code', 'primary-distributor', true),
       set_config('pharmadev.reset_name', 'PharmaDev QA', true),
       set_config('pharmadev.reset_confirm', 'TYPE CONFIRMATION HERE', true);

DO $reset$
DECLARE
  expected_tables constant text[] := ARRAY[
    'customer_lifecycle_audit', 'customer_statement_links', 'customer_transaction_preferences', 'delivery_rider_images',
    'delivery_riders', 'distributor_feature_flags', 'distributors', 'expiry_email_attempts',
    'expiry_notification_settings', 'goods_receipt_drafts', 'inventory_batches', 'inventory_cost_layers',
    'inventory_documents', 'inventory_ledger', 'inventory_metadata_audit', 'inventory_order_drafts',
    'inventory_order_templates', 'inventory_shipment_requests', 'invoice_settings', 'medicine_brands',
    'medicine_catalog_events', 'medicine_catalog_preferences', 'medicine_categories', 'medicine_images',
    'medicine_purchase_costs', 'medicine_types', 'medicine_units', 'medicine_warehouse_stock',
    'medicines', 'operator_profiles', 'pharmadev_access_account', 'pharmadev_access_browser',
    'pharmadev_admin_notice', 'pharmadev_admin_notice_ack', 'pharmadev_auth_account', 'pharmadev_auth_rate_limit',
    'pharmadev_auth_session', 'pharmadev_auth_user', 'pharmadev_auth_verification', 'pharmadev_browser_session',
    'pharmadev_sellers', 'pharmadev_offline_checkout', 'pharmadev_sale_notices', 'pharmadev_seller_shares', 'pharmadev_seller_tasks', 'pharmadev_client_access', 'pharmadev_deployment_credentials', 'pos_customer_groups', 'pos_customer_history',
    'pos_customers', 'pos_delivery_dispatches', 'pos_item_refund_lines', 'pos_item_refunds',
    'pos_sale_payments', 'profile_images', 'purchase_document_snapshots', 'purchase_order_history', 'purchase_returns',
    'purchase_settlements', 'sale_fulfillment', 'sale_invoice_numbers', 'sale_reversals',
    'sale_revisions', 'sale_rider_assignments', 'sale_table_preferences', 'stock_alert_cycles',
    'suppliers', 'warehouses', 'workspace_alert_email_attempts', 'workspace_notification_reads'
  ];
  target_code text := current_setting('pharmadev.reset_code');
  target_name text := current_setting('pharmadev.reset_name');
  actual_name text;
  table_list text;
BEGIN
  IF current_setting('pharmadev.reset_confirm') <> 'RESET ALL PHARMADEV DATA' THEN
    RAISE EXCEPTION 'Verify the selected database, then set the explicit reset confirmation.';
  END IF;
  IF to_regclass('public.purchase_document_snapshots') IS NULL THEN
    RAISE EXCEPTION 'Apply migration 031 before using this reset script.';
  END IF;
  LOCK TABLE public.distributors IN ACCESS EXCLUSIVE MODE;
  SELECT name INTO actual_name FROM public.distributors WHERE code=target_code;
  IF actual_name IS DISTINCT FROM target_name OR (SELECT count(*) FROM public.distributors) <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one distributor matching the specified code and name.';
  END IF;
  IF EXISTS (SELECT FROM unnest(expected_tables) AS t(name)
             WHERE to_regclass(format('public.%I', name)) IS NULL)
     OR EXISTS (
       SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='public' AND c.relkind IN ('r','p','f','m')
         AND NOT c.relname=ANY(expected_tables)
         AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype='e')
     ) THEN
    RAISE EXCEPTION 'Public schema differs from the reviewed PharmaDev schema (migration 031 required).';
  END IF;
  SELECT string_agg(format('public.%I', name), ', ' ORDER BY name)
  INTO table_list FROM unnest(expected_tables) AS t(name);
  EXECUTE 'TRUNCATE TABLE ' || table_list || ' RESTART IDENTITY RESTRICT';
  PERFORM public.pharmadev_seed_admin_defaults();
END
$reset$;

COMMIT;
-- Seed your administrator with the SQL generator, then register the distributor in Super Admin.
