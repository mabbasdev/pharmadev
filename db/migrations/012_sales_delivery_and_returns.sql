BEGIN;

ALTER TABLE pos_customers ADD COLUMN delivery_address text NOT NULL DEFAULT '',
  ADD COLUMN delivery_lat numeric(9,6), ADD COLUMN delivery_lng numeric(9,6),
  ADD CONSTRAINT delivery_coordinates CHECK ((delivery_lat IS NULL)=(delivery_lng IS NULL)
    AND (delivery_lat IS NULL OR (delivery_lat BETWEEN -90 AND 90 AND delivery_lng BETWEEN -180 AND 180)));

CREATE TABLE pos_customer_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  distributor_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  previous jsonb,
  current jsonb NOT NULL,
  FOREIGN KEY(distributor_id,customer_id) REFERENCES pos_customers(distributor_id,id)
);
CREATE INDEX pos_customer_history_customer ON pos_customer_history(distributor_id,customer_id,id DESC);
CREATE TRIGGER pos_customer_history_immutable BEFORE UPDATE OR DELETE ON pos_customer_history
  FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();
INSERT INTO pos_customer_history(distributor_id,customer_id,current)
SELECT distributor_id,id,to_jsonb(c) FROM pos_customers c;
CREATE FUNCTION capture_customer_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND to_jsonb(OLD)=to_jsonb(NEW) THEN RETURN NEW; END IF;
  INSERT INTO pos_customer_history(distributor_id,customer_id,previous,current)
  VALUES(NEW.distributor_id,NEW.id,CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) END,to_jsonb(NEW));
  RETURN NEW;
END;
$$;
CREATE TRIGGER pos_customer_capture AFTER INSERT OR UPDATE ON pos_customers
  FOR EACH ROW EXECUTE FUNCTION capture_customer_change();

ALTER TABLE sale_invoice_numbers ADD COLUMN delivery_snapshot jsonb, ADD COLUMN archive_reason text;
CREATE FUNCTION snapshot_sale_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT jsonb_build_object('address',c.delivery_address,'lat',c.delivery_lat,'lng',c.delivery_lng)
  INTO NEW.delivery_snapshot FROM inventory_documents i JOIN pos_customers c
    ON c.distributor_id=i.distributor_id AND c.id::text=i.details->>'customerId'
  WHERE i.id=NEW.sale_id AND i.distributor_id=NEW.distributor_id
    AND (c.delivery_lat IS NOT NULL OR c.delivery_address<>'');
  RETURN NEW;
END;
$$;
CREATE TRIGGER sale_delivery_snapshot BEFORE INSERT ON sale_invoice_numbers
  FOR EACH ROW EXECUTE FUNCTION snapshot_sale_delivery();

CREATE TABLE pos_item_refunds (
  id uuid PRIMARY KEY,
  distributor_id uuid NOT NULL,
  sale_id uuid NOT NULL,
  reference text NOT NULL,
  reason text NOT NULL,
  method text CHECK (method IN ('cash','card','mobile')),
  net numeric NOT NULL CHECK(net>=0),
  tax numeric NOT NULL CHECK(tax>=0),
  payout numeric NOT NULL CHECK(payout>=0),
  request jsonb NOT NULL,
  UNIQUE(distributor_id,id),
  UNIQUE(distributor_id,reference),
  FOREIGN KEY(distributor_id,id) REFERENCES inventory_documents(distributor_id,id),
  FOREIGN KEY(distributor_id,sale_id) REFERENCES inventory_documents(distributor_id,id)
);
CREATE INDEX pos_item_refunds_sale ON pos_item_refunds(distributor_id,sale_id);
CREATE TABLE pos_item_refund_lines (
  refund_id uuid NOT NULL REFERENCES pos_item_refunds(id),
  original_line bigint NOT NULL REFERENCES inventory_ledger(id),
  name text NOT NULL,
  quantity int NOT NULL CHECK(quantity>0),
  net numeric NOT NULL CHECK(net>=0),
  restocked boolean NOT NULL,
  PRIMARY KEY(refund_id,original_line)
);
CREATE INDEX pos_item_refund_original_line ON pos_item_refund_lines(original_line);
CREATE TRIGGER pos_item_refunds_immutable BEFORE UPDATE OR DELETE ON pos_item_refunds
  FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();
CREATE TRIGGER pos_item_refund_lines_immutable BEFORE UPDATE OR DELETE ON pos_item_refund_lines
  FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();

CREATE VIEW pos_item_refund_totals AS
SELECT sale_id,distributor_id,sum(net) AS net,sum(tax) AS tax,sum(payout) AS payout,count(*) AS refunds
FROM pos_item_refunds GROUP BY distributor_id,sale_id;

