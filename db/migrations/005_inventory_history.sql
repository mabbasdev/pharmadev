BEGIN;

-- Warehouse availability is supplied by the stock workflow. A missing row
-- means no quantity has been recorded for that location.
CREATE TABLE medicine_warehouse_stock (
    distributor_id uuid NOT NULL,
    medicine_id uuid NOT NULL,
    warehouse_id uuid NOT NULL,
    available_quantity integer NOT NULL CHECK (available_quantity >= 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (distributor_id, medicine_id, warehouse_id),
    FOREIGN KEY (distributor_id, medicine_id) REFERENCES medicines (distributor_id, id),
    FOREIGN KEY (distributor_id, warehouse_id) REFERENCES warehouses (distributor_id, id)
);

ALTER TABLE medicines ADD COLUMN low_stock_threshold integer NOT NULL DEFAULT 10
    CHECK (low_stock_threshold >= 0);

CREATE TABLE medicine_catalog_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    distributor_id uuid NOT NULL,
    medicine_id uuid NOT NULL,
    event_type text NOT NULL CHECK (event_type IN ('baseline', 'added', 'updated', 'archived', 'stock')),
    recorded_at timestamptz NOT NULL DEFAULT now(),
    snapshot jsonb NOT NULL,
    FOREIGN KEY (distributor_id, medicine_id) REFERENCES medicines (distributor_id, id)
);

CREATE INDEX medicine_catalog_events_recent ON medicine_catalog_events (distributor_id, medicine_id, id DESC);

INSERT INTO medicine_catalog_events (distributor_id, medicine_id, event_type, snapshot)
SELECT distributor_id, id, 'baseline', to_jsonb(m) FROM medicines m;

CREATE FUNCTION record_medicine_catalog_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO medicine_catalog_events (distributor_id, medicine_id, event_type, snapshot)
    VALUES (NEW.distributor_id, NEW.id,
        CASE
            WHEN TG_OP = 'INSERT' THEN 'added'
            WHEN OLD.archived_at IS NULL AND NEW.archived_at IS NOT NULL THEN 'archived'
            ELSE 'updated'
        END, to_jsonb(NEW));
    RETURN NEW;
END;
$$;

CREATE TRIGGER medicine_catalog_event
AFTER INSERT OR UPDATE ON medicines
FOR EACH ROW EXECUTE FUNCTION record_medicine_catalog_event();

CREATE FUNCTION record_medicine_stock_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    stock medicine_warehouse_stock%ROWTYPE;
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.available_quantity = NEW.available_quantity THEN
        RETURN NEW;
    END IF;

    stock := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;

    INSERT INTO medicine_catalog_events (distributor_id, medicine_id, event_type, snapshot)
    SELECT stock.distributor_id, stock.medicine_id, 'stock', jsonb_build_object(
        'warehouse', w.name,
        'previous_quantity', CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.available_quantity END,
        'available_quantity', CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW.available_quantity END
    )
    FROM warehouses w
    WHERE w.distributor_id = stock.distributor_id AND w.id = stock.warehouse_id;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER medicine_stock_event
AFTER INSERT OR UPDATE OR DELETE ON medicine_warehouse_stock
FOR EACH ROW EXECUTE FUNCTION record_medicine_stock_event();

COMMIT;
