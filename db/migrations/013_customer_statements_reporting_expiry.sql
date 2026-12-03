BEGIN;

ALTER TABLE medicine_categories ADD COLUMN description text NOT NULL DEFAULT '',
  ADD COLUMN image text NOT NULL DEFAULT '';
CREATE FUNCTION save_medicine_category(tenant_code text, category uuid, operation text, title text, summary text, photo text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE tenant uuid; changed uuid;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  IF tenant IS NULL THEN RAISE EXCEPTION 'Distributor unavailable'; END IF;
  IF operation='delete' THEN
    IF EXISTS(SELECT 1 FROM medicines WHERE distributor_id=tenant AND category_id=category)
    THEN RAISE EXCEPTION 'Reassign the medicines in this category before deleting it.'; END IF;
    DELETE FROM medicine_categories WHERE distributor_id=tenant AND id=category RETURNING id INTO changed;
  ELSE
    IF nullif(btrim(title),'') IS NULL THEN RAISE EXCEPTION 'Enter the category name'; END IF;
    IF EXISTS(SELECT 1 FROM medicine_categories WHERE distributor_id=tenant AND lower(name)=lower(title) AND id<>category)
    THEN RAISE EXCEPTION 'A category with that name already exists'; END IF;
    IF operation='create' THEN
      INSERT INTO medicine_categories(id,distributor_id,name,description,image)
      VALUES(category,tenant,title,summary,coalesce(photo,'')) ON CONFLICT(id) DO NOTHING RETURNING id INTO changed;
    ELSIF operation='update' THEN
      UPDATE medicine_categories SET name=title,description=summary,image=coalesce(photo,image)
      WHERE distributor_id=tenant AND id=category RETURNING id INTO changed;
    END IF;
  END IF;
  IF changed IS NULL THEN RAISE EXCEPTION 'Category unavailable'; END IF;
  RETURN changed;
END;
$$;

ALTER TABLE pos_customers ADD COLUMN archived_at timestamptz;
CREATE FUNCTION block_archived_customer_sale() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind='sale' AND EXISTS(SELECT 1 FROM pos_customers c WHERE c.distributor_id=NEW.distributor_id
     AND c.id::text=NEW.details->>'customerId' AND c.archived_at IS NOT NULL)
  THEN RAISE EXCEPTION 'This customer has been archived'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER archived_customer_checkout BEFORE INSERT ON inventory_documents
  FOR EACH ROW EXECUTE FUNCTION block_archived_customer_sale();
CREATE TABLE customer_transaction_preferences (
  distributor_id uuid NOT NULL REFERENCES distributors(id),
  profile_id uuid NOT NULL,
  hidden_columns jsonb NOT NULL,
  PRIMARY KEY(distributor_id,profile_id)
);

CREATE TABLE customer_statement_links (
  token_hash text PRIMARY KEY,
  distributor_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  statement jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '30 days',
  revoked_at timestamptz,
  FOREIGN KEY(distributor_id,customer_id) REFERENCES pos_customers(distributor_id,id)
);
CREATE INDEX customer_statement_profile ON customer_statement_links(distributor_id,customer_id,created_at DESC);

-- Capture accruals, collections, credits and payouts in one chronological ledger.
CREATE VIEW customer_account_entries AS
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
SELECT p.id::text||':payment',s.id,s.distributor_id,s.customer_id,s.currency,p.posted_at,s.reference,'Payment',0,p.amount,p.method,1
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
SELECT r.document_id::text||':credit',s.id,s.distributor_id,s.customer_id,s.currency,i.posted_at,s.reference,'Reversal',0,(s.result->>'total')::numeric,NULL,2
FROM sales s JOIN sale_reversals r ON r.sale_id=s.id JOIN inventory_documents i ON i.id=r.document_id
UNION ALL
SELECT r.document_id::text||':payout',s.id,s.distributor_id,s.customer_id,s.currency,i.posted_at,s.reference,'Refund payout',
  r.refunded_amount,0,r.method,3
FROM sales s JOIN sale_reversals r ON r.sale_id=s.id JOIN inventory_documents i ON i.id=r.document_id WHERE r.refunded_amount>0;

CREATE VIEW operations_report_entries AS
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
       w.name,coalesce(s.name,''),0,0,p.amount,'purchases'
FROM inventory_documents i JOIN warehouses w ON w.id=i.warehouse_id
LEFT JOIN suppliers s ON s.distributor_id=i.distributor_id AND s.id::text=i.details->>'supplierId'
CROSS JOIN LATERAL (SELECT coalesce(sum(quantity_received*unit_cost),0) AS amount FROM inventory_cost_layers l
  WHERE l.distributor_id=i.distributor_id AND l.receipt_id=i.id) p
WHERE i.kind='receipt' AND i.details->>'mode'='purchase';

CREATE TABLE expiry_notification_settings (
  distributor_id uuid PRIMARY KEY REFERENCES distributors(id),
  email_enabled boolean NOT NULL DEFAULT false,
  recipient text NOT NULL DEFAULT '',
  lead_days int NOT NULL DEFAULT 30 CHECK(lead_days BETWEEN 1 AND 180)
);
CREATE TABLE workspace_notification_reads (
  distributor_id uuid NOT NULL REFERENCES distributors(id),
  alert_key text NOT NULL,
  PRIMARY KEY(distributor_id,alert_key)
);
CREATE TABLE expiry_email_attempts (
  distributor_id uuid NOT NULL REFERENCES distributors(id),
  business_day date NOT NULL,
  attempt uuid NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz,
  PRIMARY KEY(distributor_id,business_day)
);

COMMIT;
