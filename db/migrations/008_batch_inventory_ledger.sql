BEGIN;

ALTER TABLE warehouses ADD COLUMN location text NOT NULL DEFAULT '', ADD COLUMN active boolean NOT NULL DEFAULT true;

CREATE TABLE inventory_batches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    distributor_id uuid NOT NULL,
    medicine_id uuid NOT NULL,
    lot_number text NOT NULL CHECK (btrim(lot_number) <> ''),
    expires_on date NOT NULL,
    selling_price numeric(14,4) CHECK (selling_price >= 0),
    held boolean NOT NULL DEFAULT false,
    notes text NOT NULL DEFAULT '',
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (distributor_id, medicine_id) REFERENCES medicines (distributor_id, id),
    UNIQUE (distributor_id, id)
);
CREATE UNIQUE INDEX inventory_batch_lot ON inventory_batches (distributor_id, medicine_id, lower(lot_number));
CREATE INDEX inventory_batch_expiry ON inventory_batches (distributor_id, medicine_id, expires_on);

CREATE TABLE inventory_documents (
    id uuid PRIMARY KEY,
    distributor_id uuid NOT NULL REFERENCES distributors(id),
    kind text NOT NULL CHECK (kind IN ('receipt', 'adjustment', 'dispatch', 'transfer_receipt', 'transfer_return', 'sale')),
    warehouse_id uuid NOT NULL,
    destination_id uuid,
    dispatch_id uuid,
    currency text NOT NULL,
    reference text NOT NULL,
    details jsonb NOT NULL,
    result jsonb NOT NULL DEFAULT '{}',
    posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (distributor_id, warehouse_id) REFERENCES warehouses(distributor_id, id),
    FOREIGN KEY (distributor_id, destination_id) REFERENCES warehouses(distributor_id, id),
    UNIQUE(distributor_id, id),
    FOREIGN KEY (distributor_id, dispatch_id) REFERENCES inventory_documents(distributor_id, id),
    UNIQUE (dispatch_id)
);
CREATE UNIQUE INDEX inventory_supplier_reference ON inventory_documents
    (distributor_id, (details->>'supplierId'), lower(reference))
    WHERE kind='receipt' AND details->>'mode'='purchase';

CREATE INDEX inventory_documents_recent ON inventory_documents (distributor_id, kind, posted_at DESC);

CREATE TABLE inventory_cost_layers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    distributor_id uuid NOT NULL,
    batch_id uuid NOT NULL,
    receipt_id uuid NOT NULL,
    quantity_received integer NOT NULL CHECK (quantity_received > 0),
    unit_cost numeric(14,4) NOT NULL CHECK (unit_cost >= 0),
    FOREIGN KEY (distributor_id, batch_id) REFERENCES inventory_batches(distributor_id, id),
    FOREIGN KEY (distributor_id, receipt_id) REFERENCES inventory_documents(distributor_id, id),
    UNIQUE(distributor_id, id)
);
CREATE INDEX inventory_layers_batch ON inventory_cost_layers(distributor_id, batch_id);

CREATE TABLE inventory_ledger (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    distributor_id uuid NOT NULL,
    document_id uuid NOT NULL,
    warehouse_id uuid NOT NULL,
    layer_id uuid NOT NULL,
    quantity_delta integer NOT NULL CHECK (quantity_delta <> 0),
    unit_selling_price numeric(14,4) CHECK (unit_selling_price >= 0),
    revenue numeric(26,4),
    FOREIGN KEY (distributor_id, document_id) REFERENCES inventory_documents(distributor_id, id),
    FOREIGN KEY (distributor_id, warehouse_id) REFERENCES warehouses(distributor_id, id),
    FOREIGN KEY (distributor_id, layer_id) REFERENCES inventory_cost_layers(distributor_id, id)
);
CREATE INDEX inventory_ledger_balance ON inventory_ledger(distributor_id, warehouse_id, layer_id);
CREATE INDEX inventory_ledger_layer ON inventory_ledger(distributor_id, layer_id);
CREATE INDEX inventory_ledger_document ON inventory_ledger(distributor_id, document_id);

