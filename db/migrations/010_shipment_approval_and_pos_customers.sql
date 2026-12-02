BEGIN;
ALTER TABLE warehouses ADD COLUMN archived_at timestamptz;

CREATE TABLE inventory_shipment_requests (
    id uuid PRIMARY KEY,
    distributor_id uuid NOT NULL,
    source_id uuid NOT NULL,
    destination_id uuid NOT NULL,
    reference text NOT NULL CHECK (btrim(reference) <> ''),
    selection jsonb NOT NULL,
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','approved','rejected')),
    submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    decided_at timestamptz,
    CHECK (source_id<>destination_id),
    FOREIGN KEY(distributor_id,source_id) REFERENCES warehouses(distributor_id,id),
    FOREIGN KEY(distributor_id,destination_id) REFERENCES warehouses(distributor_id,id)
);
CREATE UNIQUE INDEX inventory_shipment_reference_unique
    ON inventory_shipment_requests(distributor_id,lower(reference));
CREATE INDEX inventory_shipment_requests_queue ON inventory_shipment_requests(distributor_id,state,submitted_at DESC);

CREATE FUNCTION request_warehouse_shipment(tenant_code text, request_id uuid, payload jsonb)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
    tenant uuid;
    source uuid := (payload->>'warehouseId')::uuid;
    destination uuid := (payload->>'destinationId')::uuid;
    ref text := btrim(payload->>'reference');
    line jsonb;
    existing inventory_shipment_requests%ROWTYPE;
    picked inventory_order_templates%ROWTYPE;
BEGIN
    SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
    SELECT * INTO existing FROM inventory_shipment_requests WHERE id=request_id;
    IF FOUND THEN
        IF existing.distributor_id=tenant AND existing.source_id=source AND existing.destination_id=destination
            AND existing.reference=ref AND existing.selection-'groupCode'-'groupName'=payload THEN RETURN request_id; END IF;
        RAISE EXCEPTION 'This request ID already exists with different details';
    END IF;
    IF tenant IS NULL OR source=destination OR NOT EXISTS(SELECT 1 FROM warehouses WHERE distributor_id=tenant AND id=source AND active AND archived_at IS NULL)
       OR NOT EXISTS(SELECT 1 FROM warehouses WHERE distributor_id=tenant AND id=destination AND active AND archived_at IS NULL)
    THEN RAISE EXCEPTION 'Select two different active warehouses'; END IF;
    IF ref IS NULL OR ref='' OR EXISTS(SELECT 1 FROM inventory_documents WHERE distributor_id=tenant AND kind='dispatch' AND lower(reference)=lower(ref))
    THEN RAISE EXCEPTION 'Choose an unused shipment reference'; END IF;
    IF coalesce((payload->>'relocate')::boolean,false) THEN
        IF EXISTS(SELECT 1 FROM inventory_shipment_requests WHERE distributor_id=tenant AND state='pending' AND source IN(source_id,destination_id))
          OR EXISTS(SELECT 1 FROM inventory_documents d WHERE d.distributor_id=tenant AND d.kind='dispatch'
            AND source IN(d.warehouse_id,d.destination_id) AND NOT EXISTS(SELECT 1 FROM inventory_documents r WHERE r.dispatch_id=d.id))
        THEN RAISE EXCEPTION 'Resolve open transfers before relocating the warehouse'; END IF;
        IF NOT EXISTS(SELECT 1 FROM inventory_layer_balances WHERE distributor_id=tenant AND warehouse_id=source AND quantity>0)
        THEN RAISE EXCEPTION 'This warehouse has no stock to relocate'; END IF;
    ELSE
        PERFORM validate_inventory_items(tenant,payload->'items');
        FOR line IN SELECT value FROM jsonb_array_elements(payload->'items') LOOP
            IF (line->>'quantity')::bigint > coalesce((SELECT quantity FROM inventory_saleable_stock
                WHERE distributor_id=tenant AND warehouse_id=source AND medicine_id=(line->>'medicineId')::uuid),0)
            THEN RAISE EXCEPTION 'A requested quantity exceeds stock available in the source warehouse'; END IF;
        END LOOP;
    END IF;
    IF payload->>'batchId' IS NOT NULL THEN
        SELECT * INTO picked FROM inventory_order_templates WHERE distributor_id=tenant
            AND id=(payload->>'batchId')::uuid AND kind='group' AND archived_at IS NULL;
        IF NOT FOUND OR picked.updated_at IS DISTINCT FROM (payload->>'batchVersion')::timestamptz OR
            (SELECT jsonb_object_agg(i->>'medicineId',i->'quantity') FROM jsonb_array_elements(picked.items) i) IS DISTINCT FROM
            (SELECT jsonb_object_agg(i->>'medicineId',i->'quantity') FROM jsonb_array_elements(payload->'items') i)
        THEN RAISE EXCEPTION 'This batch changed. Reload before requesting shipment'; END IF;
        payload := payload||jsonb_build_object('groupCode',picked.group_code,'groupName',picked.name);
    END IF;
    INSERT INTO inventory_shipment_requests(id,distributor_id,source_id,destination_id,reference,selection)
    VALUES(request_id,tenant,source,destination,ref,payload);
    RETURN request_id;
