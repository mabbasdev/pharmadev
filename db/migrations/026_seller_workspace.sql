BEGIN;

CREATE TABLE pharmadev_sellers (
  user_id text PRIMARY KEY REFERENCES pharmadev_access_account(user_id) ON DELETE RESTRICT,
  distributor_id uuid NOT NULL REFERENCES distributors(id),
  phone text NOT NULL DEFAULT '',
  archived_at timestamptz
);
CREATE INDEX ON pharmadev_sellers(distributor_id);
CREATE TABLE pharmadev_seller_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES pharmadev_sellers(user_id),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 240),
  completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON pharmadev_seller_tasks(user_id,created_at DESC);

CREATE TABLE pharmadev_seller_shares (
  token_hash text PRIMARY KEY CHECK (length(token_hash)=64),
  seller_id text NOT NULL REFERENCES pharmadev_sellers(user_id),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON pharmadev_seller_shares(seller_id,created_at DESC);

ALTER TABLE inventory_documents ADD COLUMN operator_user_id text, ADD COLUMN operator_name text;
CREATE INDEX ON inventory_documents(distributor_id,operator_user_id,posted_at DESC) WHERE kind='sale';
CREATE FUNCTION pharmadev_record_document_operator() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind='sale' AND NEW.id::text=current_setting('pharmadev.replacement_id',true) THEN
    NEW.operator_user_id := nullif(current_setting('pharmadev.replacement_operator',true),'');
    NEW.operator_name := nullif(current_setting('pharmadev.replacement_operator_name',true),'');
  ELSE
    NEW.operator_user_id := nullif(current_setting('pharmadev.document_operator',true),'');
    NEW.operator_name := nullif(current_setting('pharmadev.invoice_issuer',true),'');
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER pharmadev_document_operator BEFORE INSERT ON inventory_documents
FOR EACH ROW WHEN (NEW.kind IN ('sale','sale_reversal'))
EXECUTE FUNCTION pharmadev_record_document_operator();

-- Verify scope within the same transaction as the stock or payment update.
CREATE FUNCTION pharmadev_assert_seller_sale(p_code text,p_actor text,p_id uuid,p_new boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE target inventory_documents%ROWTYPE;
BEGIN
  PERFORM 1 FROM pharmadev_sellers seller
    JOIN pharmadev_access_account a ON a.user_id=seller.user_id
    JOIN distributors d ON d.id=seller.distributor_id
    WHERE seller.user_id=p_actor AND d.code=p_code AND seller.archived_at IS NULL
      AND a.role='staff' AND a.revoked_at IS NULL
      AND EXISTS(SELECT FROM pharmadev_client_access WHERE singleton AND NOT suspended) FOR SHARE OF seller,a;
  IF NOT FOUND THEN RAISE EXCEPTION 'Seller access is unavailable.'; END IF;
  SELECT * INTO target FROM inventory_documents WHERE id=p_id;
  IF p_new AND NOT FOUND THEN RETURN; END IF;
  IF NOT FOUND OR target.kind<>'sale' OR target.operator_user_id IS DISTINCT FROM p_actor
    OR NOT EXISTS(SELECT FROM distributors WHERE id=target.distributor_id AND code=p_code) THEN
    RAISE EXCEPTION 'Sale is unavailable.';
  END IF;
END;
$$;

COMMIT;
