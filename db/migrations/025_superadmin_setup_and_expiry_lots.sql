BEGIN;

CREATE OR REPLACE FUNCTION assign_stock_expiry(tenant_code text,request_id uuid,warehouse uuid,lines jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE tenant uuid; currency_code text; prior inventory_documents%ROWTYPE; draft jsonb; entry jsonb; source record; batch_key uuid; new_layer uuid;
  units integer; label text; expiry_date date; expiry_time time; target inventory_batches%ROWTYPE;
BEGIN
  SELECT id,currency INTO tenant,currency_code FROM distributors WHERE code=tenant_code FOR UPDATE;
  draft:=jsonb_build_object('items',lines,'warehouseId',warehouse);
  SELECT * INTO prior FROM inventory_documents WHERE id=request_id;
  IF FOUND THEN
    IF prior.distributor_id IS DISTINCT FROM tenant OR prior.kind<>'expiry_assignment' OR prior.details<>draft
      THEN RAISE EXCEPTION 'Assignment reference was reused'; END IF;
    RETURN;
  END IF;
  IF NOT EXISTS(SELECT 1 FROM warehouses WHERE distributor_id=tenant AND id=warehouse AND active)
    OR coalesce(jsonb_array_length(lines),0) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Select a warehouse and stock lines'; END IF;
  INSERT INTO inventory_documents(id,distributor_id,kind,warehouse_id,currency,reference,details)
    VALUES(request_id,tenant,'expiry_assignment',warehouse,currency_code,'EXP-'||upper(left(request_id::text,12)),draft);
  FOR entry IN SELECT value FROM jsonb_array_elements(lines) LOOP
    units:=(entry->>'quantity')::int;
    SELECT l.*,b.medicine_id,b.held,b.selling_price,balances.quantity INTO source
    FROM inventory_cost_layers l JOIN inventory_batches b ON b.id=l.batch_id
    JOIN inventory_layer_balances balances ON balances.distributor_id=tenant AND balances.layer_id=l.id AND balances.warehouse_id=warehouse
    WHERE l.distributor_id=tenant AND l.id=(entry->>'layerId')::uuid AND l.receipt_id<>request_id;
    IF NOT FOUND OR coalesce(units,0)<1 OR units>source.quantity THEN
      RAISE EXCEPTION 'Expiry assignment exceeds available stock';
    END IF;
    IF entry->>'targetLotId' IS NOT NULL THEN
      SELECT * INTO target FROM inventory_batches
      WHERE distributor_id=tenant AND medicine_id=source.medicine_id
        AND id=(entry->>'targetLotId')::uuid AND NOT unbatched FOR UPDATE;
      IF NOT FOUND OR target.held IS DISTINCT FROM source.held
         OR target.selling_price IS DISTINCT FROM source.selling_price
         OR target.expiry_cutoff <= statement_timestamp() THEN
        RAISE EXCEPTION 'The selected lot expired or no longer matches the medicine, hold status or pricing. Reload and choose again';
      END IF;
      batch_key:=target.id;
    ELSE
      expiry_date:=(entry->>'expiryDate')::date;
      IF expiry_date < (statement_timestamp() AT TIME ZONE 'Asia/Karachi')::date THEN
        RAISE EXCEPTION 'Expiry date cannot be before today (PKT)';
      END IF;
      expiry_time:=(entry->>'expiryTime')::time;
      label:=coalesce(nullif(btrim(entry->>'lot'),''),'EXP-'||upper(left(gen_random_uuid()::text,12)));
      IF expiry_date IS NULL THEN RAISE EXCEPTION 'Choose an expiry date'; END IF;
      INSERT INTO inventory_batches(distributor_id,medicine_id,lot_number,expires_on,expires_time,held,selling_price)
        VALUES(tenant,source.medicine_id,label,expiry_date,expiry_time,source.held,source.selling_price)
        ON CONFLICT(distributor_id,medicine_id,lower(lot_number)) WHERE NOT unbatched DO NOTHING RETURNING id INTO batch_key;
      IF batch_key IS NULL THEN
        IF entry->>'createLot' = 'true' THEN
          RAISE EXCEPTION 'A lot with that label already exists. Choose it from the list or use a different label';
        END IF;
        -- Preserve the existing assignment API for previously deployed clients.
        SELECT id INTO batch_key FROM inventory_batches WHERE distributor_id=tenant AND medicine_id=source.medicine_id
          AND NOT unbatched AND lower(lot_number)=lower(label) AND expires_on=expiry_date AND expires_time IS NOT DISTINCT FROM expiry_time
          AND held=source.held AND selling_price IS NOT DISTINCT FROM source.selling_price;
        IF NOT FOUND THEN RAISE EXCEPTION 'That lot already exists with different expiry or pricing. Use a different lot label'; END IF;
      END IF;
    END IF;
    IF batch_key=source.batch_id THEN RAISE EXCEPTION 'Choose a different expiry lot for these units'; END IF;
    INSERT INTO inventory_cost_layers(distributor_id,batch_id,receipt_id,quantity_received,unit_cost,cost_known,source_layer_id)
      VALUES(tenant,batch_key,request_id,units,source.unit_cost,source.cost_known,coalesce(source.source_layer_id,source.id)) RETURNING id INTO new_layer;
    INSERT INTO inventory_ledger(distributor_id,document_id,warehouse_id,layer_id,quantity_delta)
      VALUES(tenant,request_id,warehouse,source.id,-units),(tenant,request_id,warehouse,new_layer,units);
    batch_key:=NULL;
  END LOOP;
END $$;


-- Safe to rerun. Workspace identity and saved feature overrides are owned by Super Admin.
CREATE FUNCTION public.pharmadev_seed_admin_defaults(workspace_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SET search_path TO pg_catalog, public AS $$
DECLARE client_name text;
BEGIN
    INSERT INTO public.pharmadev_client_access DEFAULT VALUES ON CONFLICT (singleton) DO NOTHING;
    -- Required form lookups. General and Unspecified are neutral choices.
    INSERT INTO public.medicine_types (code, name) VALUES
        ('tablet', 'Tablet'), ('capsule', 'Capsule'), ('bottle', 'Bottle'),
        ('inhaler', 'Inhaler'), ('tube', 'Tube'), ('sachet', 'Sachet'),
        ('injection', 'Injection'), ('other', 'Other')
    ON CONFLICT DO NOTHING;

    IF workspace_id IS NULL THEN RETURN; END IF;
    INSERT INTO public.medicine_units (distributor_id, name)
    SELECT workspace_id, unit.name
    FROM (VALUES ('Tablet'), ('Capsule'), ('Bottle'), ('Inhaler'),
                 ('Tube'), ('Sachet'), ('Injection'), ('Unit')) AS unit(name)
    ON CONFLICT (distributor_id, name) DO NOTHING;

    INSERT INTO public.medicine_categories (distributor_id, name)
    VALUES (workspace_id, 'General')
    ON CONFLICT (distributor_id, name) DO NOTHING;

    INSERT INTO public.medicine_brands (distributor_id, name)
    VALUES (workspace_id, 'Unspecified')
    ON CONFLICT (distributor_id, name) DO NOTHING;

    SELECT name INTO STRICT client_name FROM public.distributors WHERE id = workspace_id;

    INSERT INTO public.invoice_settings (distributor_id, appearance)
    VALUES (workspace_id, jsonb_build_object(
        'merchant', client_name,
        'address', '', 'phone', '', 'email', '', 'website', '',
        'footer', 'Thank you for your purchase. Please keep this receipt for your records.',
        'thermalWidth', '80'
    ))
    ON CONFLICT (distributor_id) DO NOTHING;

    INSERT INTO public.expiry_notification_settings
        (distributor_id, email_enabled, recipient, lead_days, lead_minutes,
         repeat_minutes, stock_email_enabled, stock_in_app)
    VALUES (workspace_id, false, '', 30, 43200, 1440, false, true)
    ON CONFLICT (distributor_id) DO NOTHING;

END;
$$;

CREATE FUNCTION public.pharmadev_initialize_distributor() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog, public AS $$
BEGIN
    PERFORM public.pharmadev_seed_admin_defaults(NEW.id);
    RETURN NEW;
END;
$$;

CREATE TRIGGER pharmadev_initialize_distributor
AFTER INSERT ON public.distributors
FOR EACH ROW EXECUTE FUNCTION public.pharmadev_initialize_distributor();

COMMIT;
