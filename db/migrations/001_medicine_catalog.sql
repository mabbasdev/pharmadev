BEGIN;

CREATE TABLE distributors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9-]+$'),
    name text NOT NULL CHECK (btrim(name) <> ''),
    currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$')
);

CREATE TABLE warehouses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    distributor_id uuid NOT NULL REFERENCES distributors (id),
    code text NOT NULL,
    name text NOT NULL,
    UNIQUE (distributor_id, code),
    UNIQUE (distributor_id, id)
);

CREATE TABLE medicine_categories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    distributor_id uuid NOT NULL REFERENCES distributors (id),
    name text NOT NULL,
    UNIQUE (distributor_id, name),
    UNIQUE (distributor_id, id)
);

CREATE TABLE medicine_brands (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    distributor_id uuid NOT NULL REFERENCES distributors (id),
    name text NOT NULL,
    UNIQUE (distributor_id, name),
    UNIQUE (distributor_id, id)
);

CREATE TABLE medicine_units (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    distributor_id uuid NOT NULL REFERENCES distributors (id),
    name text NOT NULL,
    UNIQUE (distributor_id, name),
    UNIQUE (distributor_id, id)
);

CREATE TABLE suppliers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    distributor_id uuid NOT NULL REFERENCES distributors (id),
    name text NOT NULL,
    UNIQUE (distributor_id, name),
    UNIQUE (distributor_id, id)
);

CREATE TABLE medicines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    distributor_id uuid NOT NULL REFERENCES distributors (id),
    sku text NOT NULL CHECK (sku ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$'),
    name text NOT NULL CHECK (btrim(name) <> ''),
    generic_name text NOT NULL CHECK (btrim(generic_name) <> ''),
    formula text,
    barcode text CHECK (barcode ~ '^[0-9]{1,32}$'),
    category_id uuid NOT NULL,
    brand_id uuid NOT NULL,
    base_unit_id uuid NOT NULL,
    requires_prescription boolean NOT NULL DEFAULT false,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    selling_price numeric(14,4) NOT NULL CHECK (selling_price >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (distributor_id, category_id) REFERENCES medicine_categories (distributor_id, id),
    FOREIGN KEY (distributor_id, brand_id) REFERENCES medicine_brands (distributor_id, id),
    FOREIGN KEY (distributor_id, base_unit_id) REFERENCES medicine_units (distributor_id, id),
    UNIQUE (distributor_id, id),
    UNIQUE (distributor_id, sku),
    UNIQUE (distributor_id, barcode)
);

CREATE TABLE medicine_purchase_costs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    distributor_id uuid NOT NULL,
    medicine_id uuid NOT NULL,
    supplier_id uuid NOT NULL,
    amount numeric(14,4) NOT NULL CHECK (amount >= 0),
    updates_reference boolean NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (distributor_id, medicine_id) REFERENCES medicines (distributor_id, id),
    FOREIGN KEY (distributor_id, supplier_id) REFERENCES suppliers (distributor_id, id)
);

CREATE INDEX medicine_purchase_costs_recent
    ON medicine_purchase_costs (distributor_id, medicine_id, id DESC);
CREATE INDEX medicine_purchase_costs_reference
    ON medicine_purchase_costs (distributor_id, medicine_id, id DESC) WHERE updates_reference;

CREATE VIEW medicine_catalog AS
SELECT m.*, d.currency, c.name AS category, b.name AS brand, u.name AS base_unit,
       prices.amounts[1] AS purchase_price, prices.amounts[2] AS old_purchase_price,
       latest.amount AS latest_purchase_price, supplier.name AS latest_supplier
FROM medicines m
JOIN distributors d ON d.id = m.distributor_id
JOIN medicine_categories c ON (c.distributor_id, c.id) = (m.distributor_id, m.category_id)
JOIN medicine_brands b ON (b.distributor_id, b.id) = (m.distributor_id, m.brand_id)
JOIN medicine_units u ON (u.distributor_id, u.id) = (m.distributor_id, m.base_unit_id)
LEFT JOIN LATERAL (
    SELECT ARRAY(
        SELECT pc.amount FROM medicine_purchase_costs pc
        WHERE pc.distributor_id = m.distributor_id AND pc.medicine_id = m.id AND pc.updates_reference
        ORDER BY pc.id DESC LIMIT 2
    ) AS amounts
) prices ON true
LEFT JOIN LATERAL (
    SELECT pc.amount, pc.supplier_id FROM medicine_purchase_costs pc
    WHERE pc.distributor_id = m.distributor_id AND pc.medicine_id = m.id
    ORDER BY pc.id DESC LIMIT 1
) latest ON true
LEFT JOIN suppliers supplier ON (supplier.distributor_id, supplier.id) = (m.distributor_id, latest.supplier_id);

COMMIT;
