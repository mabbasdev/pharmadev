BEGIN;

CREATE FUNCTION suggested_vendor_receipt(tenant uuid) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT 'VEND-' || lpad(next_value,greatest(3,length(next_value)),'0')
  FROM (SELECT (coalesce(max(substring(code FROM '[0-9]+$')::numeric),0)+1)::text AS next_value
  FROM (
    SELECT reference AS code FROM inventory_documents WHERE distributor_id=tenant AND kind='receipt'
    UNION ALL
    SELECT payload->>'reference' FROM goods_receipt_drafts
      WHERE distributor_id=tenant AND posted_at IS NULL AND discarded_at IS NULL
  ) references_in_use
  WHERE code ~* '^VEND-[0-9]{1,18}$') numbering;
$$;

CREATE OR REPLACE FUNCTION post_goods_receipt(tenant_code text, request uuid, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE tenant uuid; code text; prior inventory_documents%ROWTYPE; posted jsonb;
  amount numeric := coalesce((payload->'payment'->>'amount')::numeric,0);
  method text := payload->'payment'->>'method';
BEGIN
  SELECT id INTO tenant FROM distributors WHERE distributors.code=tenant_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Distributor unavailable'; END IF;
  SELECT * INTO prior FROM inventory_documents WHERE id=request;
  code:=nullif(btrim(payload->>'reference'),'');
  IF FOUND THEN
    code:=coalesce(code,prior.reference);
  ELSE
    IF code IS NULL THEN
      code:=CASE WHEN payload->>'mode'='purchase' AND nullif(btrim(payload->>'vendorName'),'') IS NOT NULL
        THEN suggested_vendor_receipt(tenant) ELSE suggested_goods_receipt(tenant,(payload->>'orderId')::uuid) END;
      IF length(code)>100 OR EXISTS(SELECT 1 FROM inventory_documents
        WHERE distributor_id=tenant AND kind='receipt' AND lower(reference)=lower(code))
      THEN code:=next_purchase_reference(tenant,'GR'); END IF;
    END IF;
    IF EXISTS(SELECT 1 FROM inventory_documents WHERE distributor_id=tenant AND kind='receipt' AND lower(reference)=lower(code))
      OR EXISTS(SELECT 1 FROM goods_receipt_drafts WHERE distributor_id=tenant AND id<>request
        AND posted_at IS NULL AND discarded_at IS NULL AND lower(goods_receipt_drafts.payload->>'reference')=lower(code))
    THEN RAISE EXCEPTION 'That goods receipt code already exists. Choose a different code'; END IF;
  END IF;
  IF amount<0 OR amount<>round(amount,4) OR (amount>0 AND
    (payload->>'mode' IS DISTINCT FROM 'purchase' OR method IS NULL OR method NOT IN ('Cash','Bank transfer','Card','Mobile','Other')))
  THEN RAISE EXCEPTION 'Enter a valid payment for this delivery'; END IF;
  posted:=post_inventory_document(tenant_code,request,'receipt',payload||jsonb_build_object('reference',code));
  IF amount>0 THEN
    PERFORM record_purchase_settlement(tenant_code,request,request,amount,method,false);
  END IF;
  RETURN posted;
END $$;

CREATE OR REPLACE FUNCTION save_goods_receipt_draft(tenant_code text, request_id uuid, draft jsonb) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE tenant uuid; existing goods_receipt_drafts%ROWTYPE; code text := nullif(btrim(draft->>'reference'),'');
  vendor boolean := draft->>'mode'='purchase' AND nullif(btrim(draft->>'vendorName'),'') IS NOT NULL;
BEGIN
  SELECT id INTO STRICT tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  IF draft ? 'payment' THEN RAISE EXCEPTION 'Leave the payment blank to save a receipt draft'; END IF;
  SELECT * INTO existing FROM goods_receipt_drafts WHERE id=request_id;
  IF FOUND THEN
    IF existing.distributor_id=tenant AND (existing.payload=draft OR (vendor AND code IS NULL AND existing.payload-'reference'=draft-'reference')) AND existing.discarded_at IS NULL AND existing.posted_at IS NULL
    THEN RETURN; END IF;
    RAISE EXCEPTION 'This receipt draft is unavailable';
  END IF;
  IF EXISTS (SELECT 1 FROM inventory_documents WHERE id=request_id)
  THEN RAISE EXCEPTION 'This receipt is already posted'; END IF;
  IF vendor AND code IS NULL THEN
    code:=suggested_vendor_receipt(tenant);
    draft:=draft||jsonb_build_object('reference',code);
  END IF;
  IF code IS NOT NULL AND (EXISTS (SELECT 1 FROM inventory_documents
      WHERE distributor_id=tenant AND kind='receipt' AND lower(reference)=lower(code))
    OR EXISTS (SELECT 1 FROM goods_receipt_drafts
      WHERE distributor_id=tenant AND discarded_at IS NULL AND posted_at IS NULL AND lower(payload->>'reference')=lower(code))) THEN
    RAISE EXCEPTION 'That goods receipt code already exists. Choose a different code';
  END IF;
  INSERT INTO goods_receipt_drafts(id,distributor_id,payload) VALUES(request_id,tenant,draft);
END $$;

COMMIT;
