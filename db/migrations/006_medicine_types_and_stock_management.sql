BEGIN;

CREATE TABLE medicine_types (
    code text PRIMARY KEY,
    name text NOT NULL UNIQUE
);

INSERT INTO medicine_types (code, name) VALUES
    ('tablet', 'Tablet'), ('capsule', 'Capsule'), ('bottle', 'Bottle'),
    ('inhaler', 'Inhaler'), ('tube', 'Tube'), ('sachet', 'Sachet'),
    ('injection', 'Injection'), ('other', 'Other');

ALTER TABLE medicines ADD COLUMN medicine_type_code text REFERENCES medicine_types (code);

-- Retain the existing base unit and infer types only from exact known names.
UPDATE medicines m
SET medicine_type_code = t.code
FROM medicine_units u, medicine_types t
WHERE u.distributor_id = m.distributor_id AND u.id = m.base_unit_id
  AND t.code <> 'other' AND lower(btrim(u.name)) IN (t.code, t.code || 's');

CREATE FUNCTION manage_medicine_stock(
    tenant_code text, target_medicine uuid, target_warehouse uuid,
    prior_quantity integer, prior_threshold integer, prior_status text,
    next_quantity integer, next_threshold integer, next_status text
) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
    medicine medicines%ROWTYPE;
    current_quantity integer;
BEGIN
    SELECT m.* INTO medicine FROM medicines m JOIN distributors d ON d.id = m.distributor_id
    WHERE d.code = tenant_code AND m.id = target_medicine AND m.archived_at IS NULL
    FOR UPDATE OF m;
    IF NOT FOUND THEN RETURN 'missing'; END IF;

    IF EXISTS (
        SELECT 1 FROM distributor_feature_flags f
        WHERE f.distributor_id = medicine.distributor_id
          AND f.feature_key IN ('medicine_catalog', 'stock_management') AND NOT f.enabled
    ) THEN RETURN 'disabled'; END IF;

    IF NOT EXISTS (
        SELECT 1 FROM warehouses w WHERE w.distributor_id = medicine.distributor_id AND w.id = target_warehouse
    ) THEN RETURN 'missing'; END IF;

    SELECT s.available_quantity INTO current_quantity
    FROM medicine_warehouse_stock s
    WHERE s.distributor_id = medicine.distributor_id AND s.medicine_id = medicine.id AND s.warehouse_id = target_warehouse
    FOR UPDATE;

    IF current_quantity IS DISTINCT FROM prior_quantity
        OR medicine.low_stock_threshold IS DISTINCT FROM prior_threshold
        OR medicine.status IS DISTINCT FROM prior_status
    THEN RETURN 'conflict'; END IF;

    IF next_quantity IS NOT NULL AND next_quantity IS DISTINCT FROM current_quantity THEN
        INSERT INTO medicine_warehouse_stock (distributor_id, medicine_id, warehouse_id, available_quantity)
        VALUES (medicine.distributor_id, medicine.id, target_warehouse, next_quantity)
        ON CONFLICT (distributor_id, medicine_id, warehouse_id) DO UPDATE
        SET available_quantity = EXCLUDED.available_quantity, updated_at = now()
        WHERE medicine_warehouse_stock.available_quantity IS NOT DISTINCT FROM prior_quantity;
        IF NOT FOUND THEN RETURN 'conflict'; END IF;
    END IF;

    IF medicine.low_stock_threshold IS DISTINCT FROM next_threshold OR medicine.status IS DISTINCT FROM next_status THEN
        UPDATE medicines SET low_stock_threshold = next_threshold, status = next_status, updated_at = now()
        WHERE distributor_id = medicine.distributor_id AND id = medicine.id;
    END IF;

    RETURN 'saved';
END;
$$;

COMMIT;
