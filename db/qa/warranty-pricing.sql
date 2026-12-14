-- Migration 033 and the standard QA seeds must be installed.
-- Uses the empty TEMP warehouse. All fixture operations roll back.
BEGIN;
SET LOCAL search_path TO public, pg_catalog;

DO $qa$
DECLARE
  workspace uuid;
  storage uuid;
  medicine uuid;
  customer uuid;
  checkout jsonb;
  warranty_request jsonb;
  quoted jsonb;
  regular_id uuid:=gen_random_uuid();
  warranty_id uuid:=gen_random_uuid();
  credit_id uuid:=gen_random_uuid();
  receipt_id uuid:=gen_random_uuid();
  sold_line bigint;
  expiry date:=(statement_timestamp() AT TIME ZONE 'Asia/Karachi')::date;
  aggregate record;
BEGIN
  SELECT id INTO STRICT workspace FROM distributors
  WHERE code='primary-distributor' AND name='PharmaDev QA' AND currency='PKR'
    AND (SELECT count(*) FROM distributors)=1 FOR UPDATE;
  SELECT id INTO STRICT storage FROM warehouses WHERE distributor_id=workspace AND code='TEMP' AND active;
  SELECT id INTO STRICT medicine FROM medicines WHERE distributor_id=workspace AND sku='QA-A' AND archived_at IS NULL;
  SELECT id INTO STRICT customer FROM pos_customers WHERE distributor_id=workspace AND name='East QA Pharmacy'
    AND kind='pharmacy' AND archived_at IS NULL AND deleted_at IS NULL;

  IF EXISTS (SELECT 1 FROM inventory_layer_balances WHERE distributor_id=workspace AND warehouse_id=storage AND quantity>0)
     OR EXISTS (SELECT 1 FROM medicine_warehouse_stock WHERE distributor_id=workspace AND warehouse_id=storage AND available_quantity>0)
  THEN RAISE EXCEPTION 'Empty the QA TEMP warehouse before running this fixture'; END IF;

  UPDATE medicines SET selling_price=20,warranty_price=15,status='active' WHERE id=medicine;
  UPDATE pos_customers SET group_id=NULL,license_number='QA-WARR-001',license_expires_on=expiry-1 WHERE id=customer;
  PERFORM post_goods_receipt('primary-distributor',receipt_id,jsonb_build_object(
    'warehouseId',storage,'mode','opening','reference','QA-WARR-'||receipt_id::text,
    'items',jsonb_build_array(jsonb_build_object('medicineId',medicine,'lot','QA-'||receipt_id::text,
      'quantity',10,'expiresOn',expiry+365,'unitCost','10'))));

  checkout:=jsonb_build_object('warehouseId',storage,'discount',10,'taxRate',10,
    'items',jsonb_build_array(jsonb_build_object('medicineId',medicine,'quantity',2,'discount',5)));
  quoted:=quote_inventory_sale(workspace,storage,checkout||jsonb_build_object('customerId',customer));
  IF quoted->>'pricingTier' IS DISTINCT FROM 'regular' THEN RAISE EXCEPTION 'Expired license was eligible'; END IF;

  quoted:=quote_inventory_sale(workspace,storage,checkout);
  IF (quoted->>'pricingTier',(quoted->'lines'->0->>'unitPrice')::numeric,(quoted->>'net')::numeric,
      (quoted->>'tax')::numeric,(quoted->>'total')::numeric,(quoted->>'profit')::numeric)
       IS DISTINCT FROM ('regular',20::numeric,34.20::numeric,3.42::numeric,37.62::numeric,14.20::numeric)
  THEN RAISE EXCEPTION 'Regular quote mismatch: %',quoted; END IF;
  PERFORM post_pos_checkout('primary-distributor',regular_id,checkout||jsonb_build_object(
    'quotedLines',quoted->'lines','quotedTotal',quoted->>'total','payment','cash','paidAmount','37.62'));

  -- Expiry day is still eligible in the PKT business calendar.
  UPDATE pos_customers SET license_expires_on=expiry WHERE id=customer;
  checkout:=checkout||jsonb_build_object('customerId',customer);
  BEGIN
    PERFORM quote_inventory_sale(workspace,storage,checkout||jsonb_build_object('items',jsonb_build_array(
      jsonb_build_object('medicineId',medicine,'quantity',2,'discount',5,'unitPrice','16'))));
    RAISE EXCEPTION 'Manual warranty override was accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Warranty sales use the configured warranty price.%' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE inventory_batches SET warranty_price=NULL WHERE distributor_id=workspace AND medicine_id=medicine AND lot_number='QA-'||receipt_id::text;
    PERFORM quote_inventory_sale(workspace,storage,checkout);
    RAISE EXCEPTION 'A missing warranty rate was accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Set a warranty price for %' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE inventory_batches SET warranty_price=10 WHERE distributor_id=workspace AND medicine_id=medicine AND lot_number='QA-'||receipt_id::text;
    PERFORM quote_inventory_sale(workspace,storage,checkout);
    RAISE EXCEPTION 'A break-even warranty rate was accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Warranty price for % must be above the known lot cost%' THEN RAISE; END IF;
  END;

  quoted:=quote_inventory_sale(workspace,storage,checkout);
  IF (quoted->>'pricingTier',(quoted->'lines'->0->>'unitPrice')::numeric,(quoted->>'net')::numeric,
      (quoted->>'tax')::numeric,(quoted->>'total')::numeric,(quoted->>'profit')::numeric)
       IS DISTINCT FROM ('warranty',15::numeric,25.65::numeric,2.57::numeric,28.22::numeric,5.65::numeric)
  THEN RAISE EXCEPTION 'Warranty quote mismatch: %',quoted; END IF;
  warranty_request:=checkout||jsonb_build_object('quotedLines',quoted->'lines','quotedTotal',quoted->>'total',
    'payment','cash','paidAmount','10.00');
  BEGIN
    UPDATE pos_customers SET license_number='QA-WARR-CHANGED' WHERE id=customer;
    PERFORM post_pos_checkout('primary-distributor',warranty_id,warranty_request);
    RAISE EXCEPTION 'A stale quote was accepted after changing the license';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Stock allocations or prices changed.%' THEN RAISE; END IF;
  END;
  PERFORM post_pos_checkout('primary-distributor',warranty_id,warranty_request);

  SELECT sum(a.total) AS billed,sum(a.paid) AS paid,sum(a.total-a.paid) AS due
    INTO aggregate FROM pos_adjusted_accounts a WHERE a.id IN (regular_id,warranty_id);
  IF (aggregate.billed,aggregate.paid,aggregate.due) IS DISTINCT FROM (65.84::numeric,47.62::numeric,18.22::numeric)
     OR aggregate.billed<>aggregate.paid+aggregate.due THEN RAISE EXCEPTION 'Initial receivables mismatch'; END IF;

  UPDATE medicines SET warranty_price=14 WHERE id=medicine;
  UPDATE pos_customers SET license_number='' WHERE id=customer;
  -- The same checkout token returns the original sale, despite the later eligibility and price changes.
  PERFORM post_pos_checkout('primary-distributor',warranty_id,warranty_request);
  SELECT g.id INTO STRICT sold_line FROM inventory_ledger g WHERE g.document_id=warranty_id
    AND g.quantity_delta=-2 AND g.unit_selling_price=15 AND g.revenue=25.65;
  IF NOT EXISTS (SELECT 1 FROM inventory_documents WHERE id=warranty_id AND result->>'pricingTier'='warranty'
    AND result->>'pricingLicense'='QA-WARR-001') THEN RAISE EXCEPTION 'Warranty identity was not stored'; END IF;
  IF (SELECT count(*) FROM pos_sale_payments WHERE sale_id=warranty_id)<>1
  THEN RAISE EXCEPTION 'Retry duplicated payment'; END IF;

  PERFORM post_item_refund('primary-distributor',credit_id,warranty_id,'Warranty QA item return','cash',
    jsonb_build_array(jsonb_build_object('lineId',sold_line,'quantity',1,'restock',true)));
  IF NOT EXISTS (SELECT 1 FROM pos_item_refunds WHERE id=credit_id AND net=12.83 AND tax=1.29 AND payout=0)
  THEN RAISE EXCEPTION 'Expected 14.12 credit against the original warranty rate'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pos_adjusted_accounts WHERE id=warranty_id AND total=14.10 AND paid=10 AND total-paid=4.10)
  THEN RAISE EXCEPTION 'Refund did not reduce due to 4.10'; END IF;

  PERFORM record_pos_payment('primary-distributor',gen_random_uuid(),warranty_id,4.10,'cash',customer);
  SELECT sum(a.total) AS billed,sum(a.paid) AS paid,sum(a.total-a.paid) AS due
    INTO aggregate FROM pos_adjusted_accounts a WHERE a.id IN (regular_id,warranty_id);
  IF (aggregate.billed,aggregate.paid,aggregate.due) IS DISTINCT FROM (51.72::numeric,51.72::numeric,0::numeric)
  THEN RAISE EXCEPTION 'Final receivables mismatch'; END IF;

  SELECT sum((result->>'net')::numeric) AS revenue,sum((result->>'cost')::numeric) AS cost,
    sum((result->>'profit')::numeric) AS profit INTO aggregate
  FROM inventory_documents WHERE id IN (regular_id,warranty_id,credit_id);
  IF (aggregate.revenue,aggregate.cost,aggregate.profit) IS DISTINCT FROM (47.02::numeric,30::numeric,17.02::numeric)
  THEN RAISE EXCEPTION 'Posted dashboard input totals mismatch'; END IF;
  SELECT sum(net) AS net,sum(tax) AS tax,sum(net-cost) AS profit INTO aggregate
  FROM detailed_sales_report WHERE sale_id IN (regular_id,warranty_id);
  IF (aggregate.net,aggregate.tax,aggregate.profit) IS DISTINCT FROM (47.02::numeric,4.70::numeric,17.02::numeric)
  THEN RAISE EXCEPTION 'Sales report fixture totals mismatch'; END IF;
  RAISE NOTICE 'Warranty QA passed: billed 51.72, retained paid 51.72, due 0, net sales 47.02, COGS 30.00, gross profit 17.02';
END;
$qa$;

ROLLBACK;
