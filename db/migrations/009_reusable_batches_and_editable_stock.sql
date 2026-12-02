BEGIN;

INSERT INTO medicine_units(distributor_id,name)
SELECT d.id,'Leaf' FROM distributors d
WHERE NOT EXISTS (SELECT 1 FROM medicine_units u WHERE u.distributor_id=d.id AND lower(u.name)='leaf');

ALTER TABLE inventory_batches ADD COLUMN unbatched boolean NOT NULL DEFAULT false;
DROP INDEX inventory_batch_lot;
CREATE UNIQUE INDEX inventory_batch_lot ON inventory_batches(distributor_id,medicine_id,lower(lot_number)) WHERE NOT unbatched;
CREATE UNIQUE INDEX inventory_plain_medicine ON inventory_batches(distributor_id,medicine_id) WHERE unbatched;
ALTER TABLE inventory_cost_layers ADD COLUMN cost_known boolean NOT NULL DEFAULT true;
ALTER TABLE inventory_order_templates ADD COLUMN kind text NOT NULL DEFAULT 'template' CHECK (kind IN ('template','group')),
    ADD COLUMN group_code text, ADD COLUMN archived_at timestamptz;
ALTER TABLE inventory_order_templates ADD CONSTRAINT inventory_group_code_required CHECK ((kind='group') = (group_code IS NOT NULL));
DROP INDEX inventory_template_name;
CREATE UNIQUE INDEX inventory_template_name ON inventory_order_templates(distributor_id,kind,lower(name)) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX inventory_group_code ON inventory_order_templates(distributor_id,lower(group_code)) WHERE group_code IS NOT NULL;
ALTER TABLE inventory_order_drafts ADD COLUMN group_code text, ADD COLUMN group_name text,
    ADD COLUMN currency text;
ALTER TABLE inventory_documents DROP CONSTRAINT inventory_documents_kind_check;
ALTER TABLE inventory_documents ADD CONSTRAINT inventory_documents_kind_check
    CHECK (kind IN ('receipt','adjustment','dispatch','transfer_receipt','transfer_return','sale','stock_count'));

CREATE VIEW inventory_countable_stock AS
SELECT s.distributor_id,s.warehouse_id,b.medicine_id,sum(s.quantity) AS quantity
FROM inventory_layer_balances s
JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
WHERE NOT b.held AND b.expires_on >= (now() AT TIME ZONE 'Asia/Karachi')::date
GROUP BY s.distributor_id,s.warehouse_id,b.medicine_id;

CREATE FUNCTION inventory_plain_batch(tenant uuid, medicine uuid) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE stock_id uuid;
BEGIN
    SELECT id INTO stock_id FROM inventory_batches WHERE distributor_id=tenant AND medicine_id=medicine AND unbatched;
    IF NOT FOUND THEN
        INSERT INTO inventory_batches(distributor_id,medicine_id,lot_number,expires_on,unbatched)
        VALUES(tenant,medicine,'UNBATCHED','infinity',true) RETURNING id INTO stock_id;
    END IF;
    RETURN stock_id;
END;
$$;

CREATE FUNCTION validate_inventory_items(tenant uuid, items jsonb) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF items IS NULL OR jsonb_array_length(items) NOT BETWEEN 1 AND 100 OR
       (SELECT count(DISTINCT i->>'medicineId') FROM jsonb_array_elements(items) i)<>jsonb_array_length(items)
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(items) i WHERE
           coalesce((i->>'quantity')::integer,0) NOT BETWEEN 1 AND 1000000 OR
           NOT EXISTS (SELECT 1 FROM medicines WHERE distributor_id=tenant AND id=(i->>'medicineId')::uuid AND archived_at IS NULL))
    THEN RAISE EXCEPTION 'Select unique available medicines with valid quantities'; END IF;
END;
$$;

