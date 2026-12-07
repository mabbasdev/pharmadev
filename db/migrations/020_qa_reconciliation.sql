BEGIN;

CREATE FUNCTION delivery_receipt_reference(tenant uuid,target uuid,received_items jsonb,ignored uuid) RETURNS text
LANGUAGE sql STABLE AS $$
  WITH ordered AS (
    SELECT 'GR-'||regexp_replace(o.reference,'^PO[- ]*','','i') AS prefix,o.items
    FROM inventory_order_drafts o WHERE o.distributor_id=tenant AND o.id=target
  ), used AS (
    SELECT lower(i.reference) AS code FROM inventory_documents i WHERE i.distributor_id=tenant AND i.kind='receipt'
    UNION ALL
    SELECT lower(d.payload->>'reference') FROM goods_receipt_drafts d
    WHERE d.distributor_id=tenant AND d.id<>ignored AND d.posted_at IS NULL AND d.discarded_at IS NULL
  ), preferred AS (
    SELECT prefix,
      CASE WHEN NOT EXISTS(SELECT 1 FROM purchase_delivery_parts p WHERE p.distributor_id=tenant AND p.order_id=target::text)
        AND (SELECT jsonb_object_agg(t.id,t.quantity) FROM (
          SELECT j->>'medicineId' AS id,sum((j->>'quantity')::numeric) AS quantity
          FROM jsonb_array_elements(ordered.items) j GROUP BY 1) t)
          =(SELECT jsonb_object_agg(t.id,t.quantity) FROM (
          SELECT j->>'medicineId' AS id,sum((j->>'quantity')::numeric) AS quantity
          FROM jsonb_array_elements(received_items) j GROUP BY 1) t) THEN 0 ELSE 1+(SELECT count(*) FROM purchase_delivery_parts p WHERE p.distributor_id=tenant AND p.order_id=target::text)
      END AS first_part
    FROM ordered
  )
  SELECT coalesce((
    SELECT suggested.code FROM preferred p
    CROSS JOIN LATERAL generate_series(p.first_part,p.first_part+1000) AS part(n)
    CROSS JOIN LATERAL (SELECT p.prefix||CASE WHEN part.n=0 THEN '' ELSE '-'||purchase_delivery_suffix(part.n) END AS code) suggested
    WHERE length(suggested.code)<=100 AND NOT EXISTS (SELECT 1 FROM used WHERE used.code=lower(suggested.code)) ORDER BY part.n LIMIT 1
  ),next_purchase_reference(tenant,'GR'));
$$;

