BEGIN;

ALTER TABLE public.inventory_batches ADD COLUMN warranty_price numeric(14,4),
  ADD CONSTRAINT lot_warranty_price_range CHECK (
    warranty_price IS NULL OR (
      NOT unbatched AND warranty_price>0 AND (selling_price IS NULL OR warranty_price<selling_price)
    )
  );

-- The pre-migration warranty price was the same across all lots of a medicine.
UPDATE public.inventory_batches b
SET warranty_price=m.warranty_price
FROM public.medicines m
WHERE (b.distributor_id,b.medicine_id)=(m.distributor_id,m.id) AND NOT b.unbatched
  AND m.warranty_price IS NOT NULL
  AND (b.selling_price IS NULL OR m.warranty_price<b.selling_price);

ALTER TABLE public.pos_item_refund_lines ADD COLUMN tax numeric(26,4) CHECK (tax>=0);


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
    item_tax numeric;
    line_pricing boolean := EXISTS (
        SELECT 1 FROM jsonb_array_elements(payload->'items') i WHERE i ? 'taxRate'
    );
    warranty_license text;
    business_day date := (statement_timestamp() AT TIME ZONE 'Asia/Karachi')::date;
BEGIN
    SELECT btrim(c.license_number) INTO warranty_license
    FROM pos_customers c
    WHERE c.distributor_id=tenant AND c.id=(payload->>'customerId')::uuid
      AND c.kind='pharmacy' AND c.archived_at IS NULL AND c.deleted_at IS NULL
      AND btrim(c.license_number)<>'' AND (c.license_expires_on IS NULL OR c.license_expires_on>=business_day);
    IF overall IS NULL OR overall NOT BETWEEN 0 AND 100 OR tax_rate IS NULL OR tax_rate NOT BETWEEN 0 AND 100
       OR jsonb_array_length(payload->'items') NOT BETWEEN 1 AND 250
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
        item_tax := CASE WHEN item ? 'taxRate' THEN (item->>'taxRate')::numeric ELSE tax_rate END;
        IF item_tax IS NULL OR item_tax NOT BETWEEN 0 AND 100 OR (line_pricing AND item_tax<>round(item_tax,3))
        THEN RAISE EXCEPTION 'Enter an item tax rate from 0 to 100 with up to three decimals'; END IF;
        override_price := (item->>'unitPrice')::numeric;
        IF warranty_license IS NOT NULL AND (override_price IS NOT NULL OR coalesce((item->>'rememberPrice')::boolean,false))
        THEN RAISE EXCEPTION 'Warranty sales use the configured warranty price. Clear manual price overrides'; END IF;
        IF coalesce((item->>'rememberPrice')::boolean,false) AND override_price IS NULL THEN
            RAISE EXCEPTION 'Enter a selling price before saving it for future sales';
        END IF;
        FOR layer IN
            SELECT l.id, l.unit_cost, l.cost_known, CASE WHEN b.unbatched THEN '' ELSE b.lot_number END AS lot_number, m.name, coalesce(b.selling_price,m.selling_price) AS regular_price,
                   p.warranty_price, CASE WHEN warranty_license IS NOT NULL THEN p.warranty_price
                   ELSE coalesce(override_price,b.selling_price,m.selling_price) END AS price, s.quantity
            FROM inventory_layer_balances s JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
            JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
            JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
            JOIN inventory_cost_layers root ON (root.distributor_id,root.id)=(l.distributor_id,coalesce(l.source_layer_id,l.id))
            JOIN inventory_documents r ON (r.distributor_id,r.id)=(root.distributor_id,root.receipt_id)
            CROSS JOIN LATERAL (SELECT CASE WHEN b.unbatched THEN m.warranty_price ELSE b.warranty_price END AS warranty_price) p
            WHERE s.distributor_id=tenant AND s.warehouse_id=storage AND s.quantity>0
              AND m.id=(item->>'medicineId')::uuid AND m.status='active' AND m.archived_at IS NULL
              AND NOT b.held AND b.expiry_cutoff > now()
            ORDER BY b.expiry_cutoff, b.id, r.posted_at, root.id, l.id
        LOOP
            IF warranty_license IS NOT NULL THEN
                IF layer.warranty_price IS NULL THEN
                    RAISE EXCEPTION 'Set a warranty price for % (lot: %) before checking out',layer.name,coalesce(nullif(layer.lot_number,''),'untracked');
                END IF;
                IF NOT layer.cost_known OR layer.price<=layer.unit_cost OR layer.price>=layer.regular_price THEN
                    RAISE EXCEPTION 'Warranty price for % must be above the known lot cost and below its regular price',layer.name;
                END IF;
            END IF;
            take := least(remaining,layer.quantity);
            line_net := round(take*layer.price*(1-line_discount/100)*(1-overall/100),4);
            entries := entries || jsonb_build_array(jsonb_build_object('layerId',layer.id,'name',layer.name,
                'lot',layer.lot_number,'quantity',take,'unitPrice',layer.price::text,'revenue',line_net::text)
                || CASE WHEN line_pricing THEN jsonb_build_object('lineTaxRate',item_tax::text,'itemDiscount',line_discount::text) ELSE '{}'::jsonb END
                || CASE WHEN warranty_license IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('pricingTier','warranty','pricingLicense',warranty_license) END);
            net := net+line_net;
            known_cost := known_cost AND layer.cost_known;
            cogs := cogs+take*layer.unit_cost;
            remaining := remaining-take;
            EXIT WHEN remaining=0;
        END LOOP;
        IF remaining<>0 THEN RAISE EXCEPTION 'Insufficient saleable stock for a cart item'; END IF;
    END LOOP;
    tax := round(net*tax_rate/100,4);
    RETURN jsonb_build_object('pricingTier',CASE WHEN warranty_license IS NULL THEN 'regular' ELSE 'warranty' END,
                              'pricingLicense',warranty_license,'lines',entries,'net',net::text,'tax',tax::text,'total',(net+tax)::text,'cost',CASE WHEN known_cost THEN cogs::text END,'profit',CASE WHEN known_cost THEN (net-cogs)::text END);
