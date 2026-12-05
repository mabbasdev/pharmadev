BEGIN;

ALTER TABLE purchase_settlements DROP CONSTRAINT purchase_settlements_method_check;
ALTER TABLE purchase_settlements ADD CHECK(method IN ('Cash','Bank transfer','Card','Mobile','Other'));

CREATE FUNCTION purchase_delivery_suffix(part bigint) RETURNS text
LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE suffix text := '';
BEGIN
  WHILE part>0 LOOP
    part:=part-1;
    suffix:=chr(65+(part%26)::int)||suffix;
    part:=part/26;
  END LOOP;
  RETURN suffix;
END $$;

CREATE VIEW purchase_delivery_parts AS
SELECT i.id,i.distributor_id,i.details->>'orderId' AS order_id,
  row_number() OVER (
    PARTITION BY i.distributor_id,i.details->>'orderId' ORDER BY i.posted_at,i.id
  ) AS part
FROM inventory_documents i
WHERE i.kind='receipt' AND i.details->>'orderId' IS NOT NULL;

CREATE FUNCTION suggested_goods_receipt(tenant uuid, target uuid) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT coalesce((
    SELECT 'GR-'||regexp_replace(o.reference,'^PO[- ]*','','i')||'-'||
      purchase_delivery_suffix(1+(SELECT count(*) FROM purchase_delivery_parts p
        WHERE p.distributor_id=tenant AND p.order_id=target::text))
    FROM inventory_order_drafts o WHERE o.distributor_id=tenant AND o.id=target
  ),next_purchase_reference(tenant,'GR'));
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
      code:=suggested_goods_receipt(tenant,(payload->>'orderId')::uuid);
      IF length(code)>100 OR EXISTS(SELECT 1 FROM inventory_documents
        WHERE distributor_id=tenant AND kind='receipt' AND lower(reference)=lower(code))
      THEN code:=next_purchase_reference(tenant,'GR'); END IF;
    END IF;
    IF EXISTS(SELECT 1 FROM inventory_documents WHERE distributor_id=tenant AND kind='receipt' AND lower(reference)=lower(code))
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

CREATE FUNCTION delete_purchase_drafts(tenant_code text, targets jsonb, reason text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE tenant uuid; draft jsonb;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Distributor unavailable'; END IF;
  IF coalesce(jsonb_array_length(targets),0) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Select between 1 and 100 drafts';
  END IF;
  FOR draft IN SELECT value FROM jsonb_array_elements(targets) LOOP
    PERFORM change_purchase_order(tenant_code,(draft->>'id')::uuid,(draft->>'version')::timestamptz,
      'delete',jsonb_build_object('reason',reason));
  END LOOP;
END $$;

COMMIT;
