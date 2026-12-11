BEGIN;

ALTER TABLE pos_customers ADD COLUMN created_by text REFERENCES pharmadev_auth_user(id) ON DELETE SET NULL;
CREATE INDEX ON pos_customers(distributor_id,created_by,joined_at DESC) WHERE archived_at IS NULL AND deleted_at IS NULL;

CREATE TABLE pharmadev_sale_notices (
  sale_id uuid NOT NULL REFERENCES inventory_documents(id),
  recipient_id text NOT NULL REFERENCES pharmadev_auth_user(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  emailed_at timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  attempt_id uuid,
  PRIMARY KEY (sale_id,recipient_id)
);
CREATE INDEX pharmadev_sale_notices_inbox ON pharmadev_sale_notices(recipient_id,created_at DESC);
CREATE INDEX pharmadev_sale_notices_pending ON pharmadev_sale_notices(next_attempt_at) WHERE emailed_at IS NULL;

CREATE FUNCTION pharmadev_notify_sale() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor text;
BEGIN
  IF NEW.sale_id::text=current_setting('pharmadev.replacement_id',true) THEN RETURN NEW; END IF;
  SELECT i.operator_user_id INTO actor FROM inventory_documents i WHERE i.id=NEW.sale_id AND i.kind='sale';
  IF actor IS NULL THEN RETURN NEW; END IF;

  INSERT INTO pharmadev_sale_notices(sale_id,recipient_id)
  SELECT NEW.sale_id,a.user_id FROM pharmadev_access_account a
  LEFT JOIN pharmadev_sellers seller ON seller.user_id=a.user_id
  WHERE a.role='staff' AND a.revoked_at IS NULL
    AND (seller.user_id IS NULL OR (seller.user_id=actor AND seller.distributor_id=NEW.distributor_id AND seller.archived_at IS NULL))
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER pharmadev_notify_sale AFTER INSERT ON sale_invoice_numbers
FOR EACH ROW EXECUTE FUNCTION pharmadev_notify_sale();

COMMIT;
