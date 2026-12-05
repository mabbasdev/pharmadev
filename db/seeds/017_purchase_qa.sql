-- QA branch only. Run after workspace bootstrap and migration 017.
DO $qa$
DECLARE
  tenant uuid;
  category uuid;
  brand uuid;
  supplier uuid;
BEGIN
  SELECT id INTO STRICT tenant FROM distributors WHERE code='primary-distributor';

  INSERT INTO medicine_categories(distributor_id,name) VALUES(tenant,'QA Medicines')
    ON CONFLICT DO NOTHING;
  INSERT INTO medicine_brands(distributor_id,name) VALUES(tenant,'QA Brand')
    ON CONFLICT DO NOTHING;
  INSERT INTO medicine_units(distributor_id,name) VALUES(tenant,'Tablet')
    ON CONFLICT DO NOTHING;
  INSERT INTO suppliers(distributor_id,name) VALUES(tenant,'QA Company')
    ON CONFLICT DO NOTHING;
  INSERT INTO warehouses(distributor_id,code,name)
    VALUES(tenant,'QA-MAIN','QA Main'),(tenant,'QA-SECOND','QA Secondary')
    ON CONFLICT DO NOTHING;

  SELECT id INTO STRICT category FROM medicine_categories WHERE distributor_id=tenant AND name='QA Medicines';
  SELECT id INTO STRICT brand FROM medicine_brands WHERE distributor_id=tenant AND name='QA Brand';
  SELECT id INTO STRICT supplier FROM suppliers WHERE distributor_id=tenant AND name='QA Company';

  WITH inserted AS (
    INSERT INTO medicines(distributor_id,sku,name,generic_name,formula,barcode,category_id,brand_id,base_unit_id,selling_price)
    SELECT tenant,'QA17-'||fixture.code,'QA Medicine '||fixture.code,'QA Compound '||fixture.code,
      'QA Formula '||fixture.code,fixture.barcode,category,brand,u.id,fixture.price
    FROM (VALUES ('A','9901700000001',2.50),('B','9901700000002',15.00),
                 ('C','9901700000003',25.00),('D','9901700000004',30.00)) fixture(code,barcode,price)
    JOIN medicine_units u ON u.distributor_id=tenant AND u.name='Tablet'
    ON CONFLICT(distributor_id,sku) DO NOTHING
    RETURNING id,sku
  )
  INSERT INTO medicine_purchase_costs(distributor_id,medicine_id,supplier_id,amount,updates_reference)
  SELECT tenant,id,supplier,CASE WHEN sku='QA17-A' THEN 1.00 ELSE 7.50 END,true FROM inserted;
END
$qa$;