END;
$$;

CREATE FUNCTION decide_warehouse_shipment(tenant_code text, request_id uuid, approve boolean)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE
    tenant distributors%ROWTYPE;
    request inventory_shipment_requests%ROWTYPE;
BEGIN
    SELECT * INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
    SELECT * INTO request FROM inventory_shipment_requests WHERE distributor_id=tenant.id AND id=request_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Shipment request is unavailable'; END IF;
    IF request.state=(CASE WHEN approve THEN 'approved' ELSE 'rejected' END) THEN RETURN request.state; END IF;
    IF request.state<>'pending' THEN RAISE EXCEPTION 'This shipment has already been decided'; END IF;
    IF NOT approve THEN
        UPDATE inventory_shipment_requests SET state='rejected',decided_at=clock_timestamp() WHERE id=request_id;
        RETURN 'rejected';
    END IF;
    IF EXISTS(SELECT 1 FROM (VALUES (request.source_id),(request.destination_id)) p(id)
        WHERE NOT EXISTS(SELECT 1 FROM warehouses w WHERE w.distributor_id=tenant.id AND w.id=p.id AND w.active AND w.archived_at IS NULL))
    THEN RAISE EXCEPTION 'A warehouse is unavailable'; END IF;
    IF coalesce((request.selection->>'relocate')::boolean,false) THEN
        IF EXISTS(SELECT 1 FROM inventory_shipment_requests q WHERE q.distributor_id=tenant.id AND q.id<>request_id AND q.state='pending' AND request.source_id IN(q.source_id,q.destination_id))
          OR EXISTS(SELECT 1 FROM inventory_documents d WHERE d.distributor_id=tenant.id AND d.kind='dispatch'
            AND request.source_id IN(d.warehouse_id,d.destination_id) AND NOT EXISTS(SELECT 1 FROM inventory_documents r WHERE r.dispatch_id=d.id))
        THEN RAISE EXCEPTION 'Resolve other open transfers before relocating the warehouse'; END IF;
        IF NOT EXISTS(SELECT 1 FROM inventory_layer_balances WHERE distributor_id=tenant.id AND warehouse_id=request.source_id AND quantity>0)
        THEN RAISE EXCEPTION 'This warehouse no longer has stock to relocate'; END IF;
        INSERT INTO inventory_documents(id,distributor_id,kind,warehouse_id,destination_id,currency,reference,details,result)
        VALUES(request_id,tenant.id,'dispatch',request.source_id,request.destination_id,tenant.currency,request.reference,request.selection,jsonb_build_object('id',request_id));
        INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
        SELECT tenant.id,request_id,request.source_id,s.layer_id,-least(2147483647::bigint,s.quantity-block.n)
        FROM inventory_layer_balances s CROSS JOIN LATERAL generate_series(0::bigint,s.quantity-1,2147483647::bigint) block(n)
        WHERE s.distributor_id=tenant.id AND s.warehouse_id=request.source_id AND s.quantity>0;
    ELSE
        PERFORM 1 FROM medicines m WHERE m.distributor_id=tenant.id AND m.id IN (
            SELECT (i->>'medicineId')::uuid FROM jsonb_array_elements(request.selection->'items') i
        ) ORDER BY m.id FOR SHARE;
        -- Stock is rechecked under the distributor write lock immediately before dispatch.
        IF EXISTS(SELECT 1 FROM jsonb_array_elements(request.selection->'items') i
            WHERE (i->>'quantity')::bigint > coalesce((SELECT quantity FROM inventory_saleable_stock WHERE distributor_id=tenant.id
              AND warehouse_id=request.source_id AND medicine_id=(i->>'medicineId')::uuid),0))
        THEN RAISE EXCEPTION 'Source stock changed. Reject this request and enter a new quantity'; END IF;
        UPDATE inventory_shipment_requests SET state='approved',decided_at=clock_timestamp() WHERE id=request_id;
        PERFORM post_inventory_document(tenant_code,request_id,'dispatch',request.selection);
        RETURN 'approved';
    END IF;
    UPDATE inventory_shipment_requests SET state='approved',decided_at=clock_timestamp() WHERE id=request_id;
    RETURN 'approved';
