BEGIN;

ALTER TABLE pos_customers ADD COLUMN joined_at timestamptz, ADD COLUMN customer_code text,
  ADD COLUMN license_number text NOT NULL DEFAULT '';
-- Use the earliest recorded customer entry for records created before this migration.
UPDATE pos_customers c SET joined_at = coalesce(
  (SELECT min(h.recorded_at) FROM pos_customer_history h WHERE (h.distributor_id,h.customer_id)=(c.distributor_id,c.id)),
  statement_timestamp());
CREATE SEQUENCE customer_code_number;
SELECT setval('customer_code_number', greatest(count(*),1), count(*)>0) FROM pos_customers;
WITH identities AS (
  SELECT id,row_number() OVER (ORDER BY joined_at,id) AS ordinal FROM pos_customers
)
UPDATE pos_customers c SET customer_code = 'C-' || i.ordinal || '-' || to_char(c.joined_at AT TIME ZONE 'Asia/Karachi','YYMMDD')
FROM identities i WHERE i.id=c.id;
ALTER TABLE pos_customers ALTER COLUMN joined_at SET NOT NULL, ALTER COLUMN joined_at SET DEFAULT clock_timestamp(),
  ALTER COLUMN customer_code SET NOT NULL, ADD UNIQUE (distributor_id,customer_code),
  ADD CHECK (length(license_number)<=100 AND (kind='pharmacy' OR license_number=''));

CREATE FUNCTION assign_customer_code() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.customer_code := 'C-' || nextval('customer_code_number') || '-' || to_char(NEW.joined_at AT TIME ZONE 'Asia/Karachi','YYMMDD');
  RETURN NEW;
END;
$$;
CREATE TRIGGER pos_customer_joining_code BEFORE INSERT ON pos_customers
FOR EACH ROW EXECUTE FUNCTION assign_customer_code();

CREATE TABLE operator_profiles (
  distributor_id uuid NOT NULL REFERENCES distributors(id),
  profile_id uuid NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  PRIMARY KEY(distributor_id,profile_id)
);

CREATE TABLE delivery_riders (
  id uuid PRIMARY KEY,
  distributor_id uuid NOT NULL REFERENCES distributors(id),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  phone text NOT NULL,
  email text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  cnic text NOT NULL DEFAULT '',
  license_number text NOT NULL DEFAULT '',
  license_expires_on date,
  vehicle text NOT NULL DEFAULT '',
  emergency_contact text NOT NULL DEFAULT '',
  verified boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  share_hash text UNIQUE,
  share_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(distributor_id,id)
);

CREATE TABLE delivery_rider_images (
  distributor_id uuid NOT NULL,
  rider_id uuid NOT NULL,
  slot text NOT NULL CHECK (slot IN ('photo','cnic-front','cnic-back','license-front','license-back')),
  mime text NOT NULL CHECK (mime IN ('image/png','image/jpeg','image/webp')),
  image_data bytea NOT NULL CHECK (octet_length(image_data) BETWEEN 1 AND 4194304),
  PRIMARY KEY(distributor_id,rider_id,slot),
  FOREIGN KEY(distributor_id,rider_id) REFERENCES delivery_riders(distributor_id,id)
);

CREATE TABLE sale_rider_assignments (
  sale_id uuid PRIMARY KEY,
  distributor_id uuid NOT NULL,
  rider_id uuid NOT NULL,
  rider_name text NOT NULL,
  rider_phone text NOT NULL,
  assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  delivered_at timestamptz,
  FOREIGN KEY(distributor_id,rider_id) REFERENCES delivery_riders(distributor_id,id),
  FOREIGN KEY(distributor_id,sale_id) REFERENCES inventory_documents(distributor_id,id)
);
CREATE INDEX sale_rider_assignments_rider ON sale_rider_assignments(distributor_id,rider_id);

CREATE FUNCTION assign_sale_rider(tenant_code text, sale_key uuid, rider_key uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE tenant uuid; rider delivery_riders%ROWTYPE;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT * INTO rider FROM delivery_riders WHERE distributor_id=tenant AND id=rider_key AND active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Select an active delivery rider'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM sale_fulfillment_status f
    JOIN sale_invoice_numbers n ON (n.distributor_id,n.sale_id)=(f.distributor_id,f.sale_id)
    JOIN pos_adjusted_accounts a ON (a.distributor_id,a.id)=(f.distributor_id,f.sale_id)
    WHERE f.distributor_id=tenant AND f.sale_id=sale_key AND f.status IN ('pending','dispatched')
      AND n.archived_at IS NULL AND NOT a.fully_returned
      AND NOT EXISTS (SELECT 1 FROM sale_rider_assignments delivered WHERE delivered.sale_id=sale_key AND delivered.delivered_at IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM sale_reversals r WHERE r.sale_id=sale_key)
  ) THEN RAISE EXCEPTION 'Only pending or dispatched sales can be assigned'; END IF;
  INSERT INTO sale_rider_assignments(sale_id,distributor_id,rider_id,rider_name,rider_phone)
  VALUES(sale_key,tenant,rider.id,rider.name,rider.phone)
  ON CONFLICT(sale_id) DO UPDATE SET rider_id=excluded.rider_id,rider_name=excluded.rider_name,rider_phone=excluded.rider_phone,
    assigned_at=clock_timestamp();
END;
$$;

