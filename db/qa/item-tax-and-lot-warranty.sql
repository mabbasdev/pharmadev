-- Migration 033 and standard QA seeds are required. All changes roll back.
BEGIN;
SET LOCAL search_path TO public, pg_catalog;

DO $qa$
DECLARE
  workspace uuid;
  storage uuid;
  medicine_a uuid;
  medicine_b uuid;
  customer uuid;
  old_lot inventory_batches%ROWTYPE;
  new_lot inventory_batches%ROWTYPE;
  checkout jsonb;
  quoted jsonb;
  sale uuid:=gen_random_uuid();
  credit uuid;
  a_old_line bigint;
  a_new_line bigint;
  b_line bigint;
  totals record;
  expiry date:=(statement_timestamp() AT TIME ZONE 'Asia/Karachi')::date;
  receipt jsonb;
BEGIN
  SELECT id INTO STRICT workspace FROM distributors
    WHERE code='primary-distributor' AND name='PharmaDev QA' AND currency='PKR'
      AND (SELECT count(*) FROM distributors)=1 FOR UPDATE;
  SELECT id INTO STRICT storage FROM warehouses WHERE distributor_id=workspace AND code='TEMP' AND active;
  SELECT id INTO STRICT medicine_a FROM medicines WHERE distributor_id=workspace AND sku='QA-A' AND archived_at IS NULL;
  SELECT id INTO STRICT medicine_b FROM medicines WHERE distributor_id=workspace AND sku='QA-B' AND archived_at IS NULL;
  SELECT id INTO STRICT customer FROM pos_customers WHERE distributor_id=workspace AND name='East QA Pharmacy'
    AND kind='pharmacy' AND archived_at IS NULL AND deleted_at IS NULL;
  IF EXISTS (SELECT FROM inventory_layer_balances WHERE distributor_id=workspace AND warehouse_id=storage AND quantity>0)
     OR EXISTS (SELECT FROM medicine_warehouse_stock WHERE distributor_id=workspace AND warehouse_id=storage AND available_quantity>0)
  THEN RAISE EXCEPTION 'Use an empty TEMP warehouse'; END IF;

  UPDATE medicines SET selling_price=20,warranty_price=15,status='active' WHERE id=medicine_a;
  UPDATE medicines SET selling_price=18,warranty_price=12,status='active' WHERE id=medicine_b;
  UPDATE pos_customers SET group_id=NULL,license_number='QA-WARR-001',license_expires_on=expiry+365 WHERE id=customer;
  receipt:=jsonb_build_object('warehouseId',storage,'mode','opening','reference','QA-LOT-'||gen_random_uuid()::text);
  PERFORM post_goods_receipt('primary-distributor',gen_random_uuid(),receipt||jsonb_build_object(
    'items',jsonb_build_array(jsonb_build_object('medicineId',medicine_a,'lot','QA-037-OLD',
      'quantity',2,'expiresOn',expiry+120,'unitCost','10'))));

  UPDATE medicines SET warranty_price=16 WHERE id=medicine_a;
  PERFORM post_goods_receipt('primary-distributor',gen_random_uuid(),receipt||jsonb_build_object(
    'reference','QA-LOT-'||gen_random_uuid()::text,
    'items',jsonb_build_array(
      jsonb_build_object('medicineId',medicine_a,'lot','QA-037-NEW','quantity',3,'expiresOn',expiry+180,'unitCost','10','warrantyPrice','17'),
      jsonb_build_object('medicineId',medicine_b,'lot','QA-037-B','quantity',4,'expiresOn',expiry+180,'unitCost','8'))));

  SELECT * INTO STRICT old_lot FROM inventory_batches WHERE distributor_id=workspace AND medicine_id=medicine_a AND lot_number='QA-037-OLD';
  SELECT * INTO STRICT new_lot FROM inventory_batches WHERE distributor_id=workspace AND medicine_id=medicine_a AND lot_number='QA-037-NEW';
  IF (old_lot.warranty_price,new_lot.warranty_price) IS DISTINCT FROM (15::numeric,17::numeric)
  THEN RAISE EXCEPTION 'Expected old lot 15 and receipt override 17'; END IF;

  PERFORM edit_inventory_entity('primary-distributor','batch',new_lot.id,
    jsonb_build_object('version',new_lot.updated_at::text,'warrantyPrice','16','held',false,'notes','QA fixture'));

  checkout:=jsonb_build_object('warehouseId',storage,'customerId',customer,'taxRate',5,'discount',0,'items',
    jsonb_build_array(jsonb_build_object('medicineId',medicine_a,'quantity',3,'discount',10),
                      jsonb_build_object('medicineId',medicine_b,'quantity',2,'discount',0,'taxRate',0)));
  quoted:=quote_inventory_sale(workspace,storage,checkout);
  IF ((quoted->>'net')::numeric,(quoted->>'tax')::numeric,(quoted->>'total')::numeric,
      (quoted->>'cost')::numeric,(quoted->>'profit')::numeric)
    IS DISTINCT FROM (65.40::numeric,2.07::numeric,67.47::numeric,46::numeric,19.40::numeric)
  THEN RAISE EXCEPTION 'Quote mismatch: %',quoted; END IF;
  SELECT sum((l->>'revenue')::numeric) AS net,sum((l->>'lineTax')::numeric) AS tax INTO totals
    FROM jsonb_array_elements(quoted->'lines') l;
  IF (totals.net,totals.tax) IS DISTINCT FROM (65.40::numeric,2.07::numeric)
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(quoted->'lines') l
      WHERE l->>'lot'='QA-037-OLD' AND (l->>'unitPrice')::numeric=15 AND (l->>'lineTax')::numeric=1.35)
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(quoted->'lines') l
      WHERE l->>'lot'='QA-037-NEW' AND (l->>'unitPrice')::numeric=16 AND (l->>'lineTax')::numeric=0.72)
  THEN RAISE EXCEPTION 'Expected line allocations: %',quoted; END IF;

  PERFORM post_pos_checkout('primary-distributor',sale,checkout||jsonb_build_object(
    'quotedLines',quoted->'lines','quotedTotal',quoted->>'total','payment','cash','paidAmount','20.00'));
  IF NOT EXISTS (SELECT FROM pos_adjusted_accounts WHERE id=sale AND total=67.47 AND paid=20 AND total-paid=47.47)
  THEN RAISE EXCEPTION 'Initial paid/due does not reconcile'; END IF;

  UPDATE inventory_batches SET warranty_price=14 WHERE id IN (old_lot.id,new_lot.id);
  IF NOT EXISTS(SELECT FROM inventory_documents WHERE id=sale AND result->'lines'=quoted->'lines')
  THEN RAISE EXCEPTION 'Changing lot prices changed a posted invoice'; END IF;

  SELECT g.id INTO STRICT a_old_line FROM inventory_ledger g JOIN inventory_cost_layers l ON l.id=g.layer_id
    WHERE g.document_id=sale AND l.batch_id=old_lot.id;
  SELECT g.id INTO STRICT a_new_line FROM inventory_ledger g JOIN inventory_cost_layers l ON l.id=g.layer_id
    WHERE g.document_id=sale AND l.batch_id=new_lot.id;
  SELECT g.id INTO STRICT b_line FROM inventory_ledger g JOIN inventory_cost_layers l ON l.id=g.layer_id
    JOIN inventory_batches b ON b.id=l.batch_id WHERE g.document_id=sale AND b.medicine_id=medicine_b;

  credit:=gen_random_uuid();
  PERFORM post_item_refund('primary-distributor',credit,sale,'QA zero-rate item','cash',
    jsonb_build_array(jsonb_build_object('lineId',b_line,'quantity',1,'restock',true)));
  IF NOT EXISTS (SELECT FROM pos_item_refunds WHERE id=credit AND net=12 AND tax=0 AND payout=0)
  THEN RAISE EXCEPTION 'Zero-rate refund credited tax'; END IF;

  credit:=gen_random_uuid();
  PERFORM post_item_refund('primary-distributor',credit,sale,'QA first taxable unit','cash',
    jsonb_build_array(jsonb_build_object('lineId',a_old_line,'quantity',1,'restock',true)));
  IF NOT EXISTS (SELECT FROM pos_item_refund_lines WHERE refund_id=credit AND net=13.50 AND tax=0.68)
  THEN RAISE EXCEPTION 'First return tax or discount incorrect'; END IF;
  IF NOT EXISTS (SELECT FROM pos_adjusted_accounts WHERE id=sale AND total=41.29 AND paid=20 AND total-paid=21.29)
  THEN RAISE EXCEPTION 'Partial return balance mismatch'; END IF;

  SELECT sum(net) AS net,sum(tax) AS tax,sum(cost) AS cost,sum(net-cost) AS profit
    INTO totals FROM detailed_sales_report WHERE sale_id=sale;
  IF (totals.net,totals.tax,totals.cost,totals.profit) IS DISTINCT FROM (39.90::numeric,1.39::numeric,28::numeric,11.90::numeric)
  THEN RAISE EXCEPTION 'Reports did not reconcile with the ledger: %',totals; END IF;

  credit:=gen_random_uuid();
  PERFORM post_item_refund('primary-distributor',credit,sale,'QA remaining taxable unit','cash',
    jsonb_build_array(jsonb_build_object('lineId',a_old_line,'quantity',1,'restock',true)));
  IF NOT EXISTS (SELECT FROM pos_item_refund_lines WHERE refund_id=credit AND net=13.50 AND tax=0.67)
  THEN RAISE EXCEPTION 'Final allocation did not return the exact remaining tax'; END IF;

  credit:=gen_random_uuid();
  PERFORM post_item_refund('primary-distributor',credit,sale,'QA final items','cash',jsonb_build_array(
    jsonb_build_object('lineId',a_new_line,'quantity',1,'restock',true),jsonb_build_object('lineId',b_line,'quantity',1,'restock',true)));
  IF NOT EXISTS (SELECT FROM pos_adjusted_accounts WHERE id=sale AND total=0 AND paid=0 AND refunded=20)
  THEN RAISE EXCEPTION 'Full return did not reconcile'; END IF;
  SELECT sum(net) AS net,sum(tax) AS tax,sum(cost) AS cost INTO totals FROM detailed_sales_report WHERE sale_id=sale;
  IF (totals.net,totals.tax,totals.cost) IS DISTINCT FROM (0::numeric,0::numeric,0::numeric)
  THEN RAISE EXCEPTION 'Full return left a ledger balance: %',totals; END IF;

  RAISE NOTICE 'Passed. Initial bill 67.47. After two returns, 41.29 billed, 20.00 retained, 21.29 due. After all returns, 0.00 due.';
END;
$qa$;

ROLLBACK;