END;
$$;

CREATE FUNCTION archive_empty_warehouse(tenant_code text, target uuid, expected text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE tenant uuid; saved uuid;
BEGIN
    SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
    IF EXISTS(SELECT 1 FROM inventory_layer_balances WHERE distributor_id=tenant AND warehouse_id=target AND quantity>0)
      OR EXISTS(SELECT 1 FROM medicine_warehouse_stock WHERE distributor_id=tenant AND warehouse_id=target AND available_quantity>0)
    THEN RAISE EXCEPTION 'Transfer all stock and confirm receipt before deleting this warehouse'; END IF;
    IF EXISTS(SELECT 1 FROM inventory_shipment_requests WHERE distributor_id=tenant AND state='pending' AND target IN(source_id,destination_id))
      OR EXISTS(SELECT 1 FROM inventory_documents d WHERE d.distributor_id=tenant AND d.kind='dispatch'
          AND target IN(d.warehouse_id,d.destination_id) AND NOT EXISTS(SELECT 1 FROM inventory_documents r WHERE r.dispatch_id=d.id))
    THEN RAISE EXCEPTION 'This warehouse has pending or in-transit shipments'; END IF;
    UPDATE warehouses SET active=false,archived_at=clock_timestamp()
    WHERE distributor_id=tenant AND id=target AND archived_at IS NULL AND md5(to_jsonb(warehouses)::text)=expected RETURNING id INTO saved;
    IF saved IS NULL THEN RAISE EXCEPTION 'Reload the warehouse before deleting'; END IF;
    RETURN saved;
END;
$$;

CREATE TABLE pos_customer_groups (
    id uuid PRIMARY KEY,
    distributor_id uuid NOT NULL REFERENCES distributors(id),
    name text NOT NULL,
    discount numeric(6,3) NOT NULL CHECK(discount BETWEEN 0 AND 100),
    UNIQUE(distributor_id,id)
);
CREATE UNIQUE INDEX pos_group_name ON pos_customer_groups(distributor_id,lower(name));
INSERT INTO pos_customer_groups(id,distributor_id,name,discount)
SELECT gen_random_uuid(),d.id,g.name,0 FROM distributors d
CROSS JOIN (VALUES ('New'),('Verified'),('Close'),('VIP')) g(name);

CREATE TABLE pos_customers (
    id uuid PRIMARY KEY,
    distributor_id uuid NOT NULL REFERENCES distributors(id),
    name text NOT NULL,
    phone text NOT NULL DEFAULT '',
    kind text NOT NULL CHECK(kind IN ('individual','pharmacy')),
    group_id uuid,
    FOREIGN KEY(distributor_id,group_id) REFERENCES pos_customer_groups(distributor_id,id),
    UNIQUE(distributor_id,id)
);
CREATE INDEX pos_customer_groups_lookup ON pos_customers(distributor_id,group_id);

CREATE INDEX pos_customer_sale_lookup
    ON inventory_documents(distributor_id,(details->>'customerId'),posted_at) WHERE kind='sale';

CREATE TABLE pos_sale_payments (
    id uuid PRIMARY KEY,
    distributor_id uuid NOT NULL,
    sale_id uuid NOT NULL,
    amount numeric(26,4) NOT NULL CHECK(amount>0),
    method text NOT NULL CHECK(method IN ('cash','card','mobile')),
    posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY(distributor_id,sale_id) REFERENCES inventory_documents(distributor_id,id)
);
CREATE INDEX pos_sale_payment_lookup ON pos_sale_payments(distributor_id,sale_id);
CREATE TRIGGER pos_sale_payments_immutable BEFORE UPDATE OR DELETE ON pos_sale_payments
    FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();

CREATE VIEW pos_sale_accounts AS
SELECT a.id,a.distributor_id,(a.result->>'total')::numeric AS total,
    CASE WHEN a.details ? 'paidAmount' THEN coalesce(p.collected,0) ELSE (a.result->>'total')::numeric END AS paid
FROM inventory_documents a LEFT JOIN LATERAL (
    SELECT sum(amount) AS collected FROM pos_sale_payments WHERE distributor_id=a.distributor_id AND sale_id=a.id
) p ON true WHERE a.kind='sale';

ALTER FUNCTION quote_inventory_sale(uuid,uuid,jsonb) RENAME TO quote_inventory_sale_base;
CREATE FUNCTION quote_inventory_sale(tenant uuid, storage uuid, payload jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE group_discount numeric := 0; additional numeric := (payload->>'discount')::numeric;
BEGIN
    IF payload->>'customerId' IS NOT NULL THEN
        SELECT coalesce(g.discount,0) INTO group_discount FROM pos_customers c
        LEFT JOIN pos_customer_groups g ON (g.distributor_id,g.id)=(c.distributor_id,c.group_id)
        WHERE c.distributor_id=tenant AND c.id=(payload->>'customerId')::uuid;
        IF NOT FOUND THEN RAISE EXCEPTION 'Customer is unavailable'; END IF;
    END IF;
    IF additional IS NULL OR additional NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'Invalid discount'; END IF;
    RETURN quote_inventory_sale_base(tenant,storage,payload||jsonb_build_object('discount',100-(100-additional)*(100-group_discount)/100))
        || jsonb_build_object('customerDiscount',group_discount::text);
END;
$$;

CREATE FUNCTION post_pos_checkout(tenant_code text, request_id uuid, payload jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE tenant uuid; existing inventory_documents%ROWTYPE; snapshot jsonb := '{}'; output jsonb;
    amount numeric(26,4) := (payload->>'paidAmount')::numeric; total numeric(26,4) := (payload->>'quotedTotal')::numeric;
    method text := payload->>'payment';
BEGIN
    SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
    SELECT * INTO existing FROM inventory_documents WHERE id=request_id;
    IF FOUND THEN
        IF existing.distributor_id=tenant AND existing.kind='sale' AND existing.details->'posInput'=payload THEN RETURN existing.result; END IF;
        RAISE EXCEPTION 'This checkout ID already exists with different details';
    END IF;
    IF amount IS NULL OR amount<0 OR total IS NULL OR total<0 OR method IS NULL OR (method<>'cash' AND amount>total) OR method NOT IN ('cash','card','mobile')
    THEN RAISE EXCEPTION 'Enter a valid collected amount'; END IF;
    IF payload->>'customerId' IS NOT NULL THEN
        SELECT jsonb_build_object('customer',c.name,'customerKind',c.kind,'customerGroup',g.name,
            'customerDiscount',coalesce(g.discount,0)::text) INTO snapshot
        FROM pos_customers c LEFT JOIN pos_customer_groups g ON (g.distributor_id,g.id)=(c.distributor_id,c.group_id)
        WHERE c.distributor_id=tenant AND c.id=(payload->>'customerId')::uuid;
        IF NOT FOUND THEN RAISE EXCEPTION 'Customer is unavailable'; END IF;
    END IF;
    IF amount<total AND payload->>'customerId' IS NULL THEN
        RAISE EXCEPTION 'Select or add a saved customer before leaving a balance';
    END IF;
    output := post_inventory_document(tenant_code,request_id,'sale',
        payload||snapshot||jsonb_build_object('posInput',payload,'change',greatest(amount-total,0)::text,
            'reference','INV-'||upper(request_id::text)));
    IF least(amount,total)>0 THEN
        INSERT INTO pos_sale_payments(id,distributor_id,sale_id,amount,method)
        VALUES(request_id,tenant,request_id,least(amount,total),method);
    END IF;
    RETURN output;
END;
$$;

CREATE FUNCTION record_pos_payment(tenant_code text, request_id uuid, sale uuid, amount numeric, method text, customer uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE tenant uuid; account pos_sale_accounts%ROWTYPE; prior pos_sale_payments%ROWTYPE;
BEGIN
    SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
    IF customer IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM inventory_documents WHERE distributor_id=tenant AND id=sale AND details->>'customerId'=customer::text
    ) THEN RAISE EXCEPTION 'Invoice is unavailable for this customer'; END IF;
    SELECT * INTO prior FROM pos_sale_payments WHERE id=request_id;
    IF FOUND THEN
        IF prior.distributor_id=tenant AND prior.sale_id=sale AND prior.amount=amount AND prior.method=method THEN RETURN request_id; END IF;
        RAISE EXCEPTION 'This payment ID is already used';
    END IF;
    SELECT * INTO account FROM pos_sale_accounts WHERE id=sale AND distributor_id=tenant;
    IF NOT FOUND OR amount IS NULL OR amount<=0 OR amount<>round(amount,4) OR amount>account.total-account.paid
    THEN RAISE EXCEPTION 'Payment must be positive and cannot exceed the outstanding balance'; END IF;
    INSERT INTO pos_sale_payments(id,distributor_id,sale_id,amount,method) VALUES(request_id,tenant,sale,amount,method);
    RETURN request_id;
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

COMMIT;