CREATE FUNCTION retain_rider_delivery_completion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE sale_rider_assignments SET delivered_at=coalesce(delivered_at,NEW.updated_at)
  WHERE distributor_id=NEW.distributor_id AND sale_id=NEW.sale_id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER capture_rider_delivery_completion AFTER INSERT OR UPDATE OF status ON sale_fulfillment
FOR EACH ROW WHEN (NEW.status='delivered') EXECUTE FUNCTION retain_rider_delivery_completion();

ALTER TABLE pos_item_refunds ADD COLUMN issued_by text;
CREATE FUNCTION snapshot_credit_issuer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.issued_by := nullif(current_setting('pharmadev.invoice_issuer',true),'');
  RETURN NEW;
END;
$$;
CREATE TRIGGER credit_note_issuer BEFORE INSERT ON pos_item_refunds FOR EACH ROW EXECUTE FUNCTION snapshot_credit_issuer();

ALTER TABLE sale_invoice_numbers ADD COLUMN sales_snapshot jsonb;
CREATE FUNCTION snapshot_sales_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE customer jsonb; expiries jsonb;
BEGIN
  SELECT jsonb_build_object('id',c.customer_code,'phone',c.phone,'address',c.delivery_address,
    'license',CASE WHEN c.kind='pharmacy' THEN c.license_number ELSE '' END)
  INTO customer
  FROM inventory_documents i JOIN pos_customers c ON c.distributor_id=i.distributor_id AND c.id::text=i.details->>'customerId'
  WHERE (i.distributor_id,i.id)=(NEW.distributor_id,NEW.sale_id);
  SELECT jsonb_object_agg(l.id,CASE WHEN NOT b.unbatched AND isfinite(b.expires_on) THEN b.expires_on::text END)
  INTO expiries FROM inventory_ledger g
  JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(g.distributor_id,g.layer_id)
  JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
  WHERE (g.distributor_id,g.document_id)=(NEW.distributor_id,NEW.sale_id);
  NEW.sales_snapshot := jsonb_build_object('customer',customer,'expiries',coalesce(expiries,'{}'::jsonb),
    'issuer',nullif(current_setting('pharmadev.invoice_issuer',true),''));
  RETURN NEW;
END;
$$;
CREATE TRIGGER sale_invoice_details_snapshot BEFORE INSERT ON sale_invoice_numbers
FOR EACH ROW EXECUTE FUNCTION snapshot_sales_invoice();


CREATE FUNCTION advance_rider_delivery(tenant_code text, sale_key uuid, operation text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE tenant uuid; prior text;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT f.status INTO prior FROM sale_fulfillment_status f
  JOIN sale_rider_assignments a ON (a.distributor_id,a.sale_id)=(f.distributor_id,f.sale_id)
  JOIN delivery_riders r ON (r.distributor_id,r.id)=(a.distributor_id,a.rider_id)
  WHERE f.distributor_id=tenant AND f.sale_id=sale_key AND (operation<>'dispatch' OR r.active);
  IF NOT FOUND THEN RAISE EXCEPTION 'Assign an available delivery rider first'; END IF;
  IF operation='dispatch' AND prior IN ('pending','dispatched') THEN
    PERFORM dispatch_pos_sale(tenant_code,sale_key);
  ELSIF (operation='picked_up' AND prior IN ('dispatched','picked_up'))
     OR (operation='delivered' AND prior IN ('picked_up','delivered')) THEN
    PERFORM update_sale_fulfillment(tenant_code,sale_key,operation);
  ELSE RAISE EXCEPTION 'Delivery status changed. Reload and review it before continuing'; END IF;
END;
$$;

CREATE FUNCTION write_delivery_rider(tenant_code text,rider_key uuid,creating boolean,details jsonb,images jsonb,remove_slots text[])
RETURNS void LANGUAGE plpgsql AS $$
DECLARE tenant uuid; affected uuid;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  IF creating THEN
    INSERT INTO delivery_riders(id,distributor_id,name,phone) VALUES(rider_key,tenant,details->>'name',details->>'phone');
  END IF;
  UPDATE delivery_riders SET
    name=details->>'name',phone=details->>'phone',email=details->>'email',address=details->>'address',
    cnic=details->>'cnic',license_number=details->>'license_number',license_expires_on=nullif(details->>'license_expires_on','')::date,
    vehicle=details->>'vehicle',emergency_contact=details->>'emergency_contact',verified=(details->>'verified')::boolean,
    active=(details->>'active')::boolean,
    share_hash=CASE WHEN (details->>'active')::boolean THEN share_hash END,
    share_expires_at=CASE WHEN (details->>'active')::boolean THEN share_expires_at END,
    updated_at=clock_timestamp()
  WHERE distributor_id=tenant AND id=rider_key AND (creating OR updated_at=nullif(details->>'version','')::timestamptz)
  RETURNING id INTO affected;
  IF affected IS NULL THEN RAISE EXCEPTION 'Rider profile changed. Reload before saving'; END IF;
  DELETE FROM delivery_rider_images WHERE distributor_id=tenant AND rider_id=rider_key AND slot=ANY(remove_slots);
  INSERT INTO delivery_rider_images(distributor_id,rider_id,slot,mime,image_data)
  SELECT tenant,rider_key,i.slot,i.mime,decode(i.encoded,'base64') FROM jsonb_to_recordset(images) i(slot text,mime text,encoded text)
  ON CONFLICT(distributor_id,rider_id,slot) DO UPDATE SET mime=excluded.mime,image_data=excluded.image_data;
END;
$$;

COMMIT;