CREATE OR REPLACE FUNCTION post_goods_receipt(tenant_code text, request uuid, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE tenant uuid; code text; prior inventory_documents%ROWTYPE; posted jsonb;
  amount numeric := coalesce((payload->'payment'->>'amount')::numeric,0);
  method text := payload->'payment'->>'method';
BEGIN
  SELECT id INTO tenant FROM distributors WHERE distributors.code=tenant_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Distributor unavailable'; END IF;
  SELECT * INTO prior FROM inventory_documents WHERE id=request;
  code:=nullif(btrim(payload->>'reference'),'');
  IF FOUND THEN
    code:=coalesce(code,prior.reference);
  ELSE
    IF EXISTS (SELECT 1 FROM inventory_order_drafts o
      WHERE o.distributor_id=tenant AND o.id::text=payload->>'orderId' AND o.closed_at IS NOT NULL) THEN
      RAISE EXCEPTION 'This purchase order is closed and cannot receive more goods';
    END IF;
    IF code IS NULL THEN
      code:=CASE WHEN payload->>'mode'='purchase' AND nullif(btrim(payload->>'vendorName'),'') IS NOT NULL
        THEN suggested_vendor_receipt(tenant) ELSE delivery_receipt_reference(tenant,(payload->>'orderId')::uuid,payload->'items',request) END;
      IF length(code)>100 OR EXISTS(SELECT 1 FROM inventory_documents
        WHERE distributor_id=tenant AND kind='receipt' AND lower(reference)=lower(code))
      THEN code:=next_purchase_reference(tenant,'GR'); END IF;
    END IF;
    IF EXISTS(SELECT 1 FROM inventory_documents WHERE distributor_id=tenant AND kind='receipt' AND lower(reference)=lower(code))
      OR EXISTS(SELECT 1 FROM goods_receipt_drafts WHERE distributor_id=tenant AND id<>request
        AND posted_at IS NULL AND discarded_at IS NULL AND lower(goods_receipt_drafts.payload->>'reference')=lower(code))
    THEN RAISE EXCEPTION 'That goods receipt code already exists. Choose a different code'; END IF;
  END IF;
  IF amount<0 OR amount<>round(amount,4) OR (amount>0 AND
    (payload->>'mode' IS DISTINCT FROM 'purchase' OR method IS NULL OR method NOT IN ('Cash','Bank transfer','Card','Mobile','Other')))
  THEN RAISE EXCEPTION 'Enter a valid payment for this delivery'; END IF;
  posted:=post_inventory_document(tenant_code,request,'receipt',payload||jsonb_build_object('reference',code));
  IF amount>0 THEN
    PERFORM record_purchase_settlement(tenant_code,request,request,amount,method,false);
  END IF;
  RETURN posted;
END $$;

CREATE OR REPLACE FUNCTION save_goods_receipt_draft(tenant_code text, request_id uuid, draft jsonb) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE tenant uuid; existing goods_receipt_drafts%ROWTYPE; code text := nullif(btrim(draft->>'reference'),'');
  vendor boolean := draft->>'mode'='purchase' AND nullif(btrim(draft->>'vendorName'),'') IS NOT NULL;
BEGIN
  SELECT id INTO STRICT tenant FROM distributors d WHERE d.code=tenant_code FOR UPDATE;
  IF draft ? 'payment' THEN RAISE EXCEPTION 'Leave the payment blank to save a receipt draft'; END IF;
  SELECT * INTO existing FROM goods_receipt_drafts WHERE id=request_id;
  IF FOUND THEN
    IF existing.distributor_id=tenant AND (existing.payload=draft OR (vendor AND code IS NULL AND existing.payload-'reference'=draft-'reference')) AND existing.discarded_at IS NULL AND existing.posted_at IS NULL
    THEN RETURN; END IF;
    RAISE EXCEPTION 'This receipt draft is unavailable';
  END IF;
  IF EXISTS (SELECT 1 FROM inventory_documents WHERE id=request_id)
  THEN RAISE EXCEPTION 'This receipt is already posted'; END IF;
  IF vendor AND code IS NULL THEN
    code:=suggested_vendor_receipt(tenant);
    draft:=draft||jsonb_build_object('reference',code);
  END IF;
  IF code IS NOT NULL AND (EXISTS (SELECT 1 FROM inventory_documents
      WHERE distributor_id=tenant AND kind='receipt' AND lower(reference)=lower(code))
    OR EXISTS (SELECT 1 FROM goods_receipt_drafts
      WHERE distributor_id=tenant AND discarded_at IS NULL AND posted_at IS NULL AND lower(payload->>'reference')=lower(code))) THEN
    RAISE EXCEPTION 'That goods receipt code already exists. Choose a different code';
  END IF;
  INSERT INTO goods_receipt_drafts(id,distributor_id,payload) VALUES(request_id,tenant,draft);
END $$;

-- A posted return's inventory, credit and settlements remain immutable. Corrections to the reason are append-only.
CREATE FUNCTION correct_purchase_return_reason(tenant_code text, target uuid, explanation text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE tenant uuid; original_reason text;
BEGIN
  SELECT id INTO tenant FROM distributors d WHERE d.code=tenant_code FOR UPDATE;
  SELECT coalesce(
    (SELECT a.after_values->>'reason' FROM inventory_metadata_audit a
      WHERE a.distributor_id=tenant AND a.entity_id=target AND a.entity_type='purchase_return' ORDER BY a.id DESC LIMIT 1),
    r.reason) INTO original_reason FROM purchase_returns r WHERE r.distributor_id=tenant AND r.id=target;
  IF NOT FOUND OR length(btrim(coalesce(explanation,''))) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'Choose a return and enter a reason between 3 and 500 characters';
  END IF;
  IF original_reason=btrim(explanation) THEN RETURN; END IF;
  INSERT INTO inventory_metadata_audit(distributor_id,entity_id,entity_type,before_values,after_values)
    VALUES(tenant,target,'purchase_return',jsonb_build_object('reason',original_reason),jsonb_build_object('reason',btrim(explanation)));
END;
$$;

ALTER TABLE sale_fulfillment DROP CONSTRAINT sale_fulfillment_status_check;
ALTER TABLE sale_fulfillment ADD CHECK (status IN ('collection','pending','dispatched','picked_up','delivered'));
UPDATE sale_fulfillment f SET status='dispatched'
WHERE f.status='pending' AND EXISTS(SELECT 1 FROM pos_delivery_dispatches p WHERE p.sale_id=f.sale_id AND p.distributor_id=f.distributor_id);

CREATE OR REPLACE VIEW sale_fulfillment_status AS
SELECT i.id AS sale_id,i.distributor_id,
  CASE WHEN i.details->>'customerId' IS NULL THEN 'walk_in'
    WHEN f.status IS NOT NULL THEN f.status
    WHEN d.sale_id IS NOT NULL THEN 'dispatched'
    ELSE 'pending' END AS status
FROM inventory_documents i LEFT JOIN sale_fulfillment f ON f.sale_id=i.id
LEFT JOIN pos_delivery_dispatches d ON d.sale_id=i.id WHERE i.kind='sale';

CREATE OR REPLACE FUNCTION dispatch_pos_sale(tenant_code text, sale uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE tenant uuid; destination jsonb;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT coalesce(n.delivery_snapshot,
    CASE WHEN c.delivery_lat IS NOT NULL OR c.delivery_address<>'' THEN
      jsonb_build_object('address',c.delivery_address,'lat',c.delivery_lat,'lng',c.delivery_lng) END)
  INTO destination FROM sale_invoice_numbers n JOIN pos_adjusted_accounts a ON a.id=n.sale_id
  JOIN inventory_documents i ON i.id=n.sale_id
  JOIN sale_fulfillment_status f ON f.sale_id=i.id AND f.distributor_id=tenant AND f.status IN ('pending','dispatched')
  LEFT JOIN pos_customers c ON c.distributor_id=tenant AND c.id::text=i.details->>'customerId'
  WHERE n.sale_id=sale AND n.distributor_id=tenant AND n.archived_at IS NULL AND NOT a.fully_returned
    AND NOT EXISTS(SELECT 1 FROM sale_reversals WHERE sale_id=sale);
  IF NOT FOUND THEN RAISE EXCEPTION 'Dispatch requires an active sale'; END IF;
  IF destination IS NULL THEN RAISE EXCEPTION 'Save the customer delivery location before dispatching'; END IF;
  INSERT INTO pos_delivery_dispatches VALUES(sale,tenant,destination,clock_timestamp()) ON CONFLICT(sale_id) DO NOTHING;
  SELECT d.destination INTO destination FROM pos_delivery_dispatches d WHERE d.sale_id=sale AND d.distributor_id=tenant;
  INSERT INTO sale_fulfillment(sale_id,distributor_id,status) VALUES(sale,tenant,'dispatched')
  ON CONFLICT(sale_id) DO UPDATE SET status=excluded.status,updated_at=clock_timestamp();
  RETURN destination;
END;
$$;

CREATE OR REPLACE FUNCTION update_sale_fulfillment(tenant_code text,sale uuid,next_status text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE tenant uuid; prior text;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT f.status INTO prior FROM sale_fulfillment_status f JOIN pos_adjusted_accounts a ON a.id=f.sale_id
    JOIN sale_invoice_numbers n ON n.sale_id=f.sale_id
    WHERE f.distributor_id=tenant AND f.sale_id=sale AND n.archived_at IS NULL AND NOT a.fully_returned
    AND NOT EXISTS(SELECT 1 FROM sale_reversals r WHERE r.sale_id=sale);
  IF NOT FOUND OR prior='walk_in' OR next_status NOT IN ('collection','pending','picked_up','delivered')
  THEN RAISE EXCEPTION 'This sale cannot change shipment status'; END IF;
  IF prior=next_status THEN RETURN; END IF;
  IF next_status IN ('picked_up','delivered')
     AND prior NOT IN ('dispatched','picked_up','delivered') THEN
    RAISE EXCEPTION 'Dispatch the parcel before marking it picked up or delivered';
  END IF;
  INSERT INTO sale_fulfillment(sale_id,distributor_id,status) VALUES(sale,tenant,next_status)
  ON CONFLICT(sale_id) DO UPDATE SET status=excluded.status,updated_at=clock_timestamp();
END;
$$;

CREATE OR REPLACE FUNCTION change_purchase_order(tenant_code text,target uuid,version timestamptz,operation text,payload jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE tenant uuid; previous inventory_order_drafts%ROWTYPE; current_order inventory_order_drafts%ROWTYPE; has_receipts boolean; checked_items jsonb; note text;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT * INTO previous FROM inventory_order_drafts WHERE distributor_id=tenant AND id=target;
  IF NOT FOUND OR previous.updated_at IS DISTINCT FROM version OR previous.closed_at IS NOT NULL
    THEN RAISE EXCEPTION 'Order changed or is already closed. Reload before continuing'; END IF;
  SELECT EXISTS(SELECT 1 FROM inventory_documents WHERE distributor_id=tenant AND kind='receipt' AND details->>'orderId'=target::text) INTO has_receipts;
  IF operation='edit' THEN

    IF NOT EXISTS(SELECT 1 FROM suppliers WHERE distributor_id=tenant AND id=(payload->>'supplierId')::uuid)
      THEN RAISE EXCEPTION 'Choose a supplier'; END IF;
    SELECT jsonb_agg(e.value||jsonb_build_object('medicineName',m.name,'sku',m.sku,'unit',u.name) ORDER BY e.ordinality)
      INTO checked_items FROM jsonb_array_elements(payload->'items') WITH ORDINALITY e(value,ordinality)
      JOIN medicines m ON m.distributor_id=tenant AND m.id=(e.value->>'medicineId')::uuid AND m.archived_at IS NULL
      JOIN medicine_units u ON u.id=m.base_unit_id AND u.distributor_id=tenant
      WHERE (e.value->>'quantity')::int BETWEEN 1 AND 1000000 AND (e.value->>'unitPrice')::numeric>=0;
    IF checked_items IS NULL OR jsonb_array_length(checked_items)<>jsonb_array_length(payload->'items')
      THEN RAISE EXCEPTION 'Select valid medicines, quantities and prices'; END IF;
    IF has_receipts THEN
      IF (btrim(payload->>'reference'),(payload->>'supplierId')::uuid,coalesce((payload->>'orderedOn')::date,previous.ordered_on))
         IS DISTINCT FROM (previous.reference,previous.supplier_id,coalesce(previous.ordered_on,(previous.created_at AT TIME ZONE 'Asia/Karachi')::date)) THEN
        RAISE EXCEPTION 'Order code, supplier and date are locked after receiving stock';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(previous.items) prior
        LEFT JOIN purchase_order_received_units u ON u.distributor_id=tenant AND u.order_id=target
          AND u.medicine_id=(prior->>'medicineId')::uuid
        WHERE (prior->>'quantity')::int>coalesce(u.quantity,0)
      ) THEN RAISE EXCEPTION 'A fully received order cannot be edited'; END IF;
      IF EXISTS (
        SELECT 1 FROM purchase_order_received_units u
        JOIN jsonb_array_elements(previous.items) old ON (old->>'medicineId')::uuid=u.medicine_id
        LEFT JOIN jsonb_array_elements(checked_items) amended ON (amended->>'medicineId')::uuid=u.medicine_id
        WHERE u.distributor_id=tenant AND u.order_id=target
          AND (amended IS NULL OR (amended->>'quantity')::int<u.quantity
            OR (amended->>'unitPrice')::numeric IS DISTINCT FROM (old->>'unitPrice')::numeric)
      ) THEN RAISE EXCEPTION 'Keep the unit cost and at least the received quantity for every received line'; END IF;
    END IF;
    UPDATE inventory_order_drafts SET reference=btrim(payload->>'reference'),supplier_id=(payload->>'supplierId')::uuid,
      ordered_on=CASE WHEN has_receipts THEN previous.ordered_on ELSE coalesce((payload->>'orderedOn')::date,previous.ordered_on) END,items=checked_items,group_code=NULL,group_name=NULL,updated_at=clock_timestamp() WHERE id=target RETURNING * INTO current_order;
  ELSIF operation IN ('revoke','delete') THEN
    IF operation='delete' AND has_receipts THEN RAISE EXCEPTION 'Orders with receipts can only be revoked'; END IF;
    note:=btrim(coalesce(payload->>'reason',''));
    IF length(note)<3 THEN RAISE EXCEPTION 'Enter a reason'; END IF;
    UPDATE inventory_order_drafts SET closed_at=clock_timestamp(),close_action=operation,updated_at=clock_timestamp()
      WHERE id=target RETURNING * INTO current_order;
  ELSE RAISE EXCEPTION 'Unknown order change';
  END IF;
  INSERT INTO purchase_order_history(distributor_id,order_id,action,reason,snapshot)
    VALUES(tenant,target,CASE operation WHEN 'edit' THEN 'Edited' WHEN 'revoke' THEN 'Revoked' ELSE 'Deleted' END,
      note,to_jsonb(current_order));
END $$;

-- A closed remainder keeps the PO and all previously posted transactions.
ALTER TABLE inventory_order_drafts DROP CONSTRAINT inventory_order_drafts_close_action_check;
ALTER TABLE inventory_order_drafts ADD CHECK(close_action IN ('revoke','delete','close'));

CREATE FUNCTION post_purchase_return_with_disposition(
  tenant_code text, request_id uuid, purchase uuid, operation text, explanation text,
  lines jsonb, disposition text, expected_order_version timestamptz
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  tenant uuid;
  order_key uuid;
  linked_order inventory_order_drafts%ROWTYPE;
  revised_items jsonb;
  prior_choice text;
  already_posted boolean;
BEGIN
  SELECT d.id INTO tenant FROM distributors d WHERE d.code=tenant_code FOR UPDATE;
  SELECT (i.details->>'orderId')::uuid INTO order_key
    FROM inventory_documents i WHERE i.distributor_id=tenant AND i.id=purchase AND i.kind='receipt';
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase receipt is unavailable'; END IF;

  SELECT EXISTS(SELECT 1 FROM inventory_documents i WHERE i.id=request_id) INTO already_posted;
  IF already_posted THEN
    -- The original routine verifies tenant, receipt, operation, reason and quantities.
    PERFORM post_purchase_return(tenant_code,request_id,purchase,operation,explanation,lines);
    SELECT h.snapshot->>'return_disposition' INTO prior_choice
    FROM purchase_order_history h
    WHERE h.distributor_id=tenant AND h.order_id=order_key AND h.snapshot->>'return_id'=request_id::text;
    IF prior_choice IS DISTINCT FROM disposition THEN
      RAISE EXCEPTION 'This return already has a different order decision';
    END IF;
    RETURN;
  END IF;

  IF order_key IS NOT NULL AND operation='return' THEN
    SELECT o.* INTO STRICT linked_order FROM inventory_order_drafts o
      WHERE o.distributor_id=tenant AND o.id=order_key;
    IF linked_order.closed_at IS NULL THEN
      IF disposition IS NULL OR disposition NOT IN ('replace','reduce','close') THEN
        RAISE EXCEPTION 'Choose what to do with the purchase order after the return';
      END IF;
      IF linked_order.updated_at IS DISTINCT FROM expected_order_version THEN
        RAISE EXCEPTION 'The purchase order changed. Refresh before posting the return';
      END IF;
    ELSIF disposition IS NOT NULL THEN
      RAISE EXCEPTION 'The purchase order is already closed. Refresh before posting the return';
    END IF;
  ELSIF disposition IS NOT NULL THEN
    RAISE EXCEPTION 'Order decisions apply to item returns for a linked purchase order';
  END IF;

  PERFORM post_purchase_return(tenant_code,request_id,purchase,operation,explanation,lines);
  IF disposition IS NULL THEN RETURN; END IF;

  IF disposition='reduce' THEN
    -- Aggregate the posted movements by medicine, including returns from split expiry layers.
    WITH returned AS (
      SELECT b.medicine_id,sum(-g.quantity_delta) AS units
      FROM inventory_ledger g
      JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(g.distributor_id,g.layer_id)
      JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
      WHERE g.distributor_id=tenant AND g.document_id=request_id
      GROUP BY b.medicine_id
    ), reduced AS (
      SELECT item.value,item.ordinality,(item.value->>'quantity')::int-coalesce(r.units,0) AS quantity
      FROM jsonb_array_elements(linked_order.items) WITH ORDINALITY item(value,ordinality)
      LEFT JOIN returned r ON r.medicine_id=(item.value->>'medicineId')::uuid
    )
    SELECT coalesce(jsonb_agg(reduced.value||jsonb_build_object('quantity',reduced.quantity) ORDER BY reduced.ordinality)
      FILTER (WHERE reduced.quantity>0),'[]'::jsonb)
    INTO revised_items FROM reduced;

    UPDATE inventory_order_drafts o SET items=revised_items,updated_at=clock_timestamp(),
      closed_at=CASE WHEN revised_items='[]'::jsonb THEN clock_timestamp() END,
      close_action=CASE WHEN revised_items='[]'::jsonb THEN 'close' END
    WHERE o.id=order_key AND o.distributor_id=tenant RETURNING o.* INTO linked_order;
  ELSIF disposition='close' THEN
    UPDATE inventory_order_drafts o SET closed_at=clock_timestamp(),close_action='close',updated_at=clock_timestamp()
    WHERE o.id=order_key AND o.distributor_id=tenant RETURNING o.* INTO linked_order;
  ELSE
    UPDATE inventory_order_drafts o SET updated_at=clock_timestamp()
    WHERE o.id=order_key AND o.distributor_id=tenant RETURNING o.* INTO linked_order;
  END IF;

  INSERT INTO purchase_order_history(distributor_id,order_id,action,reason,snapshot)
    VALUES(tenant,order_key,CASE disposition WHEN 'replace' THEN 'Await replacements'
      WHEN 'reduce' THEN 'Order reduced after return' ELSE 'Closed after return' END,
      explanation,to_jsonb(linked_order)||jsonb_build_object('return_id',request_id,'return_disposition',disposition));
END;
$$;

COMMIT;