CREATE TABLE inventory_order_templates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    distributor_id uuid NOT NULL REFERENCES distributors(id),
    name text NOT NULL CHECK (btrim(name) <> ''),
    items jsonb NOT NULL CHECK (jsonb_typeof(items) = 'array'),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX inventory_template_name ON inventory_order_templates(distributor_id, lower(name));

CREATE TABLE inventory_order_drafts (
    id uuid PRIMARY KEY,
    distributor_id uuid NOT NULL REFERENCES distributors(id),
    supplier_id uuid NOT NULL,
    reference text NOT NULL CHECK (btrim(reference)<>''),
    items jsonb NOT NULL CHECK (jsonb_typeof(items)='array'),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY(distributor_id,supplier_id) REFERENCES suppliers(distributor_id,id)
);
CREATE UNIQUE INDEX inventory_order_reference ON inventory_order_drafts(distributor_id,lower(reference));

CREATE VIEW inventory_layer_balances AS
SELECT distributor_id, warehouse_id, layer_id, sum(quantity_delta) AS quantity
FROM inventory_ledger GROUP BY distributor_id, warehouse_id, layer_id;

CREATE VIEW inventory_saleable_stock AS
SELECT s.distributor_id, s.warehouse_id, b.medicine_id, sum(s.quantity) AS quantity
FROM inventory_layer_balances s
JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
JOIN warehouses w ON (w.distributor_id,w.id)=(s.distributor_id,s.warehouse_id)
JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
WHERE m.status='active' AND m.archived_at IS NULL AND NOT b.held AND b.expires_on >= (now() AT TIME ZONE 'Asia/Karachi')::date AND w.active
GROUP BY s.distributor_id,s.warehouse_id,b.medicine_id;

CREATE FUNCTION prevent_inventory_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Posted inventory ledger and cost records are immutable';
END;
$$;
CREATE TRIGGER inventory_ledger_immutable BEFORE UPDATE OR DELETE ON inventory_ledger FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();
CREATE TRIGGER inventory_order_immutable BEFORE UPDATE OR DELETE ON inventory_order_drafts FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();
CREATE TRIGGER inventory_cost_immutable BEFORE UPDATE OR DELETE ON inventory_cost_layers FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();
CREATE FUNCTION guard_inventory_document() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF OLD.result = '{}'::jsonb AND NEW.result <> '{}'::jsonb
            AND (to_jsonb(NEW) - 'result') = (to_jsonb(OLD) - 'result') THEN RETURN NEW; END IF;
    END IF;
    RAISE EXCEPTION 'Posted inventory documents are immutable';
END;
$$;
CREATE TRIGGER inventory_document_immutable BEFORE UPDATE OR DELETE ON inventory_documents FOR EACH ROW EXECUTE FUNCTION guard_inventory_document();

