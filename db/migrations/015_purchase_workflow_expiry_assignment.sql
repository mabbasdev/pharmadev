BEGIN;

ALTER TABLE inventory_documents DROP CONSTRAINT inventory_documents_kind_check;
ALTER TABLE inventory_documents ADD CONSTRAINT inventory_documents_kind_check CHECK (kind IN (
  'receipt','adjustment','dispatch','transfer_receipt','transfer_return','sale','stock_count','sale_reversal','purchase_return','expiry_assignment'
));
ALTER TABLE inventory_cost_layers ADD COLUMN source_layer_id uuid;
ALTER TABLE inventory_cost_layers ADD FOREIGN KEY(distributor_id,source_layer_id) REFERENCES inventory_cost_layers(distributor_id,id);
CREATE INDEX inventory_layer_origin ON inventory_cost_layers(distributor_id,source_layer_id);
CREATE UNIQUE INDEX purchase_third_party_reference ON inventory_documents
  (distributor_id,lower(details->>'vendorName'),lower(reference))
  WHERE kind='receipt' AND details->>'mode'='purchase' AND details->>'vendorName' IS NOT NULL;

ALTER TABLE inventory_order_drafts ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ADD COLUMN closed_at timestamptz, ADD COLUMN close_action text CHECK(close_action IN ('revoke','delete'));
ALTER TABLE inventory_order_drafts ADD UNIQUE(distributor_id,id);
CREATE TABLE purchase_order_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  distributor_id uuid NOT NULL, order_id uuid NOT NULL,
  action text NOT NULL, reason text, snapshot jsonb NOT NULL, posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(distributor_id,order_id) REFERENCES inventory_order_drafts(distributor_id,id)
);
INSERT INTO purchase_order_history(distributor_id,order_id,action,snapshot,posted_at)
SELECT distributor_id,id,'Created',to_jsonb(o),created_at FROM inventory_order_drafts o;
CREATE TRIGGER purchase_order_history_immutable BEFORE UPDATE OR DELETE ON purchase_order_history
FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();
DROP TRIGGER inventory_order_immutable ON inventory_order_drafts;
CREATE TRIGGER inventory_order_immutable BEFORE DELETE ON inventory_order_drafts
FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();
CREATE FUNCTION capture_purchase_order() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    INSERT INTO purchase_order_history(distributor_id,order_id,action,snapshot)
      VALUES(NEW.distributor_id,NEW.id,'Created',to_jsonb(NEW));
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER capture_purchase_order AFTER INSERT ON inventory_order_drafts FOR EACH ROW EXECUTE FUNCTION capture_purchase_order();

