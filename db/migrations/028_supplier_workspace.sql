BEGIN;

ALTER TABLE suppliers
  ADD COLUMN contact_name text NOT NULL DEFAULT '',
  ADD COLUMN email text NOT NULL DEFAULT '',
  ADD COLUMN phone text NOT NULL DEFAULT '',
  ADD COLUMN address text NOT NULL DEFAULT '',
  ADD COLUMN drug_license text NOT NULL DEFAULT '',
  ADD COLUMN license_expires_on date,
  ADD COLUMN tax_number text NOT NULL DEFAULT '',
  ADD COLUMN notes text NOT NULL DEFAULT '',
  ADD COLUMN license_pdf bytea,
  ADD COLUMN license_filename text,
  ADD COLUMN share_hash text,
  ADD COLUMN share_token text,
  ADD COLUMN share_expires_at timestamptz,
  ADD COLUMN profile_version bigint NOT NULL DEFAULT 0,
  ADD CONSTRAINT supplier_license_pdf_size CHECK (octet_length(license_pdf)<=4194304);

CREATE UNIQUE INDEX suppliers_share_hash ON suppliers(share_hash) WHERE share_hash IS NOT NULL;

ALTER TABLE medicines ALTER COLUMN brand_id DROP NOT NULL;
ALTER TABLE medicines ADD COLUMN preferred_supplier_id uuid,
  ADD CONSTRAINT medicine_preferred_supplier FOREIGN KEY(distributor_id,preferred_supplier_id) REFERENCES suppliers(distributor_id,id);
CREATE INDEX medicines_preferred_supplier ON medicines(distributor_id,preferred_supplier_id);

-- Keep the original view columns stable for existing readers.
CREATE OR REPLACE VIEW medicine_catalog AS
SELECT m.id,m.distributor_id,m.sku,m.name,m.generic_name,m.formula,m.barcode,m.category_id,m.brand_id,m.base_unit_id,
       m.requires_prescription,m.status,m.selling_price,m.created_at,m.updated_at,
       d.currency,c.name AS category,b.name AS brand,u.name AS base_unit,
       prices.amounts[1] AS purchase_price,prices.amounts[2] AS old_purchase_price,
       latest.amount AS latest_purchase_price,supplier.name AS latest_supplier
FROM medicines m
JOIN distributors d ON d.id=m.distributor_id
JOIN medicine_categories c ON (c.distributor_id,c.id)=(m.distributor_id,m.category_id)
LEFT JOIN medicine_brands b ON (b.distributor_id,b.id)=(m.distributor_id,m.brand_id)
JOIN medicine_units u ON (u.distributor_id,u.id)=(m.distributor_id,m.base_unit_id)
LEFT JOIN LATERAL (
  SELECT ARRAY(SELECT pc.amount FROM medicine_purchase_costs pc WHERE pc.distributor_id=m.distributor_id
    AND pc.medicine_id=m.id AND pc.updates_reference ORDER BY pc.id DESC LIMIT 2) AS amounts
) prices ON true
LEFT JOIN LATERAL (
  SELECT pc.amount,pc.supplier_id FROM medicine_purchase_costs pc
  WHERE pc.distributor_id=m.distributor_id AND pc.medicine_id=m.id ORDER BY pc.id DESC LIMIT 1
) latest ON true
LEFT JOIN suppliers supplier ON (supplier.distributor_id,supplier.id)=(m.distributor_id,latest.supplier_id);

CREATE FUNCTION sale_line_supplier_names(tenant uuid, sale uuid)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT coalesce(jsonb_object_agg(e.layer_id::text,e.supplier),'{}'::jsonb) FROM (
    SELECT DISTINCT l.id AS layer_id,coalesce(nullif(o.details->>'vendorName',''),s.name) AS supplier
    FROM inventory_ledger g
    JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(g.distributor_id,g.layer_id)
    JOIN inventory_cost_layers origin ON (origin.distributor_id,origin.id)=(l.distributor_id,coalesce(l.source_layer_id,l.id))
    JOIN inventory_documents o ON (o.distributor_id,o.id)=(origin.distributor_id,origin.receipt_id)
    LEFT JOIN suppliers s ON s.distributor_id=o.distributor_id AND s.id::text=o.details->>'supplierId'
    WHERE g.distributor_id=tenant AND g.document_id=sale AND g.quantity_delta<0
  ) e WHERE e.supplier IS NOT NULL;
$$;

CREATE FUNCTION snapshot_sales_suppliers() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.sales_snapshot:=coalesce(NEW.sales_snapshot,'{}'::jsonb)
    ||jsonb_build_object('suppliers',sale_line_supplier_names(NEW.distributor_id,NEW.sale_id));
  RETURN NEW;
END;
$$;

-- Runs after the existing sales snapshot trigger by name.
CREATE TRIGGER zz_sale_supplier_snapshot BEFORE INSERT ON sale_invoice_numbers
FOR EACH ROW EXECUTE FUNCTION snapshot_sales_suppliers();

COMMIT;
