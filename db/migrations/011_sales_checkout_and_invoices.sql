BEGIN;

CREATE TABLE invoice_settings (
    distributor_id uuid PRIMARY KEY REFERENCES distributors(id),
    appearance jsonb NOT NULL
);

CREATE TABLE sale_invoice_numbers (
    distributor_id uuid NOT NULL,
    sale_id uuid PRIMARY KEY,
    period text NOT NULL,
    ordinal bigint NOT NULL CHECK (ordinal > 0),
    invoice_number text NOT NULL,
    appearance jsonb,
    archived_at timestamptz,
    UNIQUE(distributor_id,period,ordinal),
    UNIQUE(distributor_id,invoice_number),
    FOREIGN KEY(distributor_id,sale_id) REFERENCES inventory_documents(distributor_id,id)
);

WITH ordered AS (
    SELECT distributor_id,id,to_char(posted_at AT TIME ZONE 'Asia/Karachi','YYMM') AS period,
           row_number() OVER (PARTITION BY distributor_id,date_trunc('month',posted_at AT TIME ZONE 'Asia/Karachi')
                              ORDER BY posted_at,id) AS ordinal
    FROM inventory_documents WHERE kind='sale'
)
INSERT INTO sale_invoice_numbers(distributor_id,sale_id,period,ordinal,invoice_number)
SELECT distributor_id,id,period,ordinal,'PH'||period||'-'||lpad(ordinal::text,greatest(4,length(ordinal::text)),'0') FROM ordered;

CREATE TABLE sale_table_preferences (
    distributor_id uuid NOT NULL REFERENCES distributors(id),
    profile_id uuid NOT NULL,
    hidden_columns jsonb NOT NULL,
    PRIMARY KEY(distributor_id,profile_id)
);

ALTER TABLE inventory_documents DROP CONSTRAINT inventory_documents_kind_check;
ALTER TABLE inventory_documents ADD CONSTRAINT inventory_documents_kind_check
    CHECK (kind IN ('receipt','adjustment','dispatch','transfer_receipt','transfer_return','sale','stock_count','sale_reversal'));

CREATE TABLE sale_reversals (
    distributor_id uuid NOT NULL,
    sale_id uuid PRIMARY KEY,
    document_id uuid NOT NULL UNIQUE,
    reason text NOT NULL,
    refunded_amount numeric(26,4) NOT NULL CHECK (refunded_amount >= 0),
    method text CHECK (method IN ('cash','card','mobile')),
    FOREIGN KEY(distributor_id,sale_id) REFERENCES inventory_documents(distributor_id,id),
    FOREIGN KEY(distributor_id,document_id) REFERENCES inventory_documents(distributor_id,id)
);
CREATE TRIGGER sale_reversals_immutable BEFORE UPDATE OR DELETE ON sale_reversals
    FOR EACH ROW EXECUTE FUNCTION prevent_inventory_rewrite();

-- Keep the previous quote and balance functions for existing records. New quotes
-- round the cumulative line net so the printed lines reconcile with the invoice.
ALTER FUNCTION quote_inventory_sale(uuid,uuid,jsonb) RENAME TO quote_inventory_sale_precise;
CREATE FUNCTION quote_inventory_sale(tenant uuid, storage uuid, payload jsonb)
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
    RETURN quoted||jsonb_build_object('lines',lines,'net',net::text,'tax',tax::text,'total',(net+tax)::text,
                                    'profit',CASE WHEN cost IS NOT NULL THEN (net-cost)::text END);
END;
$$;

