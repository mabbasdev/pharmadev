BEGIN;

ALTER TABLE expiry_notification_settings DROP CONSTRAINT expiry_notification_settings_repeat_minutes_check;
ALTER TABLE expiry_notification_settings ADD CHECK (repeat_minutes BETWEEN 1 AND 10080);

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
    override_price numeric;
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
        IF item ? 'unitPrice' AND (item->>'unitPrice' IS NULL OR item->>'unitPrice' !~ '^[0-9]{1,10}([.][0-9]{1,4})?$') THEN
            RAISE EXCEPTION 'Enter a valid unit selling price';
        END IF;
        override_price := (item->>'unitPrice')::numeric;
        IF coalesce((item->>'rememberPrice')::boolean,false) AND override_price IS NULL THEN
            RAISE EXCEPTION 'Enter a selling price before saving it for future sales';
        END IF;
        FOR layer IN
            SELECT l.id, l.unit_cost, l.cost_known, CASE WHEN b.unbatched THEN '' ELSE b.lot_number END AS lot_number, m.name, COALESCE(override_price,b.selling_price,m.selling_price) AS price, s.quantity
            FROM inventory_layer_balances s JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
            JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
            JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
            JOIN inventory_cost_layers root ON (root.distributor_id,root.id)=(l.distributor_id,coalesce(l.source_layer_id,l.id))
            JOIN inventory_documents r ON (r.distributor_id,r.id)=(root.distributor_id,root.receipt_id)
            WHERE s.distributor_id=tenant AND s.warehouse_id=storage AND s.quantity>0
              AND m.id=(item->>'medicineId')::uuid AND m.status='active' AND m.archived_at IS NULL
              AND NOT b.held AND b.expiry_cutoff > now()
            ORDER BY b.expiry_cutoff, b.id, r.posted_at, root.id, l.id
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
    -- Persist only against the allocations accepted by checkout, in the same transaction.
    WITH saved_prices AS (
      SELECT DISTINCT l.batch_id,b.medicine_id,b.unbatched,(item->>'unitPrice')::numeric AS price
      FROM jsonb_array_elements(payload->'items') item
      JOIN inventory_batches b ON b.distributor_id=tenant AND b.medicine_id=(item->>'medicineId')::uuid
      JOIN inventory_cost_layers l ON l.distributor_id=tenant AND l.batch_id=b.id
      JOIN inventory_ledger g ON g.distributor_id=tenant AND g.document_id=request_id AND g.layer_id=l.id
      WHERE coalesce((item->>'rememberPrice')::boolean,false)
    ), updated_catalog AS (
      UPDATE medicines m SET selling_price=p.price,updated_at=clock_timestamp()
      FROM saved_prices p WHERE p.unbatched AND m.distributor_id=tenant AND m.id=p.medicine_id
        AND m.selling_price IS DISTINCT FROM p.price
    )
    UPDATE inventory_batches b SET selling_price=p.price,updated_at=clock_timestamp()
    FROM saved_prices p WHERE NOT p.unbatched AND b.distributor_id=tenant AND b.id=p.batch_id
      AND b.selling_price IS DISTINCT FROM p.price;
    SELECT to_char(posted_at AT TIME ZONE 'Asia/Karachi','YYMM') INTO period_key FROM inventory_documents WHERE id=request_id;
    SELECT coalesce(max(ordinal),0)+1 INTO next_number FROM sale_invoice_numbers WHERE distributor_id=tenant AND period=period_key;
    SELECT appearance INTO appearance_snapshot FROM invoice_settings WHERE distributor_id=tenant;
    invoice := 'PH'||period_key||'-'||lpad(next_number::text,greatest(4,length(next_number::text)),'0');
    INSERT INTO sale_invoice_numbers(distributor_id,sale_id,period,ordinal,invoice_number,appearance)
    VALUES(tenant,request_id,period_key,next_number,invoice,coalesce(appearance_snapshot,'{}'::jsonb));
    RETURN output||jsonb_build_object('invoice',invoice);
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
        IF nullif(btrim(payload->>'lotNumber'),'') IS NULL AND payload ? 'lotNumber' THEN
            RAISE EXCEPTION 'Enter a lot number';
        END IF;
        UPDATE inventory_batches SET lot_number=coalesce(btrim(payload->>'lotNumber'),lot_number), selling_price=(payload->>'sellingPrice')::numeric, held=(payload->>'held')::boolean,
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

