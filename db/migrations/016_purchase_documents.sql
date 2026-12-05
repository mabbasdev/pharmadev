BEGIN;

-- Historic references are kept as entered. New receipt codes are checked across the distributor.
ALTER TABLE inventory_order_drafts ADD COLUMN ordered_on date;

CREATE FUNCTION next_purchase_reference(tenant uuid, prefix text) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT prefix || '-' || (coalesce(max(substring(reference FROM '[0-9]+$')::numeric),0)+1)::text
  FROM (
    SELECT reference FROM inventory_order_drafts WHERE distributor_id=tenant AND prefix='PO'
    UNION ALL
    SELECT reference FROM inventory_documents WHERE distributor_id=tenant AND kind='receipt' AND prefix='GR'
  ) documents
  WHERE reference ~* ('^' || prefix || '-[0-9]{1,18}$');
$$;

CREATE FUNCTION set_purchase_order_date() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.ordered_on := nullif(current_setting('pharmadev.order_date',true),'')::date;
  RETURN NEW;
END $$;
CREATE TRIGGER set_purchase_order_date BEFORE INSERT ON inventory_order_drafts
  FOR EACH ROW EXECUTE FUNCTION set_purchase_order_date();

CREATE FUNCTION create_purchase_order(tenant_code text, request uuid, payload jsonb) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE tenant uuid; prior inventory_order_drafts%ROWTYPE; code text;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE distributors.code=tenant_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Distributor unavailable'; END IF;
  SELECT * INTO prior FROM inventory_order_drafts WHERE id=request;
  IF FOUND THEN
    IF prior.distributor_id<>tenant THEN RAISE EXCEPTION 'Order reference is already in use'; END IF;
    RETURN;
  END IF;
  code:=coalesce(nullif(btrim(payload->>'reference'),''),next_purchase_reference(tenant,'PO'));
  PERFORM set_config('pharmadev.order_date',coalesce(payload->>'orderedOn',''),true);
  PERFORM edit_inventory_entity(tenant_code,'order',request,payload||jsonb_build_object('reference',code));
  PERFORM set_config('pharmadev.order_date','',true);
END $$;

CREATE FUNCTION post_goods_receipt(tenant_code text, request uuid, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE tenant uuid; code text; prior inventory_documents%ROWTYPE;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE distributors.code=tenant_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Distributor unavailable'; END IF;
  SELECT * INTO prior FROM inventory_documents WHERE id=request;
  code:=nullif(btrim(payload->>'reference'),'');
  IF FOUND THEN
    code:=coalesce(code,prior.reference);
  ELSE
    code:=coalesce(code,next_purchase_reference(tenant,'GR'));
    IF EXISTS(SELECT 1 FROM inventory_documents WHERE distributor_id=tenant AND kind='receipt' AND lower(reference)=lower(code))
    THEN RAISE EXCEPTION 'That goods receipt code already exists. Choose a different code'; END IF;
  END IF;
  RETURN post_inventory_document(tenant_code,request,'receipt',payload||jsonb_build_object('reference',code));
END $$;

CREATE OR REPLACE FUNCTION change_purchase_order(tenant_code text,target uuid,version timestamptz,operation text,payload jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE tenant uuid; previous inventory_order_drafts%ROWTYPE; current_order inventory_order_drafts%ROWTYPE; has_receipts boolean; checked_items jsonb; note text;
BEGIN
  SELECT id INTO tenant FROM distributors WHERE code=tenant_code FOR UPDATE;
  SELECT * INTO previous FROM inventory_order_drafts WHERE distributor_id=tenant AND id=target;
  IF NOT FOUND OR previous.updated_at IS DISTINCT FROM version OR previous.closed_at IS NOT NULL
    THEN RAISE EXCEPTION 'Order changed or is already closed. Reload before continuing'; END IF;
  SELECT EXISTS(SELECT 1 FROM inventory_documents WHERE distributor_id=tenant AND kind='receipt' AND details->>'orderId'=target::text) INTO has_receipts;
  IF operation='edit' THEN
    IF has_receipts THEN RAISE EXCEPTION 'Orders with receipts retain their original quantities and terms'; END IF;
    IF NOT EXISTS(SELECT 1 FROM suppliers WHERE distributor_id=tenant AND id=(payload->>'supplierId')::uuid)
      THEN RAISE EXCEPTION 'Choose a supplier'; END IF;
    SELECT jsonb_agg(e.value||jsonb_build_object('medicineName',m.name,'sku',m.sku,'unit',u.name) ORDER BY e.ordinality)
      INTO checked_items FROM jsonb_array_elements(payload->'items') WITH ORDINALITY e(value,ordinality)
      JOIN medicines m ON m.distributor_id=tenant AND m.id=(e.value->>'medicineId')::uuid AND m.archived_at IS NULL
      JOIN medicine_units u ON u.id=m.base_unit_id AND u.distributor_id=tenant
      WHERE (e.value->>'quantity')::int BETWEEN 1 AND 1000000 AND (e.value->>'unitPrice')::numeric>=0;
    IF checked_items IS NULL OR jsonb_array_length(checked_items)<>jsonb_array_length(payload->'items')
      THEN RAISE EXCEPTION 'Select valid medicines, quantities and prices'; END IF;
    UPDATE inventory_order_drafts SET reference=btrim(payload->>'reference'),supplier_id=(payload->>'supplierId')::uuid,
      ordered_on=coalesce((payload->>'orderedOn')::date,previous.ordered_on),items=checked_items,group_code=NULL,group_name=NULL,updated_at=clock_timestamp() WHERE id=target RETURNING * INTO current_order;
  ELSIF operation IN ('revoke','delete') THEN
    IF operation='delete' AND has_receipts THEN RAISE EXCEPTION 'Orders with receipts can only be revoked'; END IF;
    note:=btrim(coalesce(payload->>'reason',''));
    IF length(note)<3 THEN RAISE EXCEPTION 'Enter a reason'; END IF;
    UPDATE inventory_order_drafts SET closed_at=clock_timestamp(),close_action=operation,updated_at=clock_timestamp()
      WHERE id=target RETURNING * INTO current_order;
  ELSE RAISE EXCEPTION 'Unknown order change';
  END IF;
  INSERT INTO purchase_order_history(distributor_id,order_id,action,reason,snapshot)
    VALUES(tenant,target,CASE operation WHEN 'edit' THEN 'Edited' WHEN 'revoke' THEN 'Revoked' ELSE 'Deleted' END,
      note,to_jsonb(current_order));
END $$;

COMMIT;