-- Snapshots prices and cost layers in deterministic FEFO order. All amounts use PostgreSQL numeric.
CREATE FUNCTION quote_inventory_sale(tenant uuid, storage uuid, payload jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
    item jsonb;
    layer record;
    remaining integer;
    take integer;
    entries jsonb := '[]'::jsonb;
    net numeric := 0;
    cogs numeric := 0;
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
            SELECT l.id, l.unit_cost, b.lot_number, m.name, COALESCE(b.selling_price,m.selling_price) AS price, s.quantity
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
            cogs := cogs+take*layer.unit_cost;
            remaining := remaining-take;
            EXIT WHEN remaining=0;
        END LOOP;
        IF remaining<>0 THEN RAISE EXCEPTION 'Insufficient saleable stock for a cart item'; END IF;
    END LOOP;
    tax := round(net*tax_rate/100,4);
    RETURN jsonb_build_object('lines',entries,'net',net::text,'tax',tax::text,'total',(net+tax)::text,'cost',cogs::text,'profit',(net-cogs)::text);
END;
$$;

CREATE FUNCTION post_inventory_document(tenant_code text, request_id uuid, operation text, payload jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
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
    IF operation='dispatch' AND (coalesce((payload->>'quantity')::integer,0) <= 0 OR destination=warehouse OR NOT EXISTS (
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
            SELECT * INTO batch FROM inventory_batches WHERE distributor_id=tenant.id AND medicine_id=medicine
                AND lower(lot_number)=lower(btrim(line->>'lot'));
            IF FOUND THEN
                IF batch.expires_on<>(line->>'expiresOn')::date THEN RAISE EXCEPTION 'Lot expiry conflicts with the existing batch'; END IF;
                IF (line->>'sellingPrice') IS NOT NULL AND batch.selling_price IS DISTINCT FROM (line->>'sellingPrice')::numeric
                THEN RAISE EXCEPTION 'Existing lot has a different selling price override. Update it on Edit Batch'; END IF;
            ELSE
                INSERT INTO inventory_batches(distributor_id,medicine_id,lot_number,expires_on,selling_price)
                VALUES(tenant.id,medicine,btrim(line->>'lot'),(line->>'expiresOn')::date,(line->>'sellingPrice')::numeric) RETURNING * INTO batch;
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
    ELSIF operation IN ('adjustment','dispatch') THEN
        layer := (payload->>'layerId')::uuid;
        amount := (payload->>'quantity')::integer;
        IF operation='dispatch' THEN amount := -amount; END IF;
        SELECT quantity INTO balance FROM inventory_layer_balances WHERE distributor_id=tenant.id AND warehouse_id=warehouse AND layer_id=layer;
        IF balance IS NULL OR balance+amount<0 OR amount=0 THEN RAISE EXCEPTION 'Movement exceeds the recorded balance or has no existing receipt layer'; END IF;
        IF payload->>'expectedQuantity' IS NOT NULL AND balance<>(payload->>'expectedQuantity')::bigint
        THEN RAISE EXCEPTION 'This stock balance changed. Reload the form and verify the quantity again'; END IF;
        INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
            VALUES(tenant.id,request_id,warehouse,layer,amount);
    ELSIF operation IN ('transfer_receipt','transfer_return') THEN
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


CREATE TABLE inventory_metadata_audit (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    distributor_id uuid NOT NULL REFERENCES distributors(id),
    entity_id uuid NOT NULL,
    entity_type text NOT NULL,
    before_values jsonb,
    after_values jsonb NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION audit_inventory_metadata() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='INSERT' THEN
        INSERT INTO inventory_metadata_audit(distributor_id,entity_id,entity_type,after_values)
        VALUES(NEW.distributor_id,NEW.id,TG_TABLE_NAME,to_jsonb(NEW));
    ELSIF to_jsonb(OLD) IS DISTINCT FROM to_jsonb(NEW) THEN
        INSERT INTO inventory_metadata_audit(distributor_id,entity_id,entity_type,before_values,after_values)
        VALUES(NEW.distributor_id,NEW.id,TG_TABLE_NAME,to_jsonb(OLD),to_jsonb(NEW));
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER inventory_batch_audit AFTER INSERT OR UPDATE ON inventory_batches FOR EACH ROW EXECUTE FUNCTION audit_inventory_metadata();
CREATE TRIGGER inventory_warehouse_audit AFTER INSERT OR UPDATE ON warehouses FOR EACH ROW EXECUTE FUNCTION audit_inventory_metadata();
CREATE TRIGGER inventory_template_audit AFTER INSERT OR UPDATE ON inventory_order_templates FOR EACH ROW EXECUTE FUNCTION audit_inventory_metadata();
CREATE TRIGGER inventory_metadata_immutable BEFORE UPDATE OR DELETE ON inventory_metadata_audit FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();

CREATE FUNCTION guard_inventory_accounting() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME='distributors' THEN
        IF OLD.currency <> NEW.currency AND EXISTS(SELECT 1 FROM inventory_documents WHERE distributor_id=OLD.id)
        THEN RAISE EXCEPTION 'Currency cannot be changed after inventory posting'; END IF;
    ELSIF OLD.base_unit_id <> NEW.base_unit_id THEN
        IF EXISTS(SELECT 1 FROM inventory_batches WHERE distributor_id=OLD.distributor_id AND medicine_id=OLD.id)
        THEN RAISE EXCEPTION 'Base unit cannot change after batches are recorded'; END IF;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER inventory_currency_guard BEFORE UPDATE OF currency ON distributors FOR EACH ROW EXECUTE FUNCTION guard_inventory_accounting();
CREATE TRIGGER inventory_base_unit_guard BEFORE UPDATE OF base_unit_id ON medicines FOR EACH ROW EXECUTE FUNCTION guard_inventory_accounting();

CREATE FUNCTION edit_inventory_entity(tenant_code text, entity text, entity_key uuid, payload jsonb) RETURNS uuid LANGUAGE plpgsql AS $$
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
        WHERE distributor_id=tenant AND id=entity_key AND updated_at=(payload->>'version')::timestamptz RETURNING id INTO affected;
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
    ELSIF entity='order' THEN
        INSERT INTO inventory_order_drafts(id,distributor_id,reference,supplier_id,items)
        SELECT entity_key,tenant,payload->>'reference',(payload->>'supplierId')::uuid,t.items
        FROM inventory_order_templates t WHERE t.distributor_id=tenant AND t.id=(payload->>'templateId')::uuid
          AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(t.items) i WHERE NOT EXISTS (
                SELECT 1 FROM medicines WHERE distributor_id=tenant AND id=(i->>'medicineId')::uuid AND archived_at IS NULL
            )
          ) RETURNING id INTO affected;
    ELSIF entity='template' THEN
        IF EXISTS (
            SELECT 1 FROM jsonb_array_elements(payload->'items') i WHERE NOT EXISTS(
                SELECT 1 FROM medicines WHERE distributor_id=tenant AND id=(i->>'medicineId')::uuid AND archived_at IS NULL)
        ) THEN RAISE EXCEPTION 'The template contains an unavailable medicine'; END IF;
        IF payload->>'version' IS NULL THEN
            INSERT INTO inventory_order_templates(id,distributor_id,name,items)
                VALUES(entity_key,tenant,payload->>'name',payload->'items') RETURNING id INTO affected;
        ELSE
            UPDATE inventory_order_templates SET name=payload->>'name',items=payload->'items',updated_at=clock_timestamp()
                WHERE distributor_id=tenant AND id=entity_key AND updated_at=(payload->>'version')::timestamptz RETURNING id INTO affected;
        END IF;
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
    current_quantity integer;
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
        SELECT 1 FROM warehouses w WHERE w.distributor_id = medicine.distributor_id AND w.id = target_warehouse
    ) THEN RETURN 'missing'; END IF;

    SELECT s.available_quantity INTO current_quantity
    FROM medicine_warehouse_stock s
    WHERE s.distributor_id = medicine.distributor_id AND s.medicine_id = medicine.id AND s.warehouse_id = target_warehouse
    FOR UPDATE;

    IF current_quantity IS DISTINCT FROM prior_quantity
        OR medicine.low_stock_threshold IS DISTINCT FROM prior_threshold
        OR medicine.status IS DISTINCT FROM prior_status
    THEN RETURN 'conflict'; END IF;

    IF next_quantity IS NOT NULL THEN RETURN 'ledger_only'; END IF;

    IF medicine.low_stock_threshold IS DISTINCT FROM next_threshold OR medicine.status IS DISTINCT FROM next_status THEN
        UPDATE medicines SET low_stock_threshold = next_threshold, status = next_status, updated_at = now()
        WHERE distributor_id = medicine.distributor_id AND id = medicine.id;
    END IF;

    RETURN 'saved';
END;
$$;

COMMIT;