CREATE OR REPLACE FUNCTION assign_stock_expiry(tenant_code text,request_id uuid,warehouse uuid,lines jsonb)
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
    IF expiry_date < (statement_timestamp() AT TIME ZONE 'Asia/Karachi')::date THEN
      RAISE EXCEPTION 'Expiry date cannot be before today (PKT)';
    END IF;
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

CREATE FUNCTION validate_lot_expiry_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW.unbatched AND (NEW.expires_on,NEW.expires_time) IS DISTINCT FROM (OLD.expires_on,OLD.expires_time)
    AND NEW.expires_on < (statement_timestamp() AT TIME ZONE 'Asia/Karachi')::date THEN
    RAISE EXCEPTION 'Expiry date cannot be before today (PKT)';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER lot_expiry_edit_date BEFORE UPDATE OF expires_on,expires_time ON inventory_batches
  FOR EACH ROW EXECUTE FUNCTION validate_lot_expiry_edit();

CREATE FUNCTION reassign_category_medicines(tenant_code text,source_id uuid,target_id uuid,expected_ids uuid[])
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE tenant uuid; current_ids uuid[];
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  IF source_id=target_id OR (SELECT count(*) FROM medicine_categories
      WHERE distributor_id=tenant AND id IN (source_id,target_id))<>2 THEN
    RAISE EXCEPTION 'Choose a different category in this workspace';
  END IF;
  -- Follow the catalog writer's medicine-then-category lock order.
  PERFORM 1 FROM medicines WHERE distributor_id=tenant AND category_id=source_id ORDER BY id FOR UPDATE;
  PERFORM 1 FROM medicine_categories WHERE distributor_id=tenant AND id IN (source_id,target_id)
    ORDER BY id FOR UPDATE;
  SELECT array_agg(id ORDER BY id) INTO current_ids
    FROM medicines WHERE distributor_id=tenant AND category_id=source_id;
  IF current_ids IS NULL OR current_ids IS DISTINCT FROM
      ARRAY(SELECT id FROM unnest(expected_ids) AS expected(id) ORDER BY id) THEN
    RAISE EXCEPTION 'The medicines in this category changed. Reload before moving them';
  END IF;
  UPDATE medicines SET category_id=target_id,updated_at=clock_timestamp()
    WHERE distributor_id=tenant AND category_id=source_id;
  RETURN cardinality(current_ids);
END $$;

CREATE FUNCTION restore_purchase_order(tenant_code text,target uuid,version timestamptz)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE tenant uuid; restored inventory_order_drafts%ROWTYPE; restored_items jsonb;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT * INTO restored FROM inventory_order_drafts WHERE distributor_id=tenant AND id=target;
  IF NOT FOUND OR restored.closed_at IS NULL OR restored.updated_at IS DISTINCT FROM version THEN
    RAISE EXCEPTION 'This closed order changed. Reload before restoring';
  END IF;
  restored_items:=restored.items;
  IF restored_items='[]'::jsonb THEN
    SELECT h.snapshot->'items' INTO restored_items FROM purchase_order_history h
      WHERE h.distributor_id=tenant AND h.order_id=target AND jsonb_typeof(h.snapshot->'items')='array'
        AND h.snapshot->'items'<>'[]'::jsonb ORDER BY h.id DESC LIMIT 1;
    IF restored_items IS NULL THEN RAISE EXCEPTION 'No previous order lines are available to restore'; END IF;
  END IF;
  UPDATE inventory_order_drafts SET items=restored_items,closed_at=NULL,close_action=NULL,updated_at=clock_timestamp()
    WHERE distributor_id=tenant AND id=target RETURNING * INTO restored;
  INSERT INTO purchase_order_history(distributor_id,order_id,action,snapshot)
    VALUES(tenant,target,'Restored',to_jsonb(restored));
END $$;

ALTER TABLE inventory_documents DROP CONSTRAINT inventory_documents_kind_check;
ALTER TABLE inventory_documents ADD CHECK (kind IN (
  'receipt','adjustment','dispatch','transfer_receipt','transfer_return','sale','stock_count',
  'sale_reversal','purchase_return','expiry_assignment','lot_movement'
));

CREATE FUNCTION lot_inventory_version(tenant uuid, lot uuid) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT md5(coalesce(string_agg(s.warehouse_id::text||':'||s.layer_id::text||':'||s.quantity::text, ','
    ORDER BY s.warehouse_id,s.layer_id),''))
  FROM inventory_layer_balances s JOIN inventory_cost_layers l
    ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
  WHERE s.distributor_id=tenant AND l.batch_id=lot AND s.quantity>0
