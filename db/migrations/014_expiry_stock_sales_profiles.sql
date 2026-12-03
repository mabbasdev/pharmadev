BEGIN;

ALTER TABLE inventory_batches ADD COLUMN expires_time time,
  ADD COLUMN expiry_cutoff timestamptz GENERATED ALWAYS AS (
    (expires_on + coalesce(expires_time,time '00:00') + CASE WHEN expires_time IS NULL THEN interval '1 day' ELSE interval '0' END)
      AT TIME ZONE 'Asia/Karachi'
  ) STORED;

ALTER TABLE expiry_notification_settings ADD COLUMN lead_minutes int CHECK (lead_minutes BETWEEN 1 AND 259200),
  ADD COLUMN repeat_minutes int NOT NULL DEFAULT 1440 CHECK(repeat_minutes BETWEEN 60 AND 10080),
  ADD COLUMN stock_email_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN stock_in_app boolean NOT NULL DEFAULT true;
CREATE TABLE workspace_alert_email_attempts (
  distributor_id uuid PRIMARY KEY REFERENCES distributors(id),
  attempt uuid NOT NULL, attempted_at timestamptz NOT NULL, delivered_at timestamptz
);

CREATE TABLE stock_alert_cycles (
  distributor_id uuid NOT NULL, medicine_id uuid NOT NULL,
  severity text NOT NULL CHECK(severity IN ('low','out')),
  started_at timestamptz NOT NULL,
  PRIMARY KEY(distributor_id,medicine_id),
  FOREIGN KEY(distributor_id,medicine_id) REFERENCES medicines(distributor_id,id)
);

CREATE FUNCTION refresh_stock_alert_cycles(tenant uuid,repeat_minutes int)
RETURNS TABLE(medicine_id uuid,name text,quantity integer,threshold integer,severity text,started_at timestamptz)
LANGUAGE sql AS $$
  WITH quantities AS MATERIALIZED (
    SELECT m.id,m.name,m.low_stock_threshold,coalesce(sum(s.quantity),0)::int AS quantity
    FROM medicines m LEFT JOIN inventory_saleable_stock s
      ON (s.distributor_id,s.medicine_id)=(m.distributor_id,m.id)
    WHERE m.distributor_id=tenant AND m.archived_at IS NULL AND m.status='active'
    GROUP BY m.id HAVING coalesce(sum(s.quantity),0)<=m.low_stock_threshold
  ), cleared AS (
    DELETE FROM stock_alert_cycles cycle WHERE cycle.distributor_id=tenant
      AND NOT EXISTS(SELECT 1 FROM quantities q WHERE q.id=cycle.medicine_id)
  ), recorded AS (
    INSERT INTO stock_alert_cycles AS cycle(distributor_id,medicine_id,severity,started_at)
    SELECT tenant,q.id,CASE WHEN q.quantity=0 THEN 'out' ELSE 'low' END,statement_timestamp() FROM quantities q ORDER BY q.id
    ON CONFLICT ON CONSTRAINT stock_alert_cycles_pkey DO UPDATE
    SET severity=excluded.severity,started_at=CASE WHEN cycle.severity<>excluded.severity
      OR cycle.started_at<=excluded.started_at-make_interval(mins=>repeat_minutes) THEN excluded.started_at ELSE cycle.started_at END
    RETURNING cycle.medicine_id,cycle.severity,cycle.started_at
  )
  SELECT q.id,q.name,q.quantity,q.low_stock_threshold,r.severity,r.started_at
  FROM recorded r JOIN quantities q ON q.id=r.medicine_id ORDER BY q.quantity,q.name;
$$;

ALTER TABLE customer_statement_links ADD COLUMN encrypted_token text;
ALTER TABLE pos_customers ADD COLUMN deleted_at timestamptz, ADD COLUMN notes text NOT NULL DEFAULT '', ADD COLUMN avatar text NOT NULL DEFAULT '';
CREATE TABLE customer_lifecycle_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  distributor_id uuid NOT NULL, customer_id uuid NOT NULL,
  event text NOT NULL CHECK(event IN ('Archived','Deleted','Restored')),
  posted_at timestamptz NOT NULL DEFAULT clock_timestamp(), snapshot jsonb NOT NULL,
  FOREIGN KEY(distributor_id,customer_id) REFERENCES pos_customers(distributor_id,id)
);
INSERT INTO customer_lifecycle_audit(distributor_id,customer_id,event,posted_at,snapshot)
SELECT distributor_id,id,'Archived',archived_at,to_jsonb(c)-'avatar' FROM pos_customers c WHERE archived_at IS NOT NULL;
CREATE INDEX customer_lifecycle_tenant_date ON customer_lifecycle_audit(distributor_id,posted_at DESC,id DESC);
CREATE TRIGGER customer_lifecycle_immutable BEFORE UPDATE OR DELETE ON customer_lifecycle_audit
  FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();
