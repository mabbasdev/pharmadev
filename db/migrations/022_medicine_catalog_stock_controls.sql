BEGIN;

CREATE FUNCTION check_saved_medicine_list_stock() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    exceeded record;
BEGIN
    PERFORM validate_inventory_items(NEW.distributor_id, NEW.items);

    SELECT m.name, m.sku, coalesce(stock.quantity, 0) AS available INTO exceeded
    FROM jsonb_array_elements(NEW.items) AS line(item)
    JOIN medicines m ON m.distributor_id = NEW.distributor_id AND m.id = (line.item->>'medicineId')::uuid
    LEFT JOIN LATERAL (
        SELECT sum(s.quantity) AS quantity FROM inventory_saleable_stock s
        WHERE s.distributor_id = m.distributor_id AND s.medicine_id = m.id
    ) stock ON true
    WHERE (line.item->>'quantity')::integer > coalesce(stock.quantity, 0)
    ORDER BY m.name, m.sku LIMIT 1;

    IF FOUND THEN
        RAISE EXCEPTION '% (%) has only % saleable units across active warehouses. Refresh and review the list.',
            exceeded.name, exceeded.sku, exceeded.available;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER saved_medicine_list_stock_limit
BEFORE INSERT OR UPDATE OF items ON inventory_order_templates
FOR EACH ROW WHEN (NEW.kind = 'group') EXECUTE FUNCTION check_saved_medicine_list_stock();

CREATE FUNCTION check_stock_correction_source() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    expected bigint;
    counted bigint;
    change bigint;
BEGIN
    IF NEW.kind = 'stock_count' THEN
        RAISE EXCEPTION 'Use Goods Received for incoming stock or Stock Adjustments for a documented physical count';
    END IF;

    IF coalesce(NEW.details->>'expectedQuantity', '') !~ '^[0-9]{1,18}$'
        OR coalesce(NEW.details->>'countedQuantity', '') !~ '^[0-9]{1,18}$'
        OR coalesce(NEW.details->>'quantity', '') !~ '^-?[0-9]{1,7}$'
        OR length(btrim(coalesce(NEW.details->>'reason', ''))) NOT BETWEEN 3 AND 500
    THEN RAISE EXCEPTION 'Enter a physical count and a reason for this correction'; END IF;

    expected := (NEW.details->>'expectedQuantity')::bigint;
    counted := (NEW.details->>'countedQuantity')::bigint;
    change := (NEW.details->>'quantity')::bigint;

    IF change <> counted - expected OR change = 0 OR abs(change) > 1000000
    THEN RAISE EXCEPTION 'The correction must match the counted difference and cannot exceed 1,000,000 units'; END IF;

    IF NOT EXISTS (
        SELECT 1 FROM inventory_cost_layers l
        JOIN inventory_layer_balances balance
          ON (balance.distributor_id, balance.layer_id) = (l.distributor_id, l.id)
        JOIN inventory_cost_layers origin
          ON (origin.distributor_id, origin.id) = (l.distributor_id, coalesce(l.source_layer_id, l.id))
        JOIN inventory_documents receipt
          ON (receipt.distributor_id, receipt.id) = (origin.distributor_id, origin.receipt_id)
        JOIN inventory_batches batch
          ON (batch.distributor_id, batch.id) = (l.distributor_id, l.batch_id)
        JOIN medicines m
          ON (m.distributor_id, m.id) = (batch.distributor_id, batch.medicine_id)
        WHERE l.distributor_id = NEW.distributor_id AND l.id = (NEW.details->>'layerId')::uuid
          AND balance.warehouse_id = NEW.warehouse_id AND l.cost_known AND receipt.kind = 'receipt'
          AND m.archived_at IS NULL
    ) THEN RAISE EXCEPTION 'Choose a recorded receipt layer in this warehouse'; END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER stock_correction_source_required
BEFORE INSERT ON inventory_documents
FOR EACH ROW WHEN (NEW.kind IN ('adjustment', 'stock_count')) EXECUTE FUNCTION check_stock_correction_source();

COMMIT;
