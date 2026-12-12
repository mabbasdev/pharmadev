BEGIN;

CREATE TABLE pharmadev_offline_checkout (
  sale_id uuid PRIMARY KEY,
  distributor_id uuid NOT NULL REFERENCES distributors(id),
  actor_id text NOT NULL,
  payload jsonb NOT NULL,
  currency text NOT NULL,
  recorded_at timestamptz NOT NULL,
  state text NOT NULL CHECK (state IN ('local','review','posted')),
  detail text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON pharmadev_offline_checkout(distributor_id,state,recorded_at);

CREATE FUNCTION pharmadev_offline_sale_date() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('pharmadev.offline_sale',true)=NEW.id::text THEN
    NEW.posted_at:=nullif(current_setting('pharmadev.offline_posted_at',true),'')::timestamptz;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER pharmadev_offline_sale_date BEFORE INSERT ON inventory_documents
FOR EACH ROW WHEN (NEW.kind='sale') EXECUTE FUNCTION pharmadev_offline_sale_date();

CREATE FUNCTION pharmadev_offline_invoice_ref() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('pharmadev.offline_sale',true)=NEW.sale_id::text THEN
    NEW.invoice_number:='OFF-'||upper(NEW.sale_id::text);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER pharmadev_offline_invoice_ref BEFORE INSERT ON sale_invoice_numbers
FOR EACH ROW EXECUTE FUNCTION pharmadev_offline_invoice_ref();

CREATE FUNCTION pharmadev_checkout_local(tenant_code text,request_id uuid,actor text,payload jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE tenant uuid; curr text; recorded timestamptz; output jsonb; prior pharmadev_offline_checkout%ROWTYPE;
BEGIN
  IF payload->>'payment' IS DISTINCT FROM 'cash'
    OR coalesce(jsonb_array_length(payload->'previousPayments'),0)<>0
    OR EXISTS(SELECT 1 FROM jsonb_array_elements(payload->'items') item WHERE item ? 'rememberPrice') THEN
    RAISE EXCEPTION 'Offline checkout supports cash sales without older invoice payments or saved prices';
  END IF;
  SELECT id,currency INTO STRICT tenant,curr FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT * INTO prior FROM pharmadev_offline_checkout WHERE sale_id=request_id;
  IF FOUND THEN
    IF (prior.distributor_id,prior.actor_id,prior.payload) IS DISTINCT FROM (tenant,actor,payload)
    THEN RAISE EXCEPTION 'This offline sale ID already belongs to a different checkout'; END IF;
  ELSIF EXISTS(SELECT FROM inventory_documents WHERE id=request_id) THEN
    RAISE EXCEPTION 'The invoice ID exists outside offline checkout';
  END IF;
  recorded:=coalesce(prior.recorded_at,clock_timestamp());
  PERFORM set_config('pharmadev.offline_sale',request_id::text,true);
  PERFORM set_config('pharmadev.offline_posted_at',recorded::text,true);
  output:=post_pos_checkout(tenant_code,request_id,payload);
  INSERT INTO pharmadev_offline_checkout(sale_id,distributor_id,actor_id,payload,currency,recorded_at,state)
  VALUES(request_id,tenant,actor,payload,curr,recorded,'local') ON CONFLICT(sale_id) DO NOTHING;
  RETURN output||jsonb_build_object('invoice','OFF-'||upper(request_id::text));
END;
$$;

CREATE FUNCTION pharmadev_import_offline_checkout(tenant_code text,request_id uuid,actor text,checkout jsonb,original_currency text,recorded timestamptz)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE tenant uuid; curr text; name text; access_role text; seller_id text; previous pharmadev_offline_checkout%ROWTYPE;
BEGIN
  IF checkout->>'payment' IS DISTINCT FROM 'cash'
    OR coalesce(jsonb_array_length(checkout->'previousPayments'),0)<>0
    OR EXISTS(SELECT 1 FROM jsonb_array_elements(checkout->'items') item WHERE item ? 'rememberPrice') THEN
    RAISE EXCEPTION 'Unsupported offline checkout';
  END IF;
  SELECT id,currency INTO STRICT tenant,curr FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT * INTO previous FROM pharmadev_offline_checkout WHERE sale_id=request_id;
  IF FOUND AND (previous.distributor_id,previous.actor_id,previous.payload,previous.currency,previous.recorded_at)
    IS DISTINCT FROM (tenant,actor,checkout,original_currency,recorded) THEN
    RAISE EXCEPTION 'This offline sale ID already belongs to a different checkout';
  END IF;
  IF previous.state='posted' THEN RETURN 'posted'; END IF;

  INSERT INTO pharmadev_offline_checkout(sale_id,distributor_id,actor_id,payload,currency,recorded_at,state)
  VALUES(request_id,tenant,actor,checkout,original_currency,recorded,'review') ON CONFLICT(sale_id) DO NOTHING;

  BEGIN
    SELECT u.name,a.role,s.user_id INTO name,access_role,seller_id
    FROM pharmadev_auth_user u JOIN pharmadev_access_account a ON a.user_id=u.id
    LEFT JOIN pharmadev_sellers s ON s.user_id=u.id
    WHERE u.id=actor AND a.revoked_at IS NULL AND s.archived_at IS NULL AND (s.user_id IS NULL OR s.distributor_id=tenant);
    IF access_role IS DISTINCT FROM 'staff' THEN RAISE EXCEPTION 'The original operator is unavailable'; END IF;
    IF curr<>original_currency THEN RAISE EXCEPTION 'The workspace currency changed'; END IF;
    IF seller_id IS NOT NULL THEN PERFORM pharmadev_assert_seller_sale(tenant_code,actor,request_id,true); END IF;
    IF EXISTS(SELECT 1 FROM inventory_documents WHERE id=request_id) THEN RAISE EXCEPTION 'The invoice ID exists outside offline sync'; END IF;
    PERFORM set_config('pharmadev.invoice_issuer',name,true),set_config('pharmadev.document_operator',actor,true),
      set_config('pharmadev.offline_sale',request_id::text,true),set_config('pharmadev.offline_posted_at',recorded::text,true);
    PERFORM post_pos_checkout(tenant_code,request_id,checkout);
    UPDATE pharmadev_offline_checkout SET state='posted',detail=NULL,updated_at=now() WHERE sale_id=request_id;
    RETURN 'posted';
  EXCEPTION WHEN raise_exception OR check_violation OR foreign_key_violation THEN
    UPDATE pharmadev_offline_checkout SET state='review',detail=left(SQLERRM,300),updated_at=now() WHERE sale_id=request_id;
    RETURN 'review';
  END;
END;
$$;

COMMIT;
