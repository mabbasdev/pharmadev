BEGIN;

CREATE TABLE goods_receipt_drafts (
  id uuid PRIMARY KEY,
  distributor_id uuid NOT NULL REFERENCES distributors(id),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object' AND NOT (payload ? 'payment')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  discarded_at timestamptz,
  posted_at timestamptz,
  CHECK (discarded_at IS NULL OR posted_at IS NULL)
);
CREATE INDEX goods_receipt_drafts_active ON goods_receipt_drafts(distributor_id,created_at DESC)
  WHERE discarded_at IS NULL AND posted_at IS NULL;

CREATE FUNCTION save_goods_receipt_draft(tenant_code text, request_id uuid, draft jsonb) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE tenant uuid; existing goods_receipt_drafts%ROWTYPE;
BEGIN
  SELECT id INTO STRICT tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  IF draft ? 'payment' THEN RAISE EXCEPTION 'Leave the payment blank to save a receipt draft'; END IF;
  SELECT * INTO existing FROM goods_receipt_drafts WHERE id=request_id;
  IF FOUND THEN
    IF existing.distributor_id=tenant AND existing.payload=draft AND existing.discarded_at IS NULL AND existing.posted_at IS NULL
    THEN RETURN; END IF;
    RAISE EXCEPTION 'This receipt draft is unavailable';
  END IF;
  IF EXISTS (SELECT 1 FROM inventory_documents WHERE id=request_id)
  THEN RAISE EXCEPTION 'This receipt is already posted'; END IF;
  INSERT INTO goods_receipt_drafts(id,distributor_id,payload) VALUES(request_id,tenant,draft);
END $$;

CREATE FUNCTION discard_goods_receipt_draft(tenant_code text, target uuid) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE tenant uuid;
BEGIN
  SELECT id INTO STRICT tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  UPDATE goods_receipt_drafts SET discarded_at=coalesce(discarded_at,clock_timestamp())
    WHERE id=target AND distributor_id=tenant AND posted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM inventory_documents WHERE id=target);
  IF NOT FOUND THEN RAISE EXCEPTION 'Only unposted receipt drafts can be deleted'; END IF;
END $$;

CREATE FUNCTION post_saved_goods_receipt(tenant_code text, target uuid, received_on date) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE tenant uuid; draft goods_receipt_drafts%ROWTYPE;
BEGIN
  SELECT id INTO STRICT tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT * INTO draft FROM goods_receipt_drafts WHERE id=target AND distributor_id=tenant AND discarded_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'This receipt draft is unavailable'; END IF;
  IF draft.posted_at IS NOT NULL THEN RETURN; END IF;
  IF received_on IS NULL THEN RAISE EXCEPTION 'Choose the actual received date'; END IF;
  PERFORM post_goods_receipt(tenant_code,target,draft.payload||jsonb_build_object('receivedOn',received_on));
  UPDATE goods_receipt_drafts SET posted_at=clock_timestamp() WHERE id=target;
END $$;

CREATE FUNCTION post_new_goods_receipt(tenant_code text, request_id uuid, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM id FROM distributors WHERE code=tenant_code FOR UPDATE;
  IF EXISTS (SELECT 1 FROM goods_receipt_drafts WHERE id=request_id)
  THEN RAISE EXCEPTION 'Open the saved draft to post these goods'; END IF;
  RETURN post_goods_receipt(tenant_code,request_id,payload);
END $$;

COMMIT;