END;
$$;

CREATE OR REPLACE FUNCTION quote_inventory_sale(tenant uuid, storage uuid, payload jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
    quoted jsonb := quote_inventory_sale_precise(tenant,storage,payload);
    lines jsonb;
    net numeric := round((quoted->>'net')::numeric,2);
    tax numeric := round(net*(payload->>'taxRate')::numeric/100,2);
    cost numeric := (quoted->>'cost')::numeric;
BEGIN
    SELECT jsonb_agg(line||jsonb_build_object('revenue',(round(running,2)-round(running-amount,2))::text) ORDER BY position)
      INTO lines
      FROM (
        SELECT line,position,(line->>'revenue')::numeric AS amount,
               sum((line->>'revenue')::numeric) OVER (ORDER BY position) AS running
        FROM jsonb_array_elements(quoted->'lines') WITH ORDINALITY AS entries(line,position)
      ) distributed;
    IF lines->0 ? 'lineTaxRate' THEN
      WITH raw_tax AS (
        SELECT line, position, (line->>'lineTaxRate')::numeric AS rate,
               (line->>'revenue')::numeric*(line->>'lineTaxRate')::numeric*0.01 AS amount
        FROM jsonb_array_elements(lines) WITH ORDINALITY AS entries(line,position)
      ), running_tax AS (
        SELECT *, sum(amount) OVER (PARTITION BY rate ORDER BY position) AS running
        FROM raw_tax
      ), allocated_tax AS (
        SELECT line, position, round(running,2)-round(running-amount,2) AS line_tax
        FROM running_tax
      )
      SELECT jsonb_agg(line||jsonb_build_object('lineTax',line_tax::text) ORDER BY position),sum(line_tax)
      INTO lines,tax FROM allocated_tax;
    END IF;
    RETURN quoted||jsonb_build_object('lines',lines,'net',net::text,'tax',tax::text,'total',(net+tax)::text,
                                    'profit',CASE WHEN cost IS NOT NULL THEN (net-cost)::text END);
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
                IF line->>'warrantyPrice' IS NOT NULL THEN
                    RAISE EXCEPTION 'Choose a named lot to set a lot warranty price';
                END IF;
                batch.id := inventory_plain_batch(tenant.id, medicine);
            ELSE
                SELECT * INTO batch FROM inventory_batches WHERE distributor_id=tenant.id AND medicine_id=medicine
                    AND NOT unbatched AND lower(lot_number)=lower(btrim(line->>'lot'));
                IF FOUND THEN
                    IF batch.expires_on<>(line->>'expiresOn')::date OR (line->>'expiresTime' IS NOT NULL AND batch.expires_time IS DISTINCT FROM (line->>'expiresTime')::time) THEN RAISE EXCEPTION 'Lot expiry conflicts with the existing record'; END IF;
                    IF line->>'warrantyPrice' IS NOT NULL AND batch.warranty_price IS DISTINCT FROM (line->>'warrantyPrice')::numeric THEN
                        RAISE EXCEPTION 'Change the warranty price of an existing lot in Lot Management';
                    END IF;
                ELSE
                    INSERT INTO inventory_batches(distributor_id,medicine_id,lot_number,expires_on,selling_price,expires_time,warranty_price)
                    VALUES(tenant.id,medicine,btrim(line->>'lot'),(line->>'expiresOn')::date,(line->>'sellingPrice')::numeric,(line->>'expiresTime')::time,
                      coalesce((line->>'warrantyPrice')::numeric,(SELECT m.warranty_price FROM medicines m WHERE m.id=medicine AND m.distributor_id=tenant.id))) RETURNING * INTO batch;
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
        IF nullif(btrim(payload->>'lotNumber'),'') IS NULL AND payload ? 'lotNumber' THEN
            RAISE EXCEPTION 'Enter a lot number';
        END IF;
        UPDATE inventory_batches SET lot_number=coalesce(btrim(payload->>'lotNumber'),lot_number), selling_price=(payload->>'sellingPrice')::numeric, held=(payload->>'held')::boolean,
              warranty_price=CASE WHEN payload ? 'warrantyPrice' THEN (payload->>'warrantyPrice')::numeric ELSE warranty_price END,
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
  units integer; label text; expiry_date date; expiry_time time; target inventory_batches%ROWTYPE;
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
    SELECT l.*,b.medicine_id,b.held,b.selling_price,
      CASE WHEN b.unbatched THEN m.warranty_price ELSE b.warranty_price END AS warranty_price,balances.quantity INTO source
    FROM inventory_cost_layers l JOIN inventory_batches b ON b.id=l.batch_id
    JOIN inventory_layer_balances balances ON balances.distributor_id=tenant AND balances.layer_id=l.id AND balances.warehouse_id=warehouse
    JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
    WHERE l.distributor_id=tenant AND l.id=(entry->>'layerId')::uuid AND l.receipt_id<>request_id;
    IF NOT FOUND OR coalesce(units,0)<1 OR units>source.quantity THEN
      RAISE EXCEPTION 'Expiry assignment exceeds available stock';
    END IF;
    IF entry->>'targetLotId' IS NOT NULL THEN
      SELECT * INTO target FROM inventory_batches
      WHERE distributor_id=tenant AND medicine_id=source.medicine_id
        AND id=(entry->>'targetLotId')::uuid AND NOT unbatched FOR UPDATE;
      IF NOT FOUND OR target.held IS DISTINCT FROM source.held
         OR target.selling_price IS DISTINCT FROM source.selling_price
         OR target.warranty_price IS DISTINCT FROM source.warranty_price
         OR target.expiry_cutoff <= statement_timestamp() THEN
        RAISE EXCEPTION 'The selected lot expired or no longer matches the medicine, hold status or pricing. Reload and choose again';
      END IF;
      batch_key:=target.id;
    ELSE
      expiry_date:=(entry->>'expiryDate')::date;
      IF expiry_date < (statement_timestamp() AT TIME ZONE 'Asia/Karachi')::date THEN
        RAISE EXCEPTION 'Expiry date cannot be before today (PKT)';
      END IF;
      expiry_time:=(entry->>'expiryTime')::time;
      label:=coalesce(nullif(btrim(entry->>'lot'),''),'EXP-'||upper(left(gen_random_uuid()::text,12)));
      IF expiry_date IS NULL THEN RAISE EXCEPTION 'Choose an expiry date'; END IF;
      INSERT INTO inventory_batches(distributor_id,medicine_id,lot_number,expires_on,expires_time,held,selling_price,warranty_price)
        VALUES(tenant,source.medicine_id,label,expiry_date,expiry_time,source.held,source.selling_price,source.warranty_price)
        ON CONFLICT(distributor_id,medicine_id,lower(lot_number)) WHERE NOT unbatched DO NOTHING RETURNING id INTO batch_key;
      IF batch_key IS NULL THEN
        IF entry->>'createLot' = 'true' THEN
          RAISE EXCEPTION 'A lot with that label already exists. Choose it from the list or use a different label';
        END IF;
        -- Preserve the existing assignment API for previously deployed clients.
        SELECT id INTO batch_key FROM inventory_batches WHERE distributor_id=tenant AND medicine_id=source.medicine_id
          AND NOT unbatched AND lower(lot_number)=lower(label) AND expires_on=expiry_date AND expires_time IS NOT DISTINCT FROM expiry_time
          AND held=source.held AND selling_price IS NOT DISTINCT FROM source.selling_price
          AND warranty_price IS NOT DISTINCT FROM source.warranty_price;
        IF NOT FOUND THEN RAISE EXCEPTION 'That lot already exists with different expiry or pricing. Use a different lot label'; END IF;
      END IF;
    END IF;
    IF batch_key=source.batch_id THEN RAISE EXCEPTION 'Choose a different expiry lot for these units'; END IF;
    INSERT INTO inventory_cost_layers(distributor_id,batch_id,receipt_id,quantity_received,unit_cost,cost_known,source_layer_id)
      VALUES(tenant,batch_key,request_id,units,source.unit_cost,source.cost_known,coalesce(source.source_layer_id,source.id)) RETURNING id INTO new_layer;
    INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
      VALUES(tenant,request_id,warehouse,source.id,-units),(tenant,request_id,warehouse,new_layer,units);
    batch_key:=NULL;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION post_item_refund(tenant_code text, refund uuid, sale uuid, note text, refund_method text, items jsonb)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  tenant uuid; original inventory_documents%ROWTYPE; bill sale_invoice_numbers%ROWTYPE;
  account pos_adjusted_accounts%ROWTYPE; existing pos_item_refunds%ROWTYPE;
  entry jsonb; source record; qty int; returned int; prior_line_net numeric; line_net numeric;
  previous_net numeric; previous_tax numeric; net numeric:=0; tax numeric; payout numeric;
  prior_line_tax numeric; line_tax numeric; allocated_tax numeric:=0;
  has_line_tax boolean;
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

  has_line_tax:=original.result->'lines'->0 ? 'lineTax';
  FOR entry IN SELECT value FROM jsonb_array_elements(items) LOOP
    qty := (entry->>'quantity')::int;
    restock := coalesce((entry->>'restock')::boolean,false);
    SELECT g.*, m.name, l.unit_cost, l.cost_known, b.held, b.expiry_cutoff, m.status, m.archived_at AS medicine_archived,
      b.unbatched, w.active, w.archived_at AS warehouse_archived,
      (SELECT e->>'name' FROM jsonb_array_elements(original.result->'lines') e WHERE e->>'layerId'=g.layer_id::text LIMIT 1) AS sold_name,
      (SELECT (e->>'lineTax')::numeric FROM jsonb_array_elements(original.result->'lines') e WHERE e->>'layerId'=g.layer_id::text LIMIT 1) AS sold_tax
    INTO source FROM inventory_ledger g JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(g.distributor_id,g.layer_id)
    JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
    JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
    JOIN warehouses w ON (w.distributor_id,w.id)=(g.distributor_id,g.warehouse_id)
    WHERE g.document_id=sale AND g.distributor_id=tenant AND g.id=(entry->>'lineId')::bigint AND g.quantity_delta<0;
    IF NOT FOUND OR qty IS NULL OR qty<1 THEN RAISE EXCEPTION 'Choose a valid quantity from this sale'; END IF;
    SELECT coalesce(sum(quantity),0),coalesce(sum(f.net),0),coalesce(sum(f.tax),0) INTO returned,prior_line_net,prior_line_tax
      FROM pos_item_refund_lines f WHERE original_line=source.id;
    IF qty>-source.quantity_delta-returned THEN RAISE EXCEPTION 'A quantity exceeds the units still eligible for refund'; END IF;
    IF restock AND (NOT source.active OR source.warehouse_archived IS NOT NULL OR source.held OR source.status<>'active'
       OR source.medicine_archived IS NOT NULL OR (NOT source.unbatched AND source.expiry_cutoff<=now()))
    THEN RAISE EXCEPTION 'A selected item cannot return to saleable stock. Clear its restock checkbox'; END IF;
    line_net:=CASE WHEN qty+returned=-source.quantity_delta THEN source.revenue
                   ELSE round(source.revenue*(qty+returned)/(-source.quantity_delta),precision_digits) END-prior_line_net;
    net:=net+line_net;
    line_tax:=NULL;
    IF has_line_tax THEN
      IF source.sold_tax IS NULL THEN RAISE EXCEPTION 'Original line tax is unavailable'; END IF;
      line_tax:=CASE WHEN qty+returned=-source.quantity_delta THEN source.sold_tax
        ELSE round(source.sold_tax*(qty+returned)/(-source.quantity_delta),precision_digits) END-prior_line_tax;
      allocated_tax:=allocated_tax+line_tax;
    END IF;
    IF restock THEN
      cost_known:=cost_known AND source.cost_known;
      cost:=cost+source.unit_cost*qty;
    END IF;
    snapshot:=snapshot||jsonb_build_array(jsonb_build_object('id',source.id,'layer',source.layer_id,'warehouse',source.warehouse_id,
      'name',coalesce(source.sold_name,source.name),'quantity',qty,'net',line_net,'tax',line_tax,'restock',restock));
  END LOOP;

  SELECT coalesce(sum(r.net),0),coalesce(sum(r.tax),0),count(*)+1 INTO previous_net,previous_tax,sequence
    FROM pos_item_refunds r WHERE r.sale_id=sale AND r.distributor_id=tenant;
  tax:=CASE WHEN has_line_tax THEN allocated_tax ELSE CASE WHEN previous_net+net=(original.result->>'net')::numeric THEN (original.result->>'tax')::numeric
       ELSE round((original.result->>'tax')::numeric*(previous_net+net)/nullif((original.result->>'net')::numeric,0),precision_digits)
       END-previous_tax END;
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
    INSERT INTO pos_item_refund_lines(refund_id,original_line,name,quantity,net,restocked,tax) VALUES(refund,(entry->>'id')::bigint,entry->>'name',(entry->>'quantity')::int,(entry->>'net')::numeric,restock,(entry->>'tax')::numeric);
    IF restock THEN
      INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
      VALUES(tenant,refund,(entry->>'warehouse')::uuid,(entry->>'layer')::uuid,(entry->>'quantity')::int);
    END IF;
  END LOOP;
  RETURN refund;
END;
$$;

COMMIT;