ALTER FUNCTION record_pos_payment(text,uuid,uuid,numeric,text,uuid) RENAME TO record_pos_payment_base;
CREATE FUNCTION record_pos_payment(tenant_code text, request_id uuid, sale uuid, amount numeric, method text, customer uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE tenant uuid; balance_due numeric;
BEGIN
    SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
    IF EXISTS (SELECT 1 FROM sale_reversals WHERE sale_id=sale AND distributor_id=tenant)
    THEN RAISE EXCEPTION 'This sale has been reversed'; END IF;
    IF amount<>round(amount,2) AND NOT EXISTS(SELECT 1 FROM pos_sale_payments p WHERE p.id=request_id AND p.distributor_id=tenant) THEN
        SELECT a.total-a.paid INTO balance_due FROM pos_sale_accounts a WHERE a.id=sale AND a.distributor_id=tenant;
        IF amount IS DISTINCT FROM balance_due THEN RAISE EXCEPTION 'Enter payment to two decimal places'; END IF;
    END IF;
    RETURN record_pos_payment_base(tenant_code,request_id,sale,amount,method,customer);
END;
$$;

ALTER FUNCTION post_pos_checkout(text,uuid,jsonb) RENAME TO post_pos_checkout_base;
CREATE FUNCTION post_pos_checkout(tenant_code text, request_id uuid, payload jsonb)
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
        INTO previous FROM pos_sale_accounts a JOIN inventory_documents i ON i.id=a.id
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

CREATE FUNCTION manage_pos_sale(tenant_code text, request_id uuid, sale uuid, operation text, explanation text, refund_method text, restock boolean)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE tenant uuid; original inventory_documents%ROWTYPE; collected numeric; already_reversed boolean;
BEGIN
    SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
    SELECT * INTO original FROM inventory_documents WHERE distributor_id=tenant AND id=sale AND kind='sale';
    IF NOT FOUND THEN RAISE EXCEPTION 'Sale is unavailable'; END IF;
    IF btrim(coalesce(explanation,''))='' OR operation NOT IN ('refund','delete')
    THEN RAISE EXCEPTION 'Enter a reason for this action'; END IF;
    IF EXISTS (SELECT 1 FROM sale_reversals WHERE sale_id=sale AND document_id=request_id) THEN RETURN sale; END IF;
    already_reversed := EXISTS (SELECT 1 FROM sale_reversals WHERE sale_id=sale);
    IF EXISTS (SELECT 1 FROM sale_invoice_numbers WHERE sale_id=sale AND archived_at IS NOT NULL) THEN
        IF operation='delete' THEN RETURN sale; END IF;
        RAISE EXCEPTION 'Sale is archived';
    END IF;
    SELECT paid INTO collected FROM pos_sale_accounts WHERE id=sale AND distributor_id=tenant;
    IF operation='refund' AND (already_reversed OR collected<=0 OR refund_method IS NULL OR refund_method NOT IN ('cash','card','mobile'))
    THEN RAISE EXCEPTION 'This sale has no refundable payment or has already been reversed'; END IF;
    IF operation='delete' AND NOT already_reversed AND collected>0
    THEN RAISE EXCEPTION 'Refund the recorded payment before deleting this sale'; END IF;
    IF NOT already_reversed THEN
        IF restock AND NOT EXISTS (SELECT 1 FROM warehouses WHERE distributor_id=tenant AND id=original.warehouse_id AND active AND archived_at IS NULL)
        THEN RAISE EXCEPTION 'The selling warehouse must be active to return stock'; END IF;
        INSERT INTO inventory_documents(id,distributor_id,kind,warehouse_id,currency,reference,details,result)
        SELECT request_id,tenant,'sale_reversal',original.warehouse_id,original.currency,invoice_number,
               jsonb_build_object('saleId',sale,'reason',explanation,'operation',operation,'restocked',restock),
               jsonb_build_object('net',-(original.result->>'net')::numeric,'cost',CASE WHEN restock THEN -(original.result->>'cost')::numeric ELSE 0 END,
                                  'profit',CASE WHEN restock THEN -(original.result->>'profit')::numeric ELSE -(original.result->>'net')::numeric END)
        FROM sale_invoice_numbers WHERE sale_id=sale AND distributor_id=tenant;
        IF restock THEN
            INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
            SELECT tenant,request_id,warehouse_id,layer_id,-quantity_delta FROM inventory_ledger
            WHERE distributor_id=tenant AND document_id=sale;
        END IF;
        INSERT INTO sale_reversals(distributor_id,sale_id,document_id,reason,refunded_amount,method)
        VALUES(tenant,sale,request_id,explanation,collected,CASE WHEN collected>0 THEN refund_method END);
    END IF;
    IF operation='delete' THEN UPDATE sale_invoice_numbers SET archived_at=clock_timestamp() WHERE sale_id=sale; END IF;
    RETURN sale;
END;
$$;

COMMIT;