CREATE FUNCTION change_customer_lifecycle(tenant_code text, target uuid, operation text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE tenant uuid; customer pos_customers%ROWTYPE; status text;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT * INTO customer FROM pos_customers WHERE id=target AND distributor_id=tenant;
  IF NOT FOUND OR customer.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Customer record is unavailable'; END IF;
  IF operation='delete' THEN
    IF EXISTS(SELECT 1 FROM customer_account_entries e WHERE e.distributor_id=tenant AND e.customer_id=target
      GROUP BY e.customer_id HAVING sum(debit-credit)<>0)
    THEN RAISE EXCEPTION 'Settle the customer balance before deleting the profile'; END IF;
    UPDATE pos_customers SET archived_at=coalesce(archived_at,clock_timestamp()),deleted_at=clock_timestamp() WHERE id=target;
    status:='Deleted';
  ELSIF operation='archive' AND customer.archived_at IS NULL THEN
    UPDATE pos_customers SET archived_at=clock_timestamp() WHERE id=target;
    status:='Archived';
  ELSIF operation='restore' AND customer.archived_at IS NOT NULL THEN
    UPDATE pos_customers SET archived_at=NULL WHERE id=target;
    status:='Restored';
  ELSE RETURN;
  END IF;
  UPDATE customer_statement_links SET revoked_at=clock_timestamp() WHERE customer_id=target AND distributor_id=tenant AND revoked_at IS NULL;
  INSERT INTO customer_lifecycle_audit(distributor_id,customer_id,event,snapshot)
    SELECT tenant,target,status,to_jsonb(c)-'avatar' FROM pos_customers c WHERE c.id=target;
END;
$$;

CREATE TABLE sale_fulfillment (
  sale_id uuid PRIMARY KEY, distributor_id uuid NOT NULL, status text NOT NULL
    CHECK (status IN ('collection','pending','picked_up','delivered')), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(distributor_id,sale_id) REFERENCES inventory_documents(distributor_id,id)
);
CREATE TABLE sale_revisions (
  old_sale_id uuid PRIMARY KEY, replacement_id uuid NOT NULL UNIQUE, reversal_id uuid NOT NULL UNIQUE,
  distributor_id uuid NOT NULL, reason text NOT NULL, carried_payment numeric NOT NULL, request jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(distributor_id,old_sale_id) REFERENCES inventory_documents(distributor_id,id),
  FOREIGN KEY(distributor_id,replacement_id) REFERENCES inventory_documents(distributor_id,id),
  FOREIGN KEY(distributor_id,reversal_id) REFERENCES inventory_documents(distributor_id,id)
);
CREATE TRIGGER sale_revisions_immutable BEFORE UPDATE OR DELETE ON sale_revisions
  FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();

CREATE VIEW sale_fulfillment_status AS
SELECT i.id AS sale_id,i.distributor_id,
  CASE WHEN i.details->>'customerId' IS NULL THEN 'walk_in'
    WHEN f.status IN ('collection','picked_up','delivered') THEN f.status
    WHEN d.sale_id IS NOT NULL THEN 'dispatched'
    ELSE 'pending' END AS status
FROM inventory_documents i LEFT JOIN sale_fulfillment f ON f.sale_id=i.id
LEFT JOIN pos_delivery_dispatches d ON d.sale_id=i.id WHERE i.kind='sale';

CREATE FUNCTION update_sale_fulfillment(tenant_code text,sale uuid,next_status text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE tenant uuid; prior text; due numeric;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT f.status,a.total-a.paid INTO prior,due FROM sale_fulfillment_status f JOIN pos_adjusted_accounts a ON a.id=f.sale_id
    JOIN sale_invoice_numbers n ON n.sale_id=f.sale_id
    WHERE f.distributor_id=tenant AND f.sale_id=sale AND n.archived_at IS NULL AND NOT a.fully_returned
    AND NOT EXISTS(SELECT 1 FROM sale_reversals r WHERE r.sale_id=sale);
  IF NOT FOUND OR prior='walk_in' OR next_status NOT IN ('collection','pending','picked_up','delivered')
  THEN RAISE EXCEPTION 'This sale cannot change shipment status'; END IF;
  IF prior=next_status THEN RETURN; END IF;
  IF (prior='dispatched' AND next_status<>'picked_up') OR prior='delivered' OR (prior='picked_up' AND next_status<>'delivered')
     OR (next_status='delivered' AND prior<>'picked_up') OR (next_status='picked_up' AND (due<>0 OR prior='collection'))
  THEN RAISE EXCEPTION 'That shipment transition is unavailable. Pickups require a fully paid shipment'; END IF;
  INSERT INTO sale_fulfillment(sale_id,distributor_id,status) VALUES(sale,tenant,next_status)
  ON CONFLICT(sale_id) DO UPDATE SET status=excluded.status,updated_at=clock_timestamp();
END;
$$;

CREATE FUNCTION revise_open_sale(tenant_code text,original_id uuid,new_id uuid,credit_id uuid,reason text,expected_balance numeric,changes jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE tenant uuid; original inventory_documents%ROWTYPE; account pos_adjusted_accounts%ROWTYPE;
  prior_number text; quote jsonb; draft jsonb; posted jsonb; carried numeric; paid_row record; shipping text;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT * INTO original FROM inventory_documents WHERE distributor_id=tenant AND id=original_id AND kind='sale';
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale unavailable'; END IF;
  IF EXISTS(SELECT 1 FROM sale_revisions WHERE old_sale_id=original_id AND replacement_id=new_id) THEN
    IF EXISTS(SELECT 1 FROM sale_revisions v WHERE v.old_sale_id=original_id AND v.replacement_id=new_id
        AND v.reversal_id=credit_id AND v.reason=revise_open_sale.reason AND v.request=changes)
    THEN RETURN jsonb_build_object('id',new_id); END IF;
    RAISE EXCEPTION 'This revision was already submitted with different details';
  END IF;
  SELECT * INTO account FROM pos_adjusted_accounts WHERE id=original_id AND distributor_id=tenant;
  SELECT invoice_number INTO prior_number FROM sale_invoice_numbers WHERE sale_id=original_id AND archived_at IS NULL;
  SELECT status INTO shipping FROM sale_fulfillment_status WHERE sale_id=original_id;
  IF prior_number IS NULL OR account.total-account.paid<=0 OR account.total-account.paid IS DISTINCT FROM expected_balance OR account.refunds>0
    OR shipping NOT IN ('collection','pending','walk_in') OR EXISTS(SELECT 1 FROM pos_delivery_dispatches WHERE sale_id=original_id)
    OR EXISTS(SELECT 1 FROM sale_reversals WHERE sale_id=original_id)
  THEN RAISE EXCEPTION 'Only current unpaid sales without returns or dispatch can be revised. Reload the sale'; END IF;
  IF length(btrim(coalesce(reason,'')))<3 THEN RAISE EXCEPTION 'Enter a revision reason'; END IF;
  IF original.currency<>(SELECT currency FROM distributors WHERE id=tenant) THEN RAISE EXCEPTION 'The workspace currency changed. Restore the invoice currency before revising this sale'; END IF;
  carried:=account.paid;
  INSERT INTO inventory_documents(id,distributor_id,kind,warehouse_id,currency,reference,details,result)
  VALUES(credit_id,tenant,'sale_reversal',original.warehouse_id,original.currency,prior_number||'-REV',
    jsonb_build_object('operation','revision','saleId',original_id,'reason',reason),
    jsonb_build_object('net',-(original.result->>'net')::numeric,'cost',-(original.result->>'cost')::numeric,'profit',-(original.result->>'profit')::numeric));
  INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
    SELECT tenant,credit_id,warehouse_id,layer_id,-quantity_delta FROM inventory_ledger WHERE document_id=original_id;
  INSERT INTO sale_reversals(distributor_id,sale_id,document_id,reason,refunded_amount,method)
    VALUES(tenant,original_id,credit_id,reason,carried,NULL);
  draft:=jsonb_build_object('customerId',original.details->>'customerId','warehouseId',original.warehouse_id,
    'items',changes->'items','taxRate',changes->'taxRate','discount',changes->'discount');
  quote:=quote_inventory_sale(tenant,original.warehouse_id,draft);
  IF (quote->>'total')::numeric<carried THEN RAISE EXCEPTION 'The replacement total cannot be lower than the payments already collected'; END IF;
  posted:=post_pos_checkout(tenant_code,new_id,draft||jsonb_build_object('quotedLines',quote->'lines','quotedTotal',quote->>'total',
    'paidAmount','0','payment',coalesce(original.details->>'payment','cash')));
  FOR paid_row IN SELECT method,sum(amount) AS amount FROM pos_sale_payments WHERE sale_id=original_id GROUP BY method LOOP
    INSERT INTO pos_sale_payments(id,distributor_id,sale_id,amount,method) VALUES(gen_random_uuid(),tenant,new_id,paid_row.amount,paid_row.method);
  END LOOP;
  INSERT INTO sale_revisions(old_sale_id,replacement_id,reversal_id,distributor_id,reason,carried_payment,request)
    VALUES(original_id,new_id,credit_id,tenant,reason,carried,changes);
  IF shipping='collection' THEN INSERT INTO sale_fulfillment(sale_id,distributor_id,status) VALUES(new_id,tenant,shipping); END IF;
  RETURN posted;
END;
$$;

CREATE OR REPLACE VIEW inventory_saleable_stock AS
SELECT s.distributor_id, s.warehouse_id, b.medicine_id, sum(s.quantity) AS quantity
FROM inventory_layer_balances s
JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
JOIN warehouses w ON (w.distributor_id,w.id)=(s.distributor_id,s.warehouse_id)
JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
WHERE m.status='active' AND m.archived_at IS NULL AND NOT b.held AND b.expiry_cutoff > now() AND w.active
GROUP BY s.distributor_id,s.warehouse_id,b.medicine_id;

CREATE OR REPLACE VIEW inventory_countable_stock AS
SELECT s.distributor_id,s.warehouse_id,b.medicine_id,sum(s.quantity) AS quantity
FROM inventory_layer_balances s
JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
WHERE NOT b.held AND b.expiry_cutoff > now()
GROUP BY s.distributor_id,s.warehouse_id,b.medicine_id;

CREATE OR REPLACE FUNCTION allocate_inventory_units(tenant uuid, source uuid, doc uuid, medicine uuid, units integer, plain_first boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE layer record; take integer;
BEGIN
    IF coalesce(units,0)<=0 THEN RAISE EXCEPTION 'Enter a positive quantity'; END IF;
    FOR layer IN SELECT l.id,s.quantity FROM inventory_layer_balances s
      JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
      JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
      JOIN inventory_documents r ON (r.distributor_id,r.id)=(l.distributor_id,l.receipt_id)
      WHERE s.distributor_id=tenant AND s.warehouse_id=source AND b.medicine_id=medicine AND s.quantity>0
        AND NOT b.held AND b.expiry_cutoff > now()
      ORDER BY (plain_first AND b.unbatched) DESC,b.expiry_cutoff,r.posted_at,l.id
    LOOP
      take := least(units,layer.quantity);
      INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
      VALUES(tenant,doc,source,layer.id,-take);
      units := units-take;
      IF units=0 THEN RETURN; END IF;
    END LOOP;
    RAISE EXCEPTION 'Not enough available stock for all selected medicines';
END;
$$;

CREATE OR REPLACE FUNCTION quote_inventory_sale_base(tenant uuid, storage uuid, payload jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
    item jsonb;
    layer record;
    remaining integer;
    take integer;
    entries jsonb := '[]'::jsonb;
    net numeric := 0;
    cogs numeric := 0;
    known_cost boolean := true;
    line_net numeric;
    line_discount numeric;
    overall numeric := (payload->>'discount')::numeric;
    tax_rate numeric := (payload->>'taxRate')::numeric;
    tax numeric;
BEGIN
    IF overall IS NULL OR overall NOT BETWEEN 0 AND 100 OR tax_rate IS NULL OR tax_rate NOT BETWEEN 0 AND 100
       OR jsonb_array_length(payload->'items') NOT BETWEEN 1 AND 100
       OR NOT EXISTS (SELECT 1 FROM warehouses WHERE distributor_id=tenant AND id=storage AND active)
       OR (SELECT count(DISTINCT i->>'medicineId') FROM jsonb_array_elements(payload->'items') i) <> jsonb_array_length(payload->'items')
    THEN RAISE EXCEPTION 'Invalid cart or warehouse'; END IF;
    FOR item IN SELECT value FROM jsonb_array_elements(payload->'items') ORDER BY value->>'medicineId' LOOP
        remaining := (item->>'quantity')::integer;
        line_discount := (item->>'discount')::numeric;
        IF remaining IS NULL OR remaining NOT BETWEEN 1 AND 1000000 OR line_discount IS NULL OR line_discount NOT BETWEEN 0 AND 100
        THEN RAISE EXCEPTION 'Invalid cart quantity or discount'; END IF;
        FOR layer IN
            SELECT l.id, l.unit_cost, l.cost_known, CASE WHEN b.unbatched THEN '' ELSE b.lot_number END AS lot_number, m.name, COALESCE(b.selling_price,m.selling_price) AS price, s.quantity
            FROM inventory_layer_balances s JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
            JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
            JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
            JOIN inventory_documents r ON (r.distributor_id,r.id)=(l.distributor_id,l.receipt_id)
            WHERE s.distributor_id=tenant AND s.warehouse_id=storage AND s.quantity>0
              AND m.id=(item->>'medicineId')::uuid AND m.status='active' AND m.archived_at IS NULL
              AND NOT b.held AND b.expiry_cutoff > now()
            ORDER BY b.expiry_cutoff, b.id, r.posted_at, l.id
        LOOP
            take := least(remaining,layer.quantity);
            line_net := round(take*layer.price*(1-line_discount/100)*(1-overall/100),4);
            entries := entries || jsonb_build_array(jsonb_build_object('layerId',layer.id,'name',layer.name,
                'lot',layer.lot_number,'quantity',take,'unitPrice',layer.price::text,'revenue',line_net::text));
            net := net+line_net;
            known_cost := known_cost AND layer.cost_known;
            cogs := cogs+take*layer.unit_cost;
            remaining := remaining-take;
            EXIT WHEN remaining=0;
        END LOOP;
        IF remaining<>0 THEN RAISE EXCEPTION 'Insufficient saleable stock for a cart item'; END IF;
    END LOOP;
    tax := round(net*tax_rate/100,4);
    RETURN jsonb_build_object('lines',entries,'net',net::text,'tax',tax::text,'total',(net+tax)::text,'cost',CASE WHEN known_cost THEN cogs::text END,'profit',CASE WHEN known_cost THEN (net-cogs)::text END);
END;
$$;

CREATE OR REPLACE FUNCTION post_item_refund(tenant_code text, refund uuid, sale uuid, note text, refund_method text, items jsonb)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  tenant uuid; original inventory_documents%ROWTYPE; bill sale_invoice_numbers%ROWTYPE;
  account pos_adjusted_accounts%ROWTYPE; existing pos_item_refunds%ROWTYPE;
  entry jsonb; source record; qty int; returned int; prior_line_net numeric; line_net numeric;
  previous_net numeric; previous_tax numeric; net numeric:=0; tax numeric; payout numeric;
  cost numeric:=0; cost_known boolean:=true; restock boolean;
  snapshot jsonb:='[]'; ref text; sequence bigint; precision_digits int:=2;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT * INTO existing FROM pos_item_refunds WHERE id=refund;
  IF FOUND THEN
    IF existing.distributor_id=tenant AND existing.sale_id=sale AND existing.reason=note
       AND existing.request=jsonb_build_object('items',items,'method',refund_method) THEN RETURN refund; END IF;
    RAISE EXCEPTION 'The refund request ID is already in use';
  END IF;
  SELECT * INTO original FROM inventory_documents WHERE distributor_id=tenant AND id=sale AND kind='sale';
  SELECT * INTO bill FROM sale_invoice_numbers WHERE distributor_id=tenant AND sale_id=sale;
  SELECT * INTO account FROM pos_adjusted_accounts WHERE distributor_id=tenant AND id=sale;
  IF bill.sale_id IS NULL OR bill.archived_at IS NOT NULL OR account.fully_returned
     OR EXISTS(SELECT 1 FROM sale_reversals WHERE sale_id=sale)
  THEN RAISE EXCEPTION 'This sale cannot be refunded'; END IF;
  IF refund_method IS NULL OR refund_method NOT IN ('cash','card','mobile') OR nullif(btrim(note),'') IS NULL
     OR jsonb_typeof(items) IS DISTINCT FROM 'array' OR jsonb_array_length(items) NOT BETWEEN 1 AND 500
     OR (SELECT count(DISTINCT i->>'lineId') FROM jsonb_array_elements(items) i)<>jsonb_array_length(items)
  THEN RAISE EXCEPTION 'Choose unique sale lines, a reason and a refund method'; END IF;

  IF (original.result->>'net')::numeric<>round((original.result->>'net')::numeric,2)
     OR (original.result->>'tax')::numeric<>round((original.result->>'tax')::numeric,2)
  THEN precision_digits:=4; END IF;

  FOR entry IN SELECT value FROM jsonb_array_elements(items) LOOP
    qty := (entry->>'quantity')::int;
    restock := coalesce((entry->>'restock')::boolean,false);
    SELECT g.*, m.name, l.unit_cost, l.cost_known, b.held, b.expiry_cutoff, m.status, m.archived_at AS medicine_archived,
      b.unbatched, w.active, w.archived_at AS warehouse_archived,
      (SELECT e->>'name' FROM jsonb_array_elements(original.result->'lines') e WHERE e->>'layerId'=g.layer_id::text LIMIT 1) AS sold_name
    INTO source FROM inventory_ledger g JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(g.distributor_id,g.layer_id)
    JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
    JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
    JOIN warehouses w ON (w.distributor_id,w.id)=(g.distributor_id,g.warehouse_id)
    WHERE g.document_id=sale AND g.distributor_id=tenant AND g.id=(entry->>'lineId')::bigint AND g.quantity_delta<0;
    IF NOT FOUND OR qty IS NULL OR qty<1 THEN RAISE EXCEPTION 'Choose a valid quantity from this sale'; END IF;
    SELECT coalesce(sum(quantity),0),coalesce(sum(f.net),0) INTO returned,prior_line_net
      FROM pos_item_refund_lines f WHERE original_line=source.id;
    IF qty>-source.quantity_delta-returned THEN RAISE EXCEPTION 'A quantity exceeds the units still eligible for refund'; END IF;
    IF restock AND (NOT source.active OR source.warehouse_archived IS NOT NULL OR source.held OR source.status<>'active'
       OR source.medicine_archived IS NOT NULL OR (NOT source.unbatched AND source.expiry_cutoff<=now()))
    THEN RAISE EXCEPTION 'A selected item cannot return to saleable stock. Clear its restock checkbox'; END IF;
    line_net:=CASE WHEN qty+returned=-source.quantity_delta THEN source.revenue
                   ELSE round(source.revenue*(qty+returned)/(-source.quantity_delta),precision_digits) END-prior_line_net;
    net:=net+line_net;
    IF restock THEN
      cost_known:=cost_known AND source.cost_known;
      cost:=cost+source.unit_cost*qty;
    END IF;
    snapshot:=snapshot||jsonb_build_array(jsonb_build_object('id',source.id,'layer',source.layer_id,'warehouse',source.warehouse_id,
      'name',coalesce(source.sold_name,source.name),'quantity',qty,'net',line_net,'restock',restock));
  END LOOP;

  SELECT coalesce(sum(r.net),0),coalesce(sum(r.tax),0),count(*)+1 INTO previous_net,previous_tax,sequence
    FROM pos_item_refunds r WHERE r.sale_id=sale AND r.distributor_id=tenant;
  tax:=CASE WHEN previous_net+net=(original.result->>'net')::numeric THEN (original.result->>'tax')::numeric
       ELSE round((original.result->>'tax')::numeric*(previous_net+net)/nullif((original.result->>'net')::numeric,0),precision_digits)
       END-previous_tax;
  payout:=greatest(0,net+tax-(account.total-account.paid));
  ref:=bill.invoice_number||'-R'||lpad(sequence::text,greatest(2,length(sequence::text)),'0');

  INSERT INTO inventory_documents(id,distributor_id,kind,warehouse_id,currency,reference,details,result)
  VALUES(refund,tenant,'sale_reversal',original.warehouse_id,original.currency,ref,
    jsonb_build_object('operation','item_refund','saleId',sale,'reason',note),
    jsonb_build_object('net',-net,'cost',CASE WHEN cost_known THEN -cost END,'profit',CASE WHEN cost_known THEN cost-net END));
  INSERT INTO pos_item_refunds VALUES(refund,tenant,sale,ref,note,CASE WHEN payout>0 THEN refund_method END,net,tax,payout,
    jsonb_build_object('items',items,'method',refund_method));
  FOR entry IN SELECT value FROM jsonb_array_elements(snapshot) LOOP
    restock:=(entry->>'restock')::boolean;
    INSERT INTO pos_item_refund_lines VALUES(refund,(entry->>'id')::bigint,entry->>'name',(entry->>'quantity')::int,(entry->>'net')::numeric,restock);
    IF restock THEN
      INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
      VALUES(tenant,refund,(entry->>'warehouse')::uuid,(entry->>'layer')::uuid,(entry->>'quantity')::int);
    END IF;
  END LOOP;
  RETURN refund;
END;
$$;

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
        IF existing.distributor_id<>tenant.id OR existing.kind<>operation OR existing.details<>payload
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
                received AS (SELECT i->>'medicineId' medicine_id, sum((i->>'quantity')::integer) AS quantity
                    FROM inventory_documents d CROSS JOIN LATERAL jsonb_array_elements(d.details->'items') i
                    WHERE d.distributor_id=tenant.id AND d.kind='receipt' AND d.id<>request_id
                       AND d.details->>'orderId'=purchase_order.id::text GROUP BY 1)
                SELECT 1 FROM incoming n LEFT JOIN received r USING(medicine_id)
                LEFT JOIN LATERAL (SELECT (i->>'quantity')::integer AS quantity FROM jsonb_array_elements(purchase_order.items) i
                    WHERE i->>'medicineId'=n.medicine_id) ordered ON true
                WHERE ordered.quantity IS NULL OR n.quantity+coalesce(r.quantity,0)>ordered.quantity
            ) THEN RAISE EXCEPTION 'Receipt exceeds the remaining ordered quantity or includes an unordered medicine'; END IF;
        END IF;
        IF coalesce(btrim(payload->>'reference'),'')='' OR payload->>'mode' NOT IN ('purchase','opening','reconcile') OR jsonb_array_length(payload->'items') NOT BETWEEN 1 AND 100 OR
           (payload->>'mode'='purchase' AND NOT EXISTS(SELECT 1 FROM suppliers WHERE distributor_id=tenant.id AND id=supplier))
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

CREATE OR REPLACE FUNCTION edit_inventory_entity(tenant_code text, entity text, entity_key uuid, payload jsonb) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
    tenant uuid;
    affected uuid;
    inactive boolean;
BEGIN
    SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Distributor unavailable'; END IF;
    IF entity='batch' THEN
        UPDATE inventory_batches SET selling_price=(payload->>'sellingPrice')::numeric, held=(payload->>'held')::boolean,
              notes=payload->>'notes', expires_on=coalesce((payload->>'expiresOn')::date,expires_on),
              expires_time=CASE WHEN payload ? 'expiresTime' THEN (payload->>'expiresTime')::time ELSE expires_time END, updated_at=clock_timestamp()
        WHERE distributor_id=tenant AND id=entity_key AND NOT unbatched AND updated_at=(payload->>'version')::timestamptz RETURNING id INTO affected;
    ELSIF entity='warehouse' THEN
        inactive := NOT (payload->>'active')::boolean;
        IF inactive AND (
            EXISTS(SELECT 1 FROM inventory_layer_balances WHERE distributor_id=tenant AND warehouse_id=entity_key AND quantity>0)
            OR EXISTS(SELECT 1 FROM medicine_warehouse_stock WHERE distributor_id=tenant AND warehouse_id=entity_key AND available_quantity>0)
            OR EXISTS(SELECT 1 FROM inventory_documents d WHERE distributor_id=tenant AND kind='dispatch'
                AND entity_key IN (d.warehouse_id,d.destination_id) AND NOT EXISTS(SELECT 1 FROM inventory_documents r WHERE r.dispatch_id=d.id))
        ) THEN RAISE EXCEPTION 'Warehouse has stock or transfers in transit'; END IF;
        IF payload->>'version' IS NULL THEN
            INSERT INTO warehouses(id,distributor_id,code,name,location,active)
                VALUES(entity_key,tenant,payload->>'code',payload->>'name',payload->>'location',NOT inactive) RETURNING id INTO affected;
        ELSE
            UPDATE warehouses SET name=payload->>'name',location=payload->>'location',active=NOT inactive
                WHERE distributor_id=tenant AND id=entity_key AND md5(to_jsonb(warehouses)::text)=payload->>'version' RETURNING id INTO affected;
        END IF;
    ELSIF entity IN ('order', 'group', 'template') THEN
        RETURN save_inventory_group(tenant, entity, entity_key, payload);
    END IF;
    IF affected IS NULL THEN RAISE EXCEPTION 'The record changed or is unavailable. Reload before editing'; END IF;
    RETURN affected;
END;
$$;

CREATE OR REPLACE VIEW customer_account_entries AS
WITH sales AS (
  SELECT i.id,i.distributor_id,c.id AS customer_id,i.currency,i.posted_at,i.result,
         coalesce(n.invoice_number,nullif(i.reference,''),left(i.id::text,8)) AS reference,i.details
  FROM inventory_documents i JOIN pos_customers c ON c.distributor_id=i.distributor_id AND c.id::text=i.details->>'customerId'
  LEFT JOIN sale_invoice_numbers n ON n.sale_id=i.id WHERE i.kind='sale'
)
SELECT id::text||':invoice' AS entry_id,id AS sale_id,distributor_id,customer_id,currency,posted_at,reference,'Invoice'::text AS kind,
       (result->>'total')::numeric AS debit,0::numeric AS credit, NULL::text AS method,0 AS sequence
FROM sales
UNION ALL
SELECT p.id::text||':payment',s.id,s.distributor_id,s.customer_id,s.currency,p.posted_at,s.reference,CASE WHEN exists(SELECT 1 FROM sale_revisions v WHERE v.replacement_id=s.id) AND p.posted_at<=(SELECT created_at FROM sale_revisions v WHERE v.replacement_id=s.id) THEN 'Payment transferred in' ELSE 'Payment' END,0,p.amount,p.method,1
FROM sales s JOIN pos_sale_payments p ON p.sale_id=s.id AND p.distributor_id=s.distributor_id
UNION ALL
SELECT s.id::text||':legacy-payment',s.id,s.distributor_id,s.customer_id,s.currency,s.posted_at,s.reference,'Payment',0,
  (s.result->>'total')::numeric,s.details->>'payment',1 FROM sales s WHERE NOT s.details ? 'paidAmount' AND (s.result->>'total')::numeric>0
UNION ALL
SELECT r.id::text||':credit',s.id,s.distributor_id,s.customer_id,s.currency,i.posted_at,r.reference,'Credit note',0,r.net+r.tax,NULL,2
FROM sales s JOIN pos_item_refunds r ON r.sale_id=s.id JOIN inventory_documents i ON i.id=r.id
UNION ALL
SELECT r.id::text||':payout',s.id,s.distributor_id,s.customer_id,s.currency,i.posted_at,r.reference,'Refund payout',r.payout,0,r.method,3
FROM sales s JOIN pos_item_refunds r ON r.sale_id=s.id JOIN inventory_documents i ON i.id=r.id WHERE r.payout>0
UNION ALL
SELECT r.document_id::text||':credit',s.id,s.distributor_id,s.customer_id,s.currency,i.posted_at,s.reference,CASE WHEN i.details->>'operation'='revision' THEN 'Invoice revision' ELSE 'Reversal' END,0,(s.result->>'total')::numeric,NULL,2
FROM sales s JOIN sale_reversals r ON r.sale_id=s.id JOIN inventory_documents i ON i.id=r.document_id
UNION ALL
SELECT r.document_id::text||':payout',s.id,s.distributor_id,s.customer_id,s.currency,i.posted_at,s.reference,CASE WHEN i.details->>'operation'='revision' THEN 'Payment transferred out' ELSE 'Refund payout' END,
  r.refunded_amount,0,r.method,3
FROM sales s JOIN sale_reversals r ON r.sale_id=s.id JOIN inventory_documents i ON i.id=r.document_id WHERE r.refunded_amount>0;

CREATE OR REPLACE FUNCTION capture_customer_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND to_jsonb(OLD)=to_jsonb(NEW) THEN RETURN NEW; END IF;
  INSERT INTO pos_customer_history(distributor_id,customer_id,previous,current)
  VALUES(NEW.distributor_id,NEW.id,CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD)-'avatar' END,to_jsonb(NEW)-'avatar');
  RETURN NEW;
END;
$$;

CREATE VIEW detailed_sales_report AS
SELECT e.*,w.code AS warehouse_code,coalesce(nullif(original.details->>'customer',''),'Walk-in customer') AS customer_name,
  CASE WHEN rf.id IS NOT NULL THEN 'Refund' WHEN rr.reversal_id IS NOT NULL THEN 'Invoice revision'
    WHEN i.details->>'operation'='refund' THEN 'Refund' WHEN legacy.document_id IS NOT NULL THEN 'Reversal' ELSE 'Sale' END AS event_type,
  coalesce(rf.reason,legacy.reason,'') AS reason,coalesce(f.status,'walk_in') AS shipment,
  coalesce(original.id,e.document_id) AS sale_id,rf.id AS refund_id,
  coalesce((i.result->>'tax')::numeric,
    -rf.tax,CASE WHEN legacy.document_id IS NOT NULL THEN -(original.result->>'tax')::numeric END,0) AS tax,
  (i.result->>'cost')::numeric AS cost
FROM operations_report_entries e JOIN inventory_documents i ON i.id=e.document_id
JOIN warehouses w ON w.id=i.warehouse_id
LEFT JOIN pos_item_refunds rf ON rf.id=i.id
LEFT JOIN sale_reversals legacy ON legacy.document_id=i.id
LEFT JOIN sale_revisions rr ON rr.reversal_id=i.id
LEFT JOIN inventory_documents original ON original.id=coalesce(rf.sale_id,legacy.sale_id,i.id)
LEFT JOIN sale_fulfillment_status f ON f.sale_id=original.id
WHERE e.report='sales';

COMMIT;