$$;

CREATE FUNCTION apply_lot_changes(tenant_code text,operation text,targets jsonb,payload jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE tenant distributors%ROWTYPE; source inventory_batches%ROWTYPE; destination_lot inventory_batches%ROWTYPE;
  entry jsonb; stock record; document uuid; layer_key uuid; warehouse_key uuid; previous_warehouse uuid;
  choice text:=payload->>'expiryChoice'; destination_warehouse uuid:=(payload->>'warehouseId')::uuid;
  destination_batch uuid:=(payload->>'lotId')::uuid; day_pakistan date:=(statement_timestamp() AT TIME ZONE 'Asia/Karachi')::date;
  new_date date:=(payload->>'expiresOn')::date; new_time time:=(payload->>'expiresTime')::time;
BEGIN
  SELECT * INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  IF tenant.id IS NULL OR operation IS NULL OR operation NOT IN ('expiry','warehouse','merge')
     OR coalesce(jsonb_array_length(targets),0) NOT BETWEEN 1 AND 100
     OR (SELECT count(DISTINCT item->>'id') FROM jsonb_array_elements(targets) item)<>jsonb_array_length(targets) THEN
    RAISE EXCEPTION 'Select 1 to 100 different lots';
  END IF;
  IF operation='expiry' AND (new_date IS NULL OR new_date<day_pakistan) THEN
    RAISE EXCEPTION 'Expiry date cannot be before today (PKT)';
  ELSIF operation='warehouse' AND NOT EXISTS (
    SELECT 1 FROM warehouses WHERE distributor_id=tenant.id AND id=destination_warehouse AND active AND archived_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Choose an active destination warehouse';
  ELSIF operation='merge' THEN
    SELECT * INTO destination_lot FROM inventory_batches WHERE distributor_id=tenant.id AND id=destination_batch AND NOT unbatched;
    IF NOT FOUND OR destination_lot.updated_at IS DISTINCT FROM (payload->>'lotVersion')::timestamptz
      OR EXISTS(SELECT 1 FROM jsonb_array_elements(targets) item WHERE item->>'id'=destination_batch::text) THEN
      RAISE EXCEPTION 'Choose a different destination lot and review its current expiry';
    END IF;
    IF destination_lot.expires_on<day_pakistan THEN RAISE EXCEPTION 'Choose a destination lot with a current expiry date'; END IF;
  END IF;
  FOR entry IN SELECT value FROM jsonb_array_elements(targets) LOOP
    SELECT * INTO source FROM inventory_batches WHERE distributor_id=tenant.id AND id=(entry->>'id')::uuid AND NOT unbatched;
    IF NOT FOUND OR source.updated_at IS DISTINCT FROM (entry->>'version')::timestamptz
       OR (operation<>'expiry' AND lot_inventory_version(tenant.id,source.id) IS DISTINCT FROM entry->>'stockVersion') THEN
      RAISE EXCEPTION 'A selected lot or its stock changed. Reload before continuing';
    END IF;
    IF EXISTS (
      SELECT 1 FROM inventory_documents d JOIN inventory_ledger g ON (g.distributor_id,g.document_id)=(d.distributor_id,d.id)
      JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(g.distributor_id,g.layer_id)
      WHERE d.distributor_id=tenant.id AND d.kind='dispatch' AND l.batch_id=source.id
        AND NOT EXISTS (SELECT 1 FROM inventory_documents received WHERE received.dispatch_id=d.id)
    ) THEN RAISE EXCEPTION 'Finish or return the in-transit shipment before changing this lot'; END IF;
    IF operation='expiry' THEN
      UPDATE inventory_batches SET expires_on=new_date,expires_time=new_time,updated_at=clock_timestamp() WHERE id=source.id;
      CONTINUE;
    END IF;
    IF operation='merge' THEN
      IF source.medicine_id<>destination_lot.medicine_id OR source.held<>destination_lot.held THEN
        RAISE EXCEPTION 'Merge lots for the same medicine with the same hold status';
      END IF;
      IF (source.expires_on,source.expires_time) IS DISTINCT FROM (destination_lot.expires_on,destination_lot.expires_time)
          AND (choice IS DISTINCT FROM 'destination' OR destination_lot.expiry_cutoff>source.expiry_cutoff) THEN
        RAISE EXCEPTION 'Confirm the destination expiry. To avoid extending stock expiry, choose a lot with an equal or earlier expiry';
      END IF;
    END IF;
    previous_warehouse:=NULL;
    FOR stock IN SELECT s.warehouse_id,s.quantity,l.* FROM inventory_layer_balances s
      JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
      WHERE s.distributor_id=tenant.id AND l.batch_id=source.id AND s.quantity>0
        AND (operation='merge' OR s.warehouse_id<>destination_warehouse)
      ORDER BY s.warehouse_id,l.id
    LOOP
      warehouse_key:=CASE WHEN operation='warehouse' THEN destination_warehouse ELSE stock.warehouse_id END;
      IF previous_warehouse IS DISTINCT FROM stock.warehouse_id THEN
        document:=gen_random_uuid();
        INSERT INTO inventory_documents(id,distributor_id,kind,warehouse_id,destination_id,currency,reference,details)
          VALUES(document,tenant.id,'lot_movement',stock.warehouse_id,warehouse_key,tenant.currency,
            'LOT-'||upper(left(document::text,12)),
            jsonb_build_object('operation',operation,'sourceLot',source.id,'destinationLot',coalesce(destination_batch,source.id)));
        previous_warehouse:=stock.warehouse_id;
      END IF;
      layer_key:=stock.id;
      IF operation='merge' THEN
        INSERT INTO inventory_cost_layers(distributor_id,batch_id,receipt_id,quantity_received,unit_cost,cost_known,source_layer_id)
          VALUES(tenant.id,destination_lot.id,document,stock.quantity,stock.unit_cost,stock.cost_known,coalesce(stock.source_layer_id,stock.id))
          RETURNING id INTO layer_key;
      END IF;
      INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
        VALUES(tenant.id,document,stock.warehouse_id,stock.id,-stock.quantity),
              (tenant.id,document,warehouse_key,layer_key,stock.quantity);
    END LOOP;
    IF previous_warehouse IS NULL THEN RAISE EXCEPTION 'A selected lot has no stock to move to that destination'; END IF;
    UPDATE inventory_batches SET updated_at=clock_timestamp() WHERE id=source.id;
  END LOOP;
  IF operation='merge' THEN UPDATE inventory_batches SET updated_at=clock_timestamp() WHERE id=destination_lot.id; END IF;
END $$;

-- Sales use the immutable cost and quantity of every allocated lot layer.
CREATE OR REPLACE VIEW detailed_sales_report AS
SELECT e.*,w.code AS warehouse_code,coalesce(nullif(original.details->>'customer',''),'Walk-in customer') AS customer_name,
  CASE WHEN rf.id IS NOT NULL THEN 'Refund' WHEN rr.reversal_id IS NOT NULL THEN 'Invoice revision'
    WHEN i.details->>'operation'='refund' THEN 'Refund' WHEN legacy.document_id IS NOT NULL THEN 'Reversal' ELSE 'Sale' END AS event_type,
  coalesce(rf.reason,legacy.reason,'') AS reason,coalesce(f.status,'walk_in') AS shipment,
  coalesce(original.id,e.document_id) AS sale_id,rf.id AS refund_id,
  coalesce((i.result->>'tax')::numeric,
    -rf.tax,CASE WHEN legacy.document_id IS NOT NULL THEN -(original.result->>'tax')::numeric END,0) AS tax,
  CASE WHEN sold.layers>0 THEN sold.cost ELSE (i.result->>'cost')::numeric END AS cost
FROM operations_report_entries e JOIN inventory_documents i ON i.id=e.document_id
JOIN warehouses w ON w.id=i.warehouse_id
LEFT JOIN pos_item_refunds rf ON rf.id=i.id
LEFT JOIN sale_reversals legacy ON legacy.document_id=i.id
LEFT JOIN sale_revisions rr ON rr.reversal_id=i.id
LEFT JOIN inventory_documents original ON original.id=coalesce(rf.sale_id,legacy.sale_id,i.id)
LEFT JOIN sale_fulfillment_status f ON f.sale_id=original.id
LEFT JOIN LATERAL (
  SELECT count(*) AS layers,CASE WHEN bool_and(l.cost_known) THEN sum(-g.quantity_delta*l.unit_cost) END AS cost
  FROM inventory_ledger g JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(g.distributor_id,g.layer_id)
  WHERE g.distributor_id=i.distributor_id AND g.document_id=i.id AND i.kind='sale' AND g.quantity_delta<0
) sold ON i.kind='sale'
WHERE e.report='sales';

COMMIT;