CREATE FUNCTION allocate_inventory_units(tenant uuid, source uuid, doc uuid, medicine uuid, units integer, plain_first boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE layer record; take integer;
BEGIN
    IF coalesce(units,0)<=0 THEN RAISE EXCEPTION 'Enter a positive quantity'; END IF;
    FOR layer IN SELECT l.id,s.quantity FROM inventory_layer_balances s
      JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
      JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
      JOIN inventory_documents r ON (r.distributor_id,r.id)=(l.distributor_id,l.receipt_id)
      WHERE s.distributor_id=tenant AND s.warehouse_id=source AND b.medicine_id=medicine AND s.quantity>0
        AND NOT b.held AND b.expires_on >= (now() AT TIME ZONE 'Asia/Karachi')::date
      ORDER BY (plain_first AND b.unbatched) DESC,b.expires_on,r.posted_at,l.id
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

CREATE FUNCTION save_inventory_group(tenant uuid, entity text, entity_key uuid, payload jsonb) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
    selected inventory_order_templates%ROWTYPE;
    lines jsonb;
    affected uuid;
    root_kind text;
BEGIN
    IF entity='order' THEN
        IF payload->>'templateId' IS NOT NULL THEN
            SELECT * INTO selected FROM inventory_order_templates WHERE distributor_id=tenant
              AND id=(payload->>'templateId')::uuid AND kind=payload->>'sourceKind' AND archived_at IS NULL;
            IF NOT FOUND OR selected.updated_at IS DISTINCT FROM (payload->>'sourceVersion')::timestamptz
            THEN RAISE EXCEPTION 'The selected list changed. Reload before creating this order'; END IF;
            lines := selected.items;
        ELSE
            lines := payload->'items';
        END IF;
        PERFORM validate_inventory_items(tenant,lines);
        IF EXISTS(SELECT 1 FROM jsonb_array_elements(lines) i WHERE i->>'unitPrice' IS NULL) THEN
            SELECT jsonb_agg(i || jsonb_build_object('unitPrice',coalesce(i->>'unitPrice',m.purchase_price::text)))
            INTO lines FROM jsonb_array_elements(lines) i
            JOIN medicine_catalog m ON m.distributor_id=tenant AND m.id=(i->>'medicineId')::uuid;
        END IF;
        IF EXISTS (SELECT 1 FROM jsonb_array_elements(lines) i WHERE i->>'unitPrice' IS NULL) THEN
            RAISE EXCEPTION 'A purchase price is missing. Add it to the saved list or enter the medicines directly';
        END IF;
        SELECT jsonb_agg(i || jsonb_build_object('medicineName',m.name,'sku',m.sku,'unit',u.name))
        INTO lines FROM jsonb_array_elements(lines) i JOIN medicines m ON m.distributor_id=tenant AND m.id=(i->>'medicineId')::uuid
        JOIN medicine_units u ON (u.distributor_id,u.id)=(m.distributor_id,m.base_unit_id);
        INSERT INTO inventory_order_drafts(id,distributor_id,reference,supplier_id,items,group_code,group_name,currency)
        SELECT entity_key,tenant,payload->>'reference',(payload->>'supplierId')::uuid,lines,
            selected.group_code,selected.name,currency FROM distributors WHERE id=tenant RETURNING id INTO affected;
    ELSIF coalesce((payload->>'archive')::boolean,false) THEN
        UPDATE inventory_order_templates SET archived_at=clock_timestamp(),updated_at=clock_timestamp()
        WHERE distributor_id=tenant AND id=entity_key AND kind=entity AND archived_at IS NULL
          AND updated_at=(payload->>'version')::timestamptz RETURNING id INTO affected;
    ELSE
        PERFORM validate_inventory_items(tenant,payload->'items');
        IF payload->>'version' IS NULL THEN
            INSERT INTO inventory_order_templates(id,distributor_id,name,items,kind,group_code)
            VALUES(entity_key,tenant,payload->>'name',payload->'items',entity,payload->>'code') RETURNING id INTO affected;
        ELSE
            UPDATE inventory_order_templates SET name=payload->>'name',items=payload->'items',updated_at=clock_timestamp()
            WHERE distributor_id=tenant AND id=entity_key AND kind=entity AND archived_at IS NULL
              AND updated_at=(payload->>'version')::timestamptz RETURNING id INTO affected;
        END IF;
    END IF;
    IF affected IS NULL THEN RAISE EXCEPTION 'The record changed or is unavailable. Reload before editing'; END IF;
    RETURN affected;
END;
$$;


CREATE OR REPLACE FUNCTION quote_inventory_sale(tenant uuid, storage uuid, payload jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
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
              AND NOT b.held AND b.expires_on >= (now() AT TIME ZONE 'Asia/Karachi')::date
            ORDER BY b.expires_on, b.id, r.posted_at, l.id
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
                    IF batch.expires_on<>(line->>'expiresOn')::date THEN RAISE EXCEPTION 'Lot expiry conflicts with the existing record'; END IF;
                ELSE
                    INSERT INTO inventory_batches(distributor_id,medicine_id,lot_number,expires_on,selling_price)
                    VALUES(tenant.id,medicine,btrim(line->>'lot'),(line->>'expiresOn')::date,(line->>'sellingPrice')::numeric) RETURNING * INTO batch;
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
        IF payload->>'payment'='cash' AND coalesce((payload->>'amountReceived')::numeric,-1)<(output->>'total')::numeric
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
              notes=payload->>'notes', updated_at=clock_timestamp()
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

CREATE OR REPLACE FUNCTION manage_medicine_stock(
    tenant_code text, target_medicine uuid, target_warehouse uuid,
    prior_quantity integer, prior_threshold integer, prior_status text,
    next_quantity integer, next_threshold integer, next_status text
) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
    medicine medicines%ROWTYPE;
    current_quantity bigint;
BEGIN
    PERFORM 1 FROM distributors WHERE code=tenant_code FOR UPDATE;
    SELECT m.* INTO medicine FROM medicines m JOIN distributors d ON d.id = m.distributor_id
    WHERE d.code = tenant_code AND m.id = target_medicine AND m.archived_at IS NULL
    FOR UPDATE OF m;
    IF NOT FOUND THEN RETURN 'missing'; END IF;

    IF EXISTS (
        SELECT 1 FROM distributor_feature_flags f
        WHERE f.distributor_id = medicine.distributor_id
          AND f.feature_key IN ('route_inventory', 'stock_management') AND (f.hidden OR NOT f.enabled)
    ) THEN RETURN 'disabled'; END IF;

    IF NOT EXISTS (
        SELECT 1 FROM warehouses w WHERE w.distributor_id = medicine.distributor_id AND w.id = target_warehouse AND w.active
    ) THEN RETURN 'missing'; END IF;

    SELECT quantity INTO current_quantity FROM inventory_countable_stock
    WHERE distributor_id=medicine.distributor_id AND warehouse_id=target_warehouse AND medicine_id=medicine.id;
    IF coalesce(current_quantity,0) IS DISTINCT FROM prior_quantity::bigint
        OR medicine.low_stock_threshold IS DISTINCT FROM prior_threshold OR medicine.status IS DISTINCT FROM prior_status THEN
        RETURN 'conflict';
    END IF;

    IF next_quantity < 0 THEN RAISE EXCEPTION 'Quantity cannot be negative'; END IF;
    IF next_quantity IS DISTINCT FROM coalesce(current_quantity,0) AND next_quantity IS NOT NULL THEN
        PERFORM post_inventory_document(tenant_code, gen_random_uuid(), 'stock_count',
            jsonb_build_object('warehouseId',target_warehouse,'medicineId',target_medicine,
                'quantity',next_quantity-coalesce(current_quantity,0),'reference','Stock Levels count','reason','Warehouse quantity entered in Stock Levels'));
    END IF;

    IF medicine.low_stock_threshold IS DISTINCT FROM next_threshold OR medicine.status IS DISTINCT FROM next_status THEN
        UPDATE medicines SET low_stock_threshold = next_threshold, status = next_status, updated_at = now()
        WHERE distributor_id = medicine.distributor_id AND id = medicine.id;
    END IF;

    RETURN 'saved';
END;
$$;

-- Carry forward existing quantities once without inventing historic purchase costs.
DO $$
DECLARE entry record; doc uuid; layer uuid;
BEGIN
    FOR entry IN SELECT s.*,d.currency FROM medicine_warehouse_stock s JOIN distributors d ON d.id=s.distributor_id
                  WHERE s.available_quantity>0 LOOP
        doc := gen_random_uuid();
        INSERT INTO inventory_documents(id,distributor_id,kind,warehouse_id,currency,reference,details,result)
        VALUES(doc,entry.distributor_id,'stock_count',entry.warehouse_id,entry.currency,'Balance carried forward',
          jsonb_build_object('medicineId',entry.medicine_id,'reason','Migration of existing warehouse stock'),jsonb_build_object('id',doc));
        INSERT INTO inventory_cost_layers(distributor_id,batch_id,receipt_id,quantity_received,unit_cost,cost_known)
        VALUES(entry.distributor_id,inventory_plain_batch(entry.distributor_id,entry.medicine_id),doc,entry.available_quantity,0,false) RETURNING id INTO layer;
        INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
        VALUES(entry.distributor_id,doc,entry.warehouse_id,layer,entry.available_quantity);
    END LOOP;
    UPDATE medicine_warehouse_stock SET available_quantity=0,updated_at=clock_timestamp() WHERE available_quantity>0;
END;
$$;
COMMIT;
