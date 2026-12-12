BEGIN;

-- The distributor record owns the current organization name.
UPDATE invoice_settings i
SET appearance=jsonb_set(i.appearance,'{merchant}',to_jsonb(d.name))
FROM distributors d
WHERE i.distributor_id=d.id AND i.appearance->>'merchant' IS DISTINCT FROM d.name;

CREATE FUNCTION public.sale_line_item_identity(tenant uuid, sale uuid)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT coalesce(jsonb_object_agg(item.layer_id::text,jsonb_build_object('sku',item.sku,'type',item.type)),'{}'::jsonb)
  FROM (
    SELECT DISTINCT g.layer_id,m.sku,t.name AS type
    FROM inventory_ledger g
    JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(g.distributor_id,g.layer_id)
    JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
    JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
    LEFT JOIN medicine_types t ON t.code=m.medicine_type_code
    WHERE g.distributor_id=tenant AND g.document_id=sale AND g.quantity_delta<0
  ) item;
$$;

CREATE OR REPLACE FUNCTION public.snapshot_sales_suppliers() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.sales_snapshot:=coalesce(NEW.sales_snapshot,'{}'::jsonb)
    ||jsonb_build_object('suppliers',sale_line_supplier_names(NEW.distributor_id,NEW.sale_id),
                         'itemIdentity',sale_line_item_identity(NEW.distributor_id,NEW.sale_id));
  NEW.appearance:=coalesce(NEW.appearance,'{}'::jsonb)
    ||(SELECT jsonb_build_object('merchant',name) FROM distributors WHERE id=NEW.distributor_id);
  RETURN NEW;
END;
$$;

COMMIT;
