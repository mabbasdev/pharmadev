BEGIN;

INSERT INTO distributors (code, name, currency)
VALUES ('primary-distributor', 'Primary Distributor', 'USD')
ON CONFLICT (code) DO NOTHING;

INSERT INTO warehouses (distributor_id, code, name)
SELECT id, 'MAIN', 'Main Warehouse' FROM distributors WHERE code = 'primary-distributor'
ON CONFLICT (distributor_id, code) DO NOTHING;

INSERT INTO medicine_categories (distributor_id, name)
SELECT id, entry.name FROM distributors
CROSS JOIN (VALUES ('Pain Relief'), ('Allergy Care'), ('Digestive Care')) entry(name)
WHERE code = 'primary-distributor'
ON CONFLICT (distributor_id, name) DO NOTHING;

INSERT INTO medicine_brands (distributor_id, name)
SELECT id, entry.name FROM distributors
CROSS JOIN (VALUES ('Brand A'), ('Brand B')) entry(name)
WHERE code = 'primary-distributor'
ON CONFLICT (distributor_id, name) DO NOTHING;

INSERT INTO medicine_units (distributor_id, name)
SELECT id, entry.name FROM distributors
CROSS JOIN (VALUES ('Tablet'), ('Capsule'), ('Bottle')) entry(name)
WHERE code = 'primary-distributor'
ON CONFLICT (distributor_id, name) DO NOTHING;

INSERT INTO suppliers (distributor_id, name)
SELECT id, entry.name FROM distributors
CROSS JOIN (VALUES ('Company A'), ('Company B')) entry(name)
WHERE code = 'primary-distributor'
ON CONFLICT (distributor_id, name) DO NOTHING;

WITH samples(sku, name, generic_name, formula, barcode, category, brand, base_unit, rx, status, sell, cost) AS (
    VALUES
    ('CAT-001', 'Medicine A', 'Compound A', 'Example composition A', '0000000000001', 'Pain Relief', 'Brand A', 'Tablet', false, 'active', 20.00, 10.00),
    ('CAT-002', 'Medicine B', 'Compound B', 'Example composition B', '0000000000002', 'Allergy Care', 'Brand A', 'Capsule', true, 'active', 12.50, 7.50),
    ('CAT-003', 'Medicine C', 'Compound C', 'Example composition C', '0000000000003', 'Digestive Care', 'Brand B', 'Bottle', false, 'active', 9.75, 5.25),
    ('CAT-004', 'Medicine D', 'Compound D', 'Example composition D', '0000000000004', 'Pain Relief', 'Brand B', 'Tablet', true, 'active', 30.00, 17.20),
    ('CAT-005', 'Medicine E', 'Compound E', 'Example composition E', '0000000000005', 'Allergy Care', 'Brand B', 'Tablet', false, 'active', 4.50, 2.25),
    ('CAT-006', 'Medicine F', 'Compound F', 'Example composition F', '0000000000006', 'Digestive Care', 'Brand A', 'Capsule', true, 'inactive', 15.00, 8.00),
    ('CAT-007', 'Medicine G', 'Compound G', 'Example composition G', '0000000000007', 'Allergy Care', 'Brand A', 'Bottle', false, 'active', 22.00, 13.10),
    ('CAT-008', 'Medicine H', 'Compound H', 'Example composition H', '0000000000008', 'Pain Relief', 'Brand B', 'Capsule', true, 'active', 26.00, 14.00)
), inserted AS (
    INSERT INTO medicines (distributor_id, sku, name, generic_name, formula, barcode, category_id,
                           brand_id, base_unit_id, requires_prescription, status, selling_price)
    SELECT d.id, s.sku, s.name, s.generic_name, s.formula, s.barcode, c.id, b.id, u.id, s.rx, s.status, s.sell
    FROM samples s JOIN distributors d ON d.code = 'primary-distributor'
    JOIN medicine_categories c ON c.distributor_id = d.id AND c.name = s.category
    JOIN medicine_brands b ON b.distributor_id = d.id AND b.name = s.brand
    JOIN medicine_units u ON u.distributor_id = d.id AND u.name = s.base_unit
    ON CONFLICT DO NOTHING
    RETURNING distributor_id, id, sku
)
INSERT INTO medicine_purchase_costs (distributor_id, medicine_id, supplier_id, amount, updates_reference)
SELECT i.distributor_id, i.id, supplier.id, s.cost, true
FROM inserted i JOIN samples s ON s.sku = i.sku
JOIN suppliers supplier ON supplier.distributor_id = i.distributor_id AND supplier.name = 'Company A';

COMMIT;