CREATE VIEW pos_adjusted_accounts AS
SELECT a.id,a.distributor_id,a.total-coalesce(r.net+r.tax,0) AS total,
       a.paid-coalesce(r.payout,0) AS paid,coalesce(r.payout,0) AS refunded,
       coalesce(r.refunds,0) AS refunds,
       r.refunds IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM inventory_ledger l WHERE l.document_id=a.id AND l.quantity_delta<0
           AND -l.quantity_delta>(SELECT coalesce(sum(f.quantity),0) FROM pos_item_refund_lines f WHERE f.original_line=l.id)
       ) AS fully_returned
FROM pos_sale_accounts a LEFT JOIN pos_item_refund_totals r ON r.sale_id=a.id AND r.distributor_id=a.distributor_id;

CREATE FUNCTION post_item_refund(tenant_code text, refund uuid, sale uuid, note text, refund_method text, items jsonb)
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
    SELECT g.*, m.name, l.unit_cost, l.cost_known, b.held, b.expires_on, m.status, m.archived_at AS medicine_archived,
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
       OR source.medicine_archived IS NOT NULL OR (NOT source.unbatched AND source.expires_on<(now() AT TIME ZONE 'Asia/Karachi')::date))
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

ALTER FUNCTION record_pos_payment(text,uuid,uuid,numeric,text,uuid) RENAME TO record_pos_payment_before_returns;
CREATE FUNCTION record_pos_payment(tenant_code text, request_id uuid, sale uuid, amount numeric, method text, customer uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE tenant uuid; due numeric;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  IF EXISTS(SELECT 1 FROM sale_reversals WHERE sale_id=sale AND distributor_id=tenant)
  THEN RAISE EXCEPTION 'This sale has been reversed'; END IF;
  IF NOT EXISTS(SELECT 1 FROM pos_sale_payments WHERE id=request_id AND distributor_id=tenant) THEN
    SELECT total-paid INTO due FROM pos_adjusted_accounts WHERE id=sale AND distributor_id=tenant AND NOT fully_returned;
    IF due IS NULL OR amount>due OR (amount<>round(amount,2) AND amount<>due)
    THEN RAISE EXCEPTION 'Payment exceeds the current balance or precision'; END IF;
    IF amount<>round(amount,2) THEN
      RETURN record_pos_payment_base(tenant_code,request_id,sale,amount,method,customer);
    END IF;
  END IF;
  RETURN record_pos_payment_before_returns(tenant_code,request_id,sale,amount,method,customer);
END;
$$;

ALTER FUNCTION manage_pos_sale(text,uuid,uuid,text,text,text,boolean) RENAME TO manage_pos_sale_before_returns;
CREATE FUNCTION manage_pos_sale(tenant_code text, request_id uuid, sale uuid, operation text, explanation text, refund_method text, restock boolean)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE tenant uuid; account pos_adjusted_accounts%ROWTYPE; archived_id uuid;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT * INTO account FROM pos_adjusted_accounts WHERE id=sale AND distributor_id=tenant;
  IF operation<>'delete' THEN RAISE EXCEPTION 'Choose the items to refund'; END IF;
  IF account.fully_returned THEN
    IF nullif(btrim(explanation),'') IS NULL THEN RAISE EXCEPTION 'Enter a reason'; END IF;
    UPDATE sale_invoice_numbers SET archived_at=coalesce(archived_at,clock_timestamp()),archive_reason=coalesce(archive_reason,explanation)
      WHERE distributor_id=tenant AND sale_id=sale;
    RETURN sale;
  END IF;
  IF account.refunds>0 THEN RAISE EXCEPTION 'Refund or cancel all remaining items before archiving this sale'; END IF;
  archived_id:=manage_pos_sale_before_returns(tenant_code,request_id,sale,operation,explanation,refund_method,restock);
  UPDATE sale_invoice_numbers SET archive_reason=coalesce(archive_reason,explanation)
    WHERE distributor_id=tenant AND sale_id=archived_id AND archived_at IS NOT NULL;
  RETURN archived_id;
END;
$$;

CREATE TABLE pos_delivery_dispatches (
  sale_id uuid PRIMARY KEY,
  distributor_id uuid NOT NULL,
  destination jsonb NOT NULL,
  dispatched_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(distributor_id,sale_id) REFERENCES inventory_documents(distributor_id,id)
);
CREATE TRIGGER pos_delivery_dispatch_immutable BEFORE UPDATE OR DELETE ON pos_delivery_dispatches
  FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();

CREATE FUNCTION dispatch_pos_sale(tenant_code text, sale uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE tenant uuid; destination jsonb;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT coalesce(n.delivery_snapshot,
    CASE WHEN c.delivery_lat IS NOT NULL OR c.delivery_address<>'' THEN
      jsonb_build_object('address',c.delivery_address,'lat',c.delivery_lat,'lng',c.delivery_lng) END)
  INTO destination FROM sale_invoice_numbers n JOIN pos_adjusted_accounts a ON a.id=n.sale_id
  JOIN inventory_documents i ON i.id=n.sale_id
  LEFT JOIN pos_customers c ON c.distributor_id=tenant AND c.id::text=i.details->>'customerId'
  WHERE n.sale_id=sale AND n.distributor_id=tenant AND n.archived_at IS NULL AND NOT a.fully_returned AND a.paid=a.total
    AND NOT EXISTS(SELECT 1 FROM sale_reversals WHERE sale_id=sale);
  IF NOT FOUND THEN RAISE EXCEPTION 'Dispatch requires an active, fully paid sale'; END IF;
  IF destination IS NULL THEN RAISE EXCEPTION 'Save the customer delivery location before dispatching'; END IF;
  INSERT INTO pos_delivery_dispatches VALUES(sale,tenant,destination,clock_timestamp()) ON CONFLICT(sale_id) DO NOTHING;
  SELECT d.destination INTO destination FROM pos_delivery_dispatches d WHERE d.sale_id=sale AND d.distributor_id=tenant;
  RETURN destination;
END;
$$;

CREATE OR REPLACE FUNCTION post_pos_checkout(tenant_code text, request_id uuid, payload jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
    tenant uuid;
    output jsonb;
    period_key text;
    next_number bigint;
    invoice text;
    appearance_snapshot jsonb;
    allocation jsonb;
    previous record;
    applied numeric;
BEGIN
    SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
    SELECT i.invoice_number INTO invoice FROM sale_invoice_numbers i WHERE i.distributor_id=tenant AND i.sale_id=request_id;
    IF invoice IS NOT NULL THEN
        RETURN post_pos_checkout_base(tenant_code,request_id,payload)||jsonb_build_object('invoice',invoice);
    END IF;
    IF (payload->>'paidAmount')::numeric <> round((payload->>'paidAmount')::numeric,2)
    THEN RAISE EXCEPTION 'Enter the amount received to two decimal places'; END IF;
    FOR allocation IN SELECT value FROM jsonb_array_elements(coalesce(payload->'previousPayments','[]'::jsonb)) LOOP
        SELECT i.currency, i.details->>'customerId' AS customer_id, a.total-a.paid AS balance
        INTO previous FROM pos_adjusted_accounts a JOIN inventory_documents i ON i.id=a.id
        WHERE a.id=(allocation->>'saleId')::uuid AND a.distributor_id=tenant;
        applied := (allocation->>'amount')::numeric;
        IF NOT FOUND OR previous.customer_id IS NULL OR previous.customer_id IS DISTINCT FROM payload->>'customerId'
           OR previous.currency IS DISTINCT FROM (SELECT currency FROM distributors WHERE id=tenant)
           OR applied IS NULL OR applied<=0 OR applied IS DISTINCT FROM previous.balance
        THEN RAISE EXCEPTION 'An earlier invoice balance changed. Refresh before recording payment'; END IF;
        PERFORM record_pos_payment(tenant_code,gen_random_uuid(),(allocation->>'saleId')::uuid,applied,
                                   payload->>'payment',previous.customer_id::uuid);
    END LOOP;
    output := post_pos_checkout_base(tenant_code,request_id,payload);
    SELECT to_char(posted_at AT TIME ZONE 'Asia/Karachi','YYMM') INTO period_key FROM inventory_documents WHERE id=request_id;
    SELECT coalesce(max(ordinal),0)+1 INTO next_number FROM sale_invoice_numbers WHERE distributor_id=tenant AND period=period_key;
    SELECT appearance INTO appearance_snapshot FROM invoice_settings WHERE distributor_id=tenant;
    invoice := 'PH'||period_key||'-'||lpad(next_number::text,greatest(4,length(next_number::text)),'0');
    INSERT INTO sale_invoice_numbers(distributor_id,sale_id,period,ordinal,invoice_number,appearance)
    VALUES(tenant,request_id,period_key,next_number,invoice,coalesce(appearance_snapshot,'{}'::jsonb));
    RETURN output||jsonb_build_object('invoice',invoice);
END;
$$;

COMMIT;