CREATE FUNCTION change_purchase_order(tenant_code text,target uuid,version timestamptz,operation text,payload jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE tenant uuid; previous inventory_order_drafts%ROWTYPE; current_order inventory_order_drafts%ROWTYPE; has_receipts boolean; checked_items jsonb; note text;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT * INTO previous FROM inventory_order_drafts WHERE distributor_id=tenant AND id=target;
  IF NOT FOUND OR previous.updated_at IS DISTINCT FROM version OR previous.closed_at IS NOT NULL
    THEN RAISE EXCEPTION 'Order changed or is already closed. Reload before continuing'; END IF;
  SELECT EXISTS(SELECT 1 FROM inventory_documents WHERE distributor_id=tenant AND kind='receipt' AND details->>'orderId'=target::text) INTO has_receipts;
  IF operation='edit' THEN
    IF has_receipts THEN RAISE EXCEPTION 'Orders with receipts retain their original quantities and terms'; END IF;
    IF NOT EXISTS(SELECT 1 FROM suppliers WHERE distributor_id=tenant AND id=(payload->>'supplierId')::uuid)
      THEN RAISE EXCEPTION 'Choose a supplier'; END IF;
    SELECT jsonb_agg(e.value||jsonb_build_object('medicineName',m.name,'sku',m.sku,'unit',u.name) ORDER BY e.ordinality)
      INTO checked_items FROM jsonb_array_elements(payload->'items') WITH ORDINALITY e(value,ordinality)
      JOIN medicines m ON m.distributor_id=tenant AND m.id=(e.value->>'medicineId')::uuid AND m.archived_at IS NULL
      JOIN medicine_units u ON u.id=m.base_unit_id AND u.distributor_id=tenant
      WHERE (e.value->>'quantity')::int BETWEEN 1 AND 1000000 AND (e.value->>'unitPrice')::numeric>=0;
    IF checked_items IS NULL OR jsonb_array_length(checked_items)<>jsonb_array_length(payload->'items')
      THEN RAISE EXCEPTION 'Select valid medicines, quantities and prices'; END IF;
    UPDATE inventory_order_drafts SET reference=btrim(payload->>'reference'),supplier_id=(payload->>'supplierId')::uuid,
      items=checked_items,group_code=NULL,group_name=NULL,updated_at=clock_timestamp() WHERE id=target RETURNING * INTO current_order;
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

CREATE FUNCTION guard_purchase_order_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind='receipt' AND NEW.details->>'orderId' IS NOT NULL AND EXISTS(
    SELECT 1 FROM inventory_order_drafts WHERE distributor_id=NEW.distributor_id AND id=(NEW.details->>'orderId')::uuid AND closed_at IS NOT NULL)
  THEN RAISE EXCEPTION 'This purchase order is closed'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_purchase_order_receipt BEFORE INSERT ON inventory_documents FOR EACH ROW EXECUTE FUNCTION guard_purchase_order_receipt();

CREATE TABLE purchase_returns (
  id uuid PRIMARY KEY, distributor_id uuid NOT NULL, purchase_id uuid NOT NULL,
  revoked boolean NOT NULL, reason text NOT NULL, amount numeric NOT NULL CHECK(amount>=0),
  refund_due numeric NOT NULL CHECK(refund_due>=0 AND refund_due<=amount),
  FOREIGN KEY(distributor_id,id) REFERENCES inventory_documents(distributor_id,id),
  FOREIGN KEY(distributor_id,purchase_id) REFERENCES inventory_documents(distributor_id,id)
);
CREATE INDEX purchase_returns_receipt ON purchase_returns(distributor_id,purchase_id);
CREATE UNIQUE INDEX purchase_revoke_once ON purchase_returns(distributor_id,purchase_id) WHERE revoked;
CREATE TRIGGER purchase_returns_immutable BEFORE UPDATE OR DELETE ON purchase_returns FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();

CREATE TABLE purchase_settlements (
  id uuid PRIMARY KEY, distributor_id uuid NOT NULL, document_id uuid NOT NULL,
  amount numeric(26,4) NOT NULL CHECK(amount>0), method text NOT NULL CHECK(method IN ('Cash','Bank transfer','Card','Other')),
  posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(distributor_id,document_id) REFERENCES inventory_documents(distributor_id,id)
);
CREATE INDEX purchase_settlement_document ON purchase_settlements(distributor_id,document_id);
CREATE TRIGGER purchase_settlements_immutable BEFORE UPDATE OR DELETE ON purchase_settlements FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();

CREATE VIEW purchase_accounts AS
SELECT i.id,i.distributor_id,i.warehouse_id,i.currency,i.reference,i.posted_at,i.details,
  coalesce(nullif(i.details->>'vendorName',''),s.name,'Unspecified supplier') AS supplier,
  coalesce(cost.amount,0) AS total,coalesce(cost.units,0) AS units,
  coalesce(payment.amount,0) AS paid,coalesce(returns.credit,0) AS credit,coalesce(returns.payout,0) AS refunded,
  coalesce(returns.refund_due,0) AS refund_due,coalesce(returns.revoked,false) AS revoked
FROM inventory_documents i LEFT JOIN suppliers s ON s.distributor_id=i.distributor_id AND s.id::text=i.details->>'supplierId'
LEFT JOIN LATERAL (SELECT sum(l.quantity_received*l.unit_cost) AS amount,sum(l.quantity_received) AS units
  FROM inventory_cost_layers l WHERE l.distributor_id=i.distributor_id AND l.receipt_id=i.id) cost ON true
LEFT JOIN LATERAL (SELECT sum(p.amount) AS amount FROM purchase_settlements p WHERE p.distributor_id=i.distributor_id AND p.document_id=i.id) payment ON true
LEFT JOIN LATERAL (SELECT sum(r.amount) AS credit,sum(r.refund_due) AS refund_due,sum(coalesce(p.amount,0)) AS payout,bool_or(r.revoked) AS revoked
  FROM purchase_returns r LEFT JOIN LATERAL (SELECT sum(x.amount) AS amount FROM purchase_settlements x WHERE x.document_id=r.id) p ON true
  WHERE r.distributor_id=i.distributor_id AND r.purchase_id=i.id) returns ON true
WHERE i.kind='receipt' AND i.details->>'mode'='purchase';

CREATE FUNCTION record_purchase_settlement(tenant_code text,request_id uuid,document uuid,value numeric,channel text,is_refund boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE tenant uuid; previous purchase_settlements%ROWTYPE; outstanding numeric;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT * INTO previous FROM purchase_settlements WHERE id=request_id;
  IF FOUND THEN
    IF (previous.distributor_id,previous.document_id,previous.amount,previous.method) IS DISTINCT FROM (tenant,document,value,channel)
      THEN RAISE EXCEPTION 'Payment reference was reused'; END IF;
    RETURN;
  END IF;
  IF NOT is_refund THEN
    SELECT total-credit-paid+refund_due INTO outstanding FROM purchase_accounts WHERE distributor_id=tenant AND id=document;
  ELSE
    SELECT r.refund_due-coalesce(sum(p.amount),0) INTO outstanding FROM purchase_returns r LEFT JOIN purchase_settlements p ON p.document_id=r.id
      WHERE r.id=document AND r.distributor_id=tenant GROUP BY r.id;
  END IF;
  IF outstanding IS NULL OR value IS NULL OR value<=0 OR value>outstanding THEN RAISE EXCEPTION 'Amount exceeds the outstanding balance'; END IF;
  INSERT INTO purchase_settlements(id,distributor_id,document_id,amount,method) VALUES(request_id,tenant,document,value,channel);
END $$;

CREATE FUNCTION post_purchase_return(tenant_code text,request_id uuid,purchase uuid,operation text,explanation text,lines jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE tenant uuid; source purchase_accounts%ROWTYPE; prior inventory_documents%ROWTYPE;
  draft jsonb; selected record; credit numeric:=0; owed numeric; already_returned bigint; revoke boolean:=operation='revoke';
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT * INTO prior FROM inventory_documents WHERE id=request_id;
  draft:=jsonb_build_object('purchaseId',purchase,'reason',explanation,'operation',operation,'lines',lines);
  IF FOUND THEN
    IF prior.distributor_id IS DISTINCT FROM tenant OR prior.kind<>'purchase_return' OR prior.details<>draft
      THEN RAISE EXCEPTION 'Return reference was reused'; END IF;
    RETURN;
  END IF;
  SELECT * INTO source FROM purchase_accounts WHERE id=purchase AND distributor_id=tenant;
  IF NOT FOUND OR source.revoked OR operation NOT IN ('return','revoke') OR length(btrim(coalesce(explanation,'')))<3
    THEN RAISE EXCEPTION 'Purchase is unavailable or the reason is missing'; END IF;
  IF revoke THEN
    IF EXISTS(SELECT 1 FROM purchase_returns WHERE purchase_id=purchase)
      THEN RAISE EXCEPTION 'This purchase has previous returns. Return its remaining eligible units separately'; END IF;
    SELECT jsonb_agg(jsonb_build_object('layerId',b.layer_id,'quantity',b.quantity)) INTO lines
    FROM inventory_layer_balances b JOIN inventory_cost_layers l ON l.id=b.layer_id
      JOIN inventory_cost_layers root ON root.id=coalesce(l.source_layer_id,l.id)
    WHERE root.receipt_id=purchase AND b.warehouse_id=source.warehouse_id AND b.quantity>0;
    IF coalesce((SELECT sum((j->>'quantity')::int) FROM jsonb_array_elements(lines) j),0)<>source.units
      THEN RAISE EXCEPTION 'Revoking requires all received units in the original warehouse. Return eligible units instead'; END IF;
  END IF;
  IF jsonb_array_length(lines) IS NULL OR jsonb_array_length(lines)=0 OR
     (SELECT count(DISTINCT j->>'layerId') FROM jsonb_array_elements(lines) j)<>jsonb_array_length(lines)
    THEN RAISE EXCEPTION 'Select at least one available stock line'; END IF;
  INSERT INTO inventory_documents(id,distributor_id,kind,warehouse_id,currency,reference,details)
    VALUES(request_id,tenant,'purchase_return',source.warehouse_id,source.currency,'PR-'||upper(left(request_id::text,12)),draft);
  FOR selected IN SELECT j.value AS item, b.quantity,root.receipt_id,root.id AS root_id,root.quantity_received,l.id,l.unit_cost
    FROM jsonb_array_elements(lines) j(value)
    LEFT JOIN inventory_cost_layers l ON l.id=(j.value->>'layerId')::uuid AND l.distributor_id=tenant
    LEFT JOIN inventory_cost_layers root ON root.id=coalesce(l.source_layer_id,l.id)
    LEFT JOIN inventory_layer_balances b ON b.layer_id=l.id AND b.distributor_id=tenant AND b.warehouse_id=source.warehouse_id
  LOOP
    IF selected.receipt_id IS DISTINCT FROM purchase OR coalesce((selected.item->>'quantity')::int,0)<1
      OR (selected.item->>'quantity')::int>coalesce(selected.quantity,0) THEN RAISE EXCEPTION 'Return quantity exceeds available units from this receipt'; END IF;
    SELECT coalesce(sum(-g.quantity_delta),0) INTO already_returned FROM inventory_ledger g
      JOIN inventory_cost_layers layer ON layer.distributor_id=g.distributor_id AND layer.id=g.layer_id
      WHERE g.distributor_id=tenant AND coalesce(layer.source_layer_id,layer.id)=selected.root_id
        AND (g.document_id=request_id OR EXISTS(SELECT 1 FROM purchase_returns r WHERE r.id=g.document_id AND r.purchase_id=purchase));
    IF already_returned+(selected.item->>'quantity')::int>selected.quantity_received
      THEN RAISE EXCEPTION 'Returned units cannot exceed the original receipt quantity'; END IF;
    credit:=credit+(selected.item->>'quantity')::int*selected.unit_cost;
    INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
      VALUES(tenant,request_id,source.warehouse_id,selected.id,-(selected.item->>'quantity')::int);
  END LOOP;
  owed:=greatest(0,source.paid-source.refund_due-(source.total-source.credit-credit));
  INSERT INTO purchase_returns VALUES(request_id,tenant,purchase,revoke,explanation,credit,owed);
  UPDATE inventory_documents SET result=jsonb_build_object('credit',credit,'refundDue',owed) WHERE id=request_id;
END $$;

CREATE FUNCTION assign_stock_expiry(tenant_code text,request_id uuid,warehouse uuid,lines jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE tenant uuid; currency_code text; prior inventory_documents%ROWTYPE; draft jsonb; entry jsonb; source record; batch_key uuid; new_layer uuid;
  units integer; label text; expiry_date date; expiry_time time;
BEGIN
  SELECT id,currency INTO tenant,currency_code FROM distributors WHERE code=tenant_code FOR UPDATE;
  draft:=jsonb_build_object('items',lines,'warehouseId',warehouse);
  SELECT * INTO prior FROM inventory_documents WHERE id=request_id;
  IF FOUND THEN
    IF prior.distributor_id IS DISTINCT FROM tenant OR prior.kind<>'expiry_assignment' OR prior.details<>draft
      THEN RAISE EXCEPTION 'Assignment reference was reused'; END IF;
    RETURN;
  END IF;
  IF NOT EXISTS(SELECT 1 FROM warehouses WHERE distributor_id=tenant AND id=warehouse AND active)
    OR coalesce(jsonb_array_length(lines),0) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Select a warehouse and stock lines'; END IF;
  INSERT INTO inventory_documents(id,distributor_id,kind,warehouse_id,currency,reference,details)
    VALUES(request_id,tenant,'expiry_assignment',warehouse,currency_code,'EXP-'||upper(left(request_id::text,12)),draft);
  FOR entry IN SELECT value FROM jsonb_array_elements(lines) LOOP
    units:=(entry->>'quantity')::int;
    expiry_date:=(entry->>'expiryDate')::date;
    expiry_time:=(entry->>'expiryTime')::time;
    label:=coalesce(nullif(btrim(entry->>'lot'),''),'EXP-'||upper(left(gen_random_uuid()::text,12)));
    SELECT l.*,b.medicine_id,b.held,b.selling_price,balances.quantity INTO source
    FROM inventory_cost_layers l JOIN inventory_batches b ON b.id=l.batch_id
    JOIN inventory_layer_balances balances ON balances.distributor_id=tenant AND balances.layer_id=l.id AND balances.warehouse_id=warehouse
    WHERE l.distributor_id=tenant AND l.id=(entry->>'layerId')::uuid AND l.receipt_id<>request_id;
    IF NOT FOUND OR coalesce(units,0)<1 OR units>source.quantity OR expiry_date IS NULL
      THEN RAISE EXCEPTION 'Expiry assignment exceeds available stock or is missing an expiry date'; END IF;
    INSERT INTO inventory_batches(distributor_id,medicine_id,lot_number,expires_on,expires_time,held,selling_price)
      VALUES(tenant,source.medicine_id,label,expiry_date,expiry_time,source.held,source.selling_price)
      ON CONFLICT(distributor_id,medicine_id,lower(lot_number)) WHERE NOT unbatched DO NOTHING RETURNING id INTO batch_key;
    IF batch_key IS NULL THEN
      SELECT id INTO batch_key FROM inventory_batches WHERE distributor_id=tenant AND medicine_id=source.medicine_id
        AND NOT unbatched AND lower(lot_number)=lower(label) AND expires_on=expiry_date AND expires_time IS NOT DISTINCT FROM expiry_time
        AND held=source.held AND selling_price IS NOT DISTINCT FROM source.selling_price;
      IF NOT FOUND THEN RAISE EXCEPTION 'That lot already exists with different expiry or pricing. Use a different lot label'; END IF;
    END IF;
    IF batch_key=source.batch_id THEN RAISE EXCEPTION 'Choose a new expiry lot for these units'; END IF;
    INSERT INTO inventory_cost_layers(distributor_id,batch_id,receipt_id,quantity_received,unit_cost,cost_known,source_layer_id)
      VALUES(tenant,batch_key,request_id,units,source.unit_cost,source.cost_known,coalesce(source.source_layer_id,source.id)) RETURNING id INTO new_layer;
    INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
      VALUES(tenant,request_id,warehouse,source.id,-units),(tenant,request_id,warehouse,new_layer,units);
    batch_key:=NULL;
  END LOOP;
END $$;

CREATE VIEW purchase_order_received_units AS
SELECT distributor_id,order_id,medicine_id,sum(quantity)::bigint AS quantity FROM (
  SELECT i.distributor_id,(i.details->>'orderId')::uuid AS order_id,b.medicine_id,l.quantity_received AS quantity
  FROM inventory_documents i JOIN inventory_cost_layers l ON l.distributor_id=i.distributor_id AND l.receipt_id=i.id
  JOIN inventory_batches b ON b.distributor_id=l.distributor_id AND b.id=l.batch_id
  WHERE i.kind='receipt' AND i.details->>'orderId' IS NOT NULL
  UNION ALL
  SELECT i.distributor_id,(i.details->>'orderId')::uuid,b.medicine_id,g.quantity_delta
  FROM purchase_returns r JOIN inventory_documents i ON i.id=r.purchase_id
  JOIN inventory_ledger g ON g.distributor_id=r.distributor_id AND g.document_id=r.id
  JOIN inventory_cost_layers l ON l.distributor_id=g.distributor_id AND l.id=g.layer_id
  JOIN inventory_batches b ON b.distributor_id=l.distributor_id AND b.id=l.batch_id
  WHERE i.details->>'orderId' IS NOT NULL
) quantities GROUP BY distributor_id,order_id,medicine_id;

CREATE OR REPLACE FUNCTION post_inventory_document(tenant_code text, request_id uuid, operation text, payload jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
    tenant distributors%ROWTYPE;
    existing inventory_documents%ROWTYPE;
    dispatch inventory_documents%ROWTYPE;
    batch inventory_batches%ROWTYPE;
    line jsonb;
    warehouse uuid := (payload->>'warehouseId')::uuid;
    destination uuid := (payload->>'destinationId')::uuid;
    dispatch_key uuid := (payload->>'dispatchId')::uuid;
    supplier uuid := (payload->>'supplierId')::uuid;
    medicine uuid;
    layer uuid;
    amount integer;
    balance bigint;
    legacy integer;
    purchase_order inventory_order_drafts%ROWTYPE;
    trans record;
    output jsonb;
    selected_group inventory_order_templates%ROWTYPE;
    selection jsonb;
BEGIN
    -- All writers acquire the distributor row first, including metadata edits.
    SELECT * INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Distributor unavailable'; END IF;
    SELECT * INTO existing FROM inventory_documents WHERE id=request_id;
    IF FOUND THEN
        IF existing.distributor_id<>tenant.id OR existing.kind<>operation OR (existing.details<>payload AND NOT (operation='receipt' AND jsonb_strip_nulls(existing.details)=jsonb_strip_nulls(payload)))
        THEN RAISE EXCEPTION 'Request reference was already used with different details'; END IF;
        RETURN existing.result;
    END IF;
    IF operation IN ('transfer_receipt','transfer_return') THEN
        SELECT * INTO dispatch FROM inventory_documents WHERE distributor_id=tenant.id AND id=dispatch_key AND kind='dispatch';
        IF NOT FOUND OR EXISTS (SELECT 1 FROM inventory_documents WHERE dispatch_id=dispatch_key)
        THEN RAISE EXCEPTION 'Dispatch unavailable or already received'; END IF;
        warehouse := CASE WHEN operation='transfer_return' THEN dispatch.warehouse_id ELSE dispatch.destination_id END;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM warehouses WHERE distributor_id=tenant.id AND id=warehouse AND active)
    THEN RAISE EXCEPTION 'Warehouse is unavailable'; END IF;
    IF operation='dispatch' AND (destination=warehouse OR NOT EXISTS (
        SELECT 1 FROM warehouses WHERE distributor_id=tenant.id AND id=destination AND active))
    THEN RAISE EXCEPTION 'Select a different active destination warehouse'; END IF;

    IF operation='dispatch' AND NOT EXISTS(SELECT 1 FROM inventory_shipment_requests r WHERE r.id=request_id AND r.distributor_id=tenant.id AND r.state='approved' AND r.selection=payload)
    THEN RAISE EXCEPTION 'Submit this shipment for approval first'; END IF;

    INSERT INTO inventory_documents(id,distributor_id,kind,warehouse_id,destination_id,dispatch_id,currency,reference,details)
    VALUES(request_id,tenant.id,operation,warehouse,destination,dispatch_key,tenant.currency,coalesce(payload->>'reference',''),payload);
    output := jsonb_build_object('id',request_id);

    IF operation='receipt' THEN
        IF payload->>'orderId' IS NOT NULL THEN
            SELECT * INTO purchase_order FROM inventory_order_drafts WHERE distributor_id=tenant.id AND id=(payload->>'orderId')::uuid;
            IF NOT FOUND OR payload->>'mode'<>'purchase' OR purchase_order.supplier_id IS DISTINCT FROM supplier
            THEN RAISE EXCEPTION 'The receiving supplier does not match the referenced draft order'; END IF;
            IF EXISTS (
                WITH incoming AS (SELECT i->>'medicineId' medicine_id, sum((i->>'quantity')::integer) AS quantity
                    FROM jsonb_array_elements(payload->'items') i GROUP BY 1),
                received AS (SELECT medicine_id::text AS medicine_id,quantity FROM purchase_order_received_units
                    WHERE distributor_id=tenant.id AND order_id=purchase_order.id)
                SELECT 1 FROM incoming n LEFT JOIN received r USING(medicine_id)
                LEFT JOIN LATERAL (SELECT (i->>'quantity')::integer AS quantity FROM jsonb_array_elements(purchase_order.items) i
                    WHERE i->>'medicineId'=n.medicine_id) ordered ON true
                WHERE ordered.quantity IS NULL OR n.quantity+coalesce(r.quantity,0)>ordered.quantity
            ) THEN RAISE EXCEPTION 'Receipt exceeds the remaining ordered quantity or includes an unordered medicine'; END IF;
        END IF;
        IF coalesce(btrim(payload->>'reference'),'')='' OR payload->>'mode' NOT IN ('purchase','opening','reconcile') OR jsonb_array_length(payload->'items') NOT BETWEEN 1 AND 100 OR
           (payload->>'mode'='purchase' AND NOT (
             (supplier IS NOT NULL AND payload->>'vendorName' IS NULL AND EXISTS(SELECT 1 FROM suppliers WHERE distributor_id=tenant.id AND id=supplier))
             OR (supplier IS NULL AND length(btrim(coalesce(payload->>'vendorName','')))>=2 AND payload->>'orderId' IS NULL)
           ))
        THEN RAISE EXCEPTION 'Select a supplier and at least one receipt line'; END IF;
        FOR line IN SELECT value FROM jsonb_array_elements(payload->'items') LOOP
            medicine := (line->>'medicineId')::uuid;
            amount := (line->>'quantity')::integer;
            IF amount NOT BETWEEN 1 AND 1000000 OR NOT EXISTS(
                SELECT 1 FROM medicines WHERE distributor_id=tenant.id AND id=medicine AND archived_at IS NULL)
            THEN RAISE EXCEPTION 'Invalid receipt medicine or quantity'; END IF;
            IF nullif(btrim(line->>'lot'),'') IS NULL THEN
                batch.id := inventory_plain_batch(tenant.id, medicine);
            ELSE
                SELECT * INTO batch FROM inventory_batches WHERE distributor_id=tenant.id AND medicine_id=medicine
                    AND NOT unbatched AND lower(lot_number)=lower(btrim(line->>'lot'));
                IF FOUND THEN
                    IF batch.expires_on<>(line->>'expiresOn')::date OR (line->>'expiresTime' IS NOT NULL AND batch.expires_time IS DISTINCT FROM (line->>'expiresTime')::time) THEN RAISE EXCEPTION 'Lot expiry conflicts with the existing record'; END IF;
                ELSE
                    INSERT INTO inventory_batches(distributor_id,medicine_id,lot_number,expires_on,selling_price,expires_time)
                    VALUES(tenant.id,medicine,btrim(line->>'lot'),(line->>'expiresOn')::date,(line->>'sellingPrice')::numeric,(line->>'expiresTime')::time) RETURNING * INTO batch;
                END IF;
            END IF;
            IF payload->>'mode'='opening' AND EXISTS (
                SELECT 1 FROM medicine_warehouse_stock WHERE distributor_id=tenant.id AND medicine_id=medicine
                  AND warehouse_id=warehouse AND available_quantity>0
            ) THEN RAISE EXCEPTION 'Unassigned stock exists. Use the reconcile receipt type for existing stock'; END IF;
            IF payload->>'mode'='reconcile' THEN
                SELECT available_quantity INTO legacy FROM medicine_warehouse_stock
                    WHERE distributor_id=tenant.id AND medicine_id=medicine AND warehouse_id=warehouse FOR UPDATE;
                IF coalesce(legacy,0)<amount THEN RAISE EXCEPTION 'Opening quantity exceeds the unassigned legacy stock'; END IF;
                UPDATE medicine_warehouse_stock SET available_quantity=legacy-amount,updated_at=clock_timestamp()
                    WHERE distributor_id=tenant.id AND medicine_id=medicine AND warehouse_id=warehouse;
            END IF;
            INSERT INTO inventory_cost_layers(distributor_id,batch_id,receipt_id,quantity_received,unit_cost)
                VALUES(tenant.id,batch.id,request_id,amount,(line->>'unitCost')::numeric) RETURNING id INTO layer;
            INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
                VALUES(tenant.id,request_id,warehouse,layer,amount);
        END LOOP;
    ELSIF operation='stock_count' THEN
        medicine := (payload->>'medicineId')::uuid;
        amount := (payload->>'quantity')::integer;
        IF amount>0 THEN
            INSERT INTO inventory_cost_layers(distributor_id,batch_id,receipt_id,quantity_received,unit_cost,cost_known)
            VALUES(tenant.id,inventory_plain_batch(tenant.id,medicine),request_id,amount,0,false) RETURNING id INTO layer;
            INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
            VALUES(tenant.id,request_id,warehouse,layer,amount);
        ELSE
            PERFORM allocate_inventory_units(tenant.id,warehouse,request_id,medicine,-amount,true);
        END IF;
    ELSIF operation='dispatch' AND (payload->>'groupId' IS NOT NULL OR payload->'items' IS NOT NULL) THEN
        IF payload->>'groupId' IS NOT NULL THEN
            SELECT * INTO selected_group FROM inventory_order_templates WHERE distributor_id=tenant.id
                AND id=(payload->>'groupId')::uuid AND kind='group' AND archived_at IS NULL;
            IF NOT FOUND OR selected_group.updated_at IS DISTINCT FROM (payload->>'groupVersion')::timestamptz
            THEN RAISE EXCEPTION 'This batch changed. Reload before dispatching'; END IF;
            selection := selected_group.items;
            output := output || jsonb_build_object('groupCode',selected_group.group_code,'groupName',selected_group.name);
        ELSE
            selection := payload->'items';
            output := output || jsonb_strip_nulls(jsonb_build_object('groupCode',payload->>'groupCode','groupName',payload->>'groupName'));
        END IF;
        PERFORM validate_inventory_items(tenant.id,selection);
        FOR line IN SELECT value FROM jsonb_array_elements(selection) LOOP
            PERFORM allocate_inventory_units(tenant.id,warehouse,request_id,(line->>'medicineId')::uuid,(line->>'quantity')::integer,false);
        END LOOP;
    ELSIF operation IN ('adjustment','dispatch') THEN
        layer := (payload->>'layerId')::uuid;
        amount := (payload->>'quantity')::integer;
        IF operation='dispatch' THEN
            IF coalesce(amount,0)<=0 THEN RAISE EXCEPTION 'Enter a positive transfer quantity'; END IF;
            amount := -amount;
        END IF;
        SELECT quantity INTO balance FROM inventory_layer_balances WHERE distributor_id=tenant.id AND warehouse_id=warehouse AND layer_id=layer;
        IF balance IS NULL OR balance+amount<0 OR amount=0 THEN RAISE EXCEPTION 'Movement exceeds the recorded balance or has no existing receipt layer'; END IF;
        IF payload->>'expectedQuantity' IS NOT NULL AND balance<>(payload->>'expectedQuantity')::bigint
        THEN RAISE EXCEPTION 'This stock balance changed. Reload the form and verify the quantity again'; END IF;
        INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
            VALUES(tenant.id,request_id,warehouse,layer,amount);
    ELSIF operation IN ('transfer_receipt','transfer_return') THEN
        output := output || jsonb_strip_nulls(jsonb_build_object('groupCode',dispatch.result->>'groupCode','groupName',dispatch.result->>'groupName'));
        INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
            SELECT tenant.id,request_id,warehouse,g.layer_id,-g.quantity_delta FROM inventory_ledger g
            WHERE g.distributor_id=tenant.id AND g.document_id=dispatch_key;
    ELSIF operation='sale' THEN
        PERFORM 1 FROM medicines m WHERE m.distributor_id=tenant.id AND m.id IN (
            SELECT (i->>'medicineId')::uuid FROM jsonb_array_elements(payload->'items') i
        ) ORDER BY m.id FOR SHARE;
        output := quote_inventory_sale(tenant.id,warehouse,payload);
        IF output->'lines' IS DISTINCT FROM payload->'quotedLines' OR output->'total' IS DISTINCT FROM payload->'quotedTotal'
        THEN RAISE EXCEPTION 'Stock allocations or prices changed. Review a new quote'; END IF;
        IF NOT (payload ? 'paidAmount') AND payload->>'payment'='cash' AND coalesce((payload->>'amountReceived')::numeric,-1)<(output->>'total')::numeric
        THEN RAISE EXCEPTION 'Insufficient cash received'; END IF;
        FOR trans IN SELECT * FROM jsonb_to_recordset(output->'lines') AS x("layerId" uuid, quantity integer, "unitPrice" numeric, revenue numeric)
        LOOP
            INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta,unit_selling_price,revenue)
                VALUES(tenant.id,request_id,warehouse,trans."layerId",-trans.quantity,trans."unitPrice",trans.revenue);
        END LOOP;
        output := output || jsonb_build_object('id',request_id,'currency',tenant.currency);
    ELSE
        RAISE EXCEPTION 'Unknown inventory operation';
    END IF;
    UPDATE inventory_documents SET result=output WHERE id=request_id;
    RETURN output;
END;
$$;

CREATE OR REPLACE VIEW operations_report_entries AS
SELECT i.id::text AS entry_id,i.id AS document_id,i.distributor_id,i.posted_at,i.currency,
  coalesce(n.invoice_number,nullif(i.reference,''),left(i.id::text,8)) AS reference,
  CASE WHEN i.kind='sale' THEN 'Sale' ELSE 'Credit / reversal' END AS kind,
  w.name AS warehouse,coalesce(i.details->>'customer','') AS detail,
  coalesce((i.result->>'net')::numeric,0) AS net,
  CASE WHEN i.kind='sale' THEN coalesce((i.result->>'net')::numeric,0) ELSE 0 END AS sales,
  0::numeric AS purchases,'sales'::text AS report
FROM inventory_documents i JOIN warehouses w ON w.id=i.warehouse_id
LEFT JOIN sale_invoice_numbers n ON n.sale_id=i.id
WHERE i.kind IN ('sale','sale_reversal')
UNION ALL
SELECT i.id::text,i.id,i.distributor_id,i.posted_at,i.currency,coalesce(nullif(i.reference,''),left(i.id::text,8)),'Purchase receipt',
       w.name,coalesce(nullif(i.details->>'vendorName',''),s.name,''),0,0,p.amount,'purchases'
FROM inventory_documents i JOIN warehouses w ON w.id=i.warehouse_id
LEFT JOIN suppliers s ON s.distributor_id=i.distributor_id AND s.id::text=i.details->>'supplierId'
CROSS JOIN LATERAL (SELECT coalesce(sum(quantity_received*unit_cost),0) AS amount FROM inventory_cost_layers l
  WHERE l.distributor_id=i.distributor_id AND l.receipt_id=i.id) p
WHERE i.kind='receipt' AND i.details->>'mode'='purchase'
UNION ALL
SELECT i.id::text,i.id,i.distributor_id,i.posted_at,i.currency,i.reference,CASE WHEN r.revoked THEN 'Purchase revoked' ELSE 'Purchase return' END,
       w.name,a.supplier,0,0,-r.amount,'purchases'
FROM purchase_returns r JOIN inventory_documents i ON i.id=r.id JOIN warehouses w ON w.id=i.warehouse_id
JOIN purchase_accounts a ON a.id=r.purchase_id;

COMMIT;
