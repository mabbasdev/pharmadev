BEGIN;

ALTER TABLE public.inventory_order_drafts ADD COLUMN document_snapshot jsonb;
CREATE TABLE public.purchase_document_snapshots (
  distributor_id uuid NOT NULL,
  document_id uuid NOT NULL,
  snapshot jsonb NOT NULL,
  PRIMARY KEY(distributor_id,document_id),
  FOREIGN KEY(distributor_id,document_id) REFERENCES public.inventory_documents(distributor_id,id)
);
CREATE TRIGGER purchase_document_snapshot_immutable BEFORE UPDATE OR DELETE ON public.purchase_document_snapshots
FOR EACH ROW EXECUTE FUNCTION public.prevent_inventory_rewrite();

CREATE FUNCTION public.purchase_branding_snapshot(tenant uuid)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT coalesce(i.appearance,'{}'::jsonb)||jsonb_build_object('merchant',d.name)
  FROM distributors d LEFT JOIN invoice_settings i ON i.distributor_id=d.id
  WHERE d.id=tenant;
$$;

CREATE FUNCTION public.snapshot_purchase_order_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  prior jsonb;
  prior_supplier uuid;
  company text;
  identity jsonb;
BEGIN
  IF TG_OP='UPDATE' THEN
    prior:=OLD.document_snapshot;
    prior_supplier:=OLD.supplier_id;
    IF prior IS NOT NULL AND NEW.supplier_id=OLD.supplier_id AND NEW.items=OLD.items THEN
      RETURN NEW;
    END IF;
  END IF;

  IF prior IS NOT NULL AND NEW.supplier_id=prior_supplier THEN
    company:=prior->>'supplier';
  ELSE
    SELECT name INTO company FROM suppliers WHERE distributor_id=NEW.distributor_id AND id=NEW.supplier_id;
  END IF;

  SELECT coalesce(jsonb_object_agg(line.id,coalesce(prior->'items'->line.id,
    jsonb_build_object('name',coalesce(e.value->>'medicineName',m.name),
                       'sku',coalesce(e.value->>'sku',m.sku),'type',t.name))),'{}'::jsonb)
  INTO identity
  FROM jsonb_array_elements(NEW.items) e(value)
  CROSS JOIN LATERAL (SELECT e.value->>'medicineId' AS id) line
  LEFT JOIN medicines m ON m.distributor_id=NEW.distributor_id AND m.id::text=line.id
  LEFT JOIN medicine_types t ON t.code=m.medicine_type_code
  WHERE line.id IS NOT NULL;

  NEW.document_snapshot:=jsonb_build_object(
    'settings',coalesce(prior->'settings',purchase_branding_snapshot(NEW.distributor_id)),
    'supplier',company,'items',identity);
  RETURN NEW;
END;
$$;

CREATE TRIGGER purchase_order_document_snapshot
BEFORE INSERT OR UPDATE OF items,supplier_id ON public.inventory_order_drafts
FOR EACH ROW EXECUTE FUNCTION public.snapshot_purchase_order_document();

CREATE FUNCTION public.build_purchase_posting_snapshot(tenant_id uuid, target_document uuid, posting_kind text, target_warehouse uuid, posting_details jsonb)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'settings',purchase_branding_snapshot(tenant_id),
    'supplier',CASE WHEN posting_kind='purchase_return' THEN coalesce(original_snapshot.snapshot->>'supplier',
      nullif(original.details->>'vendorName',''),source_supplier.name)
      ELSE coalesce(nullif(posting_details->>'vendorName',''),receipt_supplier.name) END,
    'warehouse',w.name,
    'items',coalesce((
      SELECT jsonb_object_agg(g.layer_id::text,jsonb_build_object(
        'name',m.name,'sku',m.sku,'type',t.name,
        'lot',CASE WHEN b.unbatched THEN '' ELSE b.lot_number END,
        'expiry',CASE WHEN NOT b.unbatched AND isfinite(b.expires_on) THEN b.expires_on::text END))
      FROM inventory_ledger g
      JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(g.distributor_id,g.layer_id)
      JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
      JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
      LEFT JOIN medicine_types t ON t.code=m.medicine_type_code
      WHERE g.distributor_id=tenant_id AND g.document_id=target_document
    ),'{}'::jsonb))
  FROM warehouses w
  LEFT JOIN inventory_documents original ON original.distributor_id=tenant_id AND original.id::text=posting_details->>'purchaseId'
  LEFT JOIN purchase_document_snapshots original_snapshot
    ON (original_snapshot.distributor_id,original_snapshot.document_id)=(original.distributor_id,original.id)
  LEFT JOIN suppliers source_supplier ON source_supplier.distributor_id=tenant_id AND source_supplier.id::text=original.details->>'supplierId'
  LEFT JOIN suppliers receipt_supplier ON receipt_supplier.distributor_id=tenant_id AND receipt_supplier.id::text=posting_details->>'supplierId'
  WHERE w.distributor_id=tenant_id AND w.id=target_warehouse;
$$;

CREATE FUNCTION public.snapshot_purchase_posting() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO purchase_document_snapshots(distributor_id,document_id,snapshot)
  VALUES (NEW.distributor_id,NEW.id,build_purchase_posting_snapshot(
    NEW.distributor_id,NEW.id,NEW.kind,NEW.warehouse_id,NEW.details));
  RETURN NULL;
END;
$$;

CREATE TRIGGER purchase_posting_snapshot
AFTER UPDATE OF result ON public.inventory_documents
FOR EACH ROW WHEN (OLD.result='{}'::jsonb AND NEW.result<>'{}'::jsonb
  AND NEW.kind IN ('receipt','purchase_return'))
EXECUTE FUNCTION public.snapshot_purchase_posting();

-- Historical identity that was never recorded can only be captured as of this upgrade.
UPDATE public.inventory_order_drafts SET items=items WHERE document_snapshot IS NULL;
INSERT INTO public.purchase_document_snapshots(distributor_id,document_id,snapshot)
SELECT d.distributor_id,d.id,build_purchase_posting_snapshot(d.distributor_id,d.id,d.kind,d.warehouse_id,d.details)
FROM public.inventory_documents d WHERE d.kind='receipt';
INSERT INTO public.purchase_document_snapshots(distributor_id,document_id,snapshot)
SELECT d.distributor_id,d.id,build_purchase_posting_snapshot(d.distributor_id,d.id,d.kind,d.warehouse_id,d.details)
FROM public.inventory_documents d WHERE d.kind='purchase_return';

COMMIT;
