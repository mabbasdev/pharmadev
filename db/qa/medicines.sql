-- Run on a clean PharmaDev QA database after migrations 001–025 and the client bootstrap.
-- Creates Medicine A–H and the lookup records needed for them. Stock starts empty.
BEGIN;
SET LOCAL search_path TO public, pg_catalog;

DO $qa$
DECLARE
  workspace uuid;
  reference_supplier uuid;
  fixture record;
  medicine uuid;
BEGIN
  SELECT id INTO STRICT workspace FROM distributors
  WHERE code = 'primary-distributor' AND name = 'PharmaDev QA' AND currency = 'PKR'
    AND (SELECT count(*) FROM public.distributors) = 1
  FOR UPDATE;

  IF EXISTS (SELECT 1 FROM inventory_documents WHERE distributor_id = workspace)
     OR EXISTS (SELECT 1 FROM inventory_order_drafts WHERE distributor_id = workspace) THEN
    RAISE EXCEPTION 'Use a fresh QA database. This workspace already has inventory documents or purchase orders.';
  END IF;

  INSERT INTO medicine_categories (distributor_id, name)
  SELECT workspace, value FROM unnest(ARRAY['Pain Relief','Allergy Care','Digestive Care','QA Unused']) AS value
  ON CONFLICT (distributor_id, name) DO NOTHING;

  INSERT INTO suppliers (distributor_id, name)
  VALUES (workspace, 'Company A')
  ON CONFLICT (distributor_id, name) DO NOTHING;

  SELECT id INTO STRICT reference_supplier FROM suppliers
  WHERE distributor_id = workspace AND name = 'Company A';

  FOR fixture IN
    SELECT * FROM (VALUES
      ('A','Pain Relief','Tablet',false,'active',20.00,10.00,5),
      ('B','Allergy Care','Capsule',true,'active',12.50,7.50,5),
      ('C','Digestive Care','Bottle',false,'active',9.75,5.25,3),
      ('D','Pain Relief','Tablet',true,'active',30.00,17.20,5),
      ('E','Allergy Care','Tablet',false,'active',4.50,2.25,2),
      ('F','Digestive Care','Capsule',true,'inactive',15.00,8.00,2),
      ('G','Allergy Care','Bottle',false,'active',22.00,13.10,2),
      ('H','Pain Relief','Capsule',true,'active',26.00,14.00,2)
    ) AS m(suffix, category, unit_name, rx, status, sell, cost, threshold)
  LOOP
    INSERT INTO medicines (
      distributor_id, sku, name, generic_name, formula, barcode, category_id,
      brand_id, base_unit_id, medicine_type_code, requires_prescription,
      status, selling_price, low_stock_threshold
    )
    SELECT workspace, 'QA-' || fixture.suffix, 'Medicine ' || fixture.suffix,
           'Compound ' || fixture.suffix, 'Example composition ' || fixture.suffix,
           lpad((ascii(fixture.suffix) - ascii('A') + 1)::text, 13, '0'),
           c.id, b.id, u.id, lower(fixture.unit_name), fixture.rx,
           fixture.status, fixture.sell, fixture.threshold
    FROM medicine_categories c
    JOIN medicine_brands b ON b.distributor_id = workspace AND b.name = 'Unspecified'
    JOIN medicine_units u ON u.distributor_id = workspace AND u.name = fixture.unit_name
    WHERE c.distributor_id = workspace AND c.name = fixture.category
    ON CONFLICT (distributor_id, sku) DO NOTHING
    RETURNING id INTO medicine;

    IF medicine IS NOT NULL THEN
      INSERT INTO medicine_purchase_costs
        (distributor_id, medicine_id, supplier_id, amount, updates_reference)
      VALUES (workspace, medicine, reference_supplier, fixture.cost, true);
    END IF;
  END LOOP;

  IF (SELECT count(*) FROM medicines WHERE distributor_id = workspace AND sku IN
      ('QA-A','QA-B','QA-C','QA-D','QA-E','QA-F','QA-G','QA-H')) <> 8 THEN
    RAISE EXCEPTION 'Expected all eight QA medicines. Check bootstrap units and brand.';
  END IF;

END
$qa$;

COMMIT;
