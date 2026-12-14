BEGIN;

ALTER TABLE public.medicines ADD COLUMN warranty_price numeric(14,4),
  ADD CONSTRAINT medicine_warranty_price_range CHECK
  (warranty_price IS NULL OR (warranty_price>0 AND warranty_price<selling_price));

CREATE OR REPLACE FUNCTION quote_inventory_sale_base(tenant uuid, storage uuid, payload jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
    item jsonb;
    layer record;
    remaining integer;
    take integer;
    entries jsonb := '[]'::jsonb;
    net numeric := 0;
    cogs numeric := 0;
    known_cost boolean := true;
    line_net numeric;
    line_discount numeric;
    override_price numeric;
    overall numeric := (payload->>'discount')::numeric;
    tax_rate numeric := (payload->>'taxRate')::numeric;
    tax numeric;
    warranty_license text;
    business_day date := (statement_timestamp() AT TIME ZONE 'Asia/Karachi')::date;
BEGIN
    SELECT btrim(c.license_number) INTO warranty_license
    FROM pos_customers c
    WHERE c.distributor_id=tenant AND c.id=(payload->>'customerId')::uuid
      AND c.kind='pharmacy' AND c.archived_at IS NULL AND c.deleted_at IS NULL
      AND btrim(c.license_number)<>'' AND (c.license_expires_on IS NULL OR c.license_expires_on>=business_day);
    IF overall IS NULL OR overall NOT BETWEEN 0 AND 100 OR tax_rate IS NULL OR tax_rate NOT BETWEEN 0 AND 100
       OR jsonb_array_length(payload->'items') NOT BETWEEN 1 AND 250
       OR NOT EXISTS (SELECT 1 FROM warehouses WHERE distributor_id=tenant AND id=storage AND active)
       OR (SELECT count(DISTINCT i->>'medicineId') FROM jsonb_array_elements(payload->'items') i) <> jsonb_array_length(payload->'items')
    THEN RAISE EXCEPTION 'Invalid cart or warehouse'; END IF;
    FOR item IN SELECT value FROM jsonb_array_elements(payload->'items') ORDER BY value->>'medicineId' LOOP
        remaining := (item->>'quantity')::integer;
        line_discount := (item->>'discount')::numeric;
        IF remaining IS NULL OR remaining NOT BETWEEN 1 AND 1000000 OR line_discount IS NULL OR line_discount NOT BETWEEN 0 AND 100
        THEN RAISE EXCEPTION 'Invalid cart quantity or discount'; END IF;
        IF item ? 'unitPrice' AND (item->>'unitPrice' IS NULL OR item->>'unitPrice' !~ '^[0-9]{1,10}([.][0-9]{1,4})?$') THEN
            RAISE EXCEPTION 'Enter a valid unit selling price';
        END IF;
        override_price := (item->>'unitPrice')::numeric;
        IF warranty_license IS NOT NULL AND (override_price IS NOT NULL OR coalesce((item->>'rememberPrice')::boolean,false))
        THEN RAISE EXCEPTION 'Warranty sales use the configured warranty price. Clear manual price overrides'; END IF;
        IF coalesce((item->>'rememberPrice')::boolean,false) AND override_price IS NULL THEN
            RAISE EXCEPTION 'Enter a selling price before saving it for future sales';
        END IF;
        FOR layer IN
            SELECT l.id, l.unit_cost, l.cost_known, CASE WHEN b.unbatched THEN '' ELSE b.lot_number END AS lot_number, m.name, coalesce(b.selling_price,m.selling_price) AS regular_price,
                   m.warranty_price, CASE WHEN warranty_license IS NOT NULL THEN m.warranty_price
                   ELSE coalesce(override_price,b.selling_price,m.selling_price) END AS price, s.quantity
            FROM inventory_layer_balances s JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
            JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
            JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
            JOIN inventory_cost_layers root ON (root.distributor_id,root.id)=(l.distributor_id,coalesce(l.source_layer_id,l.id))
            JOIN inventory_documents r ON (r.distributor_id,r.id)=(root.distributor_id,root.receipt_id)
            WHERE s.distributor_id=tenant AND s.warehouse_id=storage AND s.quantity>0
              AND m.id=(item->>'medicineId')::uuid AND m.status='active' AND m.archived_at IS NULL
              AND NOT b.held AND b.expiry_cutoff > now()
            ORDER BY b.expiry_cutoff, b.id, r.posted_at, root.id, l.id
        LOOP
            IF warranty_license IS NOT NULL THEN
                IF layer.warranty_price IS NULL THEN
                    RAISE EXCEPTION 'Set a warranty price for % before checking out',layer.name;
                END IF;
                IF NOT layer.cost_known OR layer.price<=layer.unit_cost OR layer.price>=layer.regular_price THEN
                    RAISE EXCEPTION 'Warranty price for % must be above the known lot cost and below its regular price',layer.name;
                END IF;
            END IF;
            take := least(remaining,layer.quantity);
            line_net := round(take*layer.price*(1-line_discount/100)*(1-overall/100),4);
            entries := entries || jsonb_build_array(jsonb_build_object('layerId',layer.id,'name',layer.name,
                'lot',layer.lot_number,'quantity',take,'unitPrice',layer.price::text,'revenue',line_net::text)
                || CASE WHEN warranty_license IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('pricingTier','warranty','pricingLicense',warranty_license) END);
            net := net+line_net;
            known_cost := known_cost AND layer.cost_known;
            cogs := cogs+take*layer.unit_cost;
            remaining := remaining-take;
            EXIT WHEN remaining=0;
        END LOOP;
        IF remaining<>0 THEN RAISE EXCEPTION 'Insufficient saleable stock for a cart item'; END IF;
    END LOOP;
    tax := round(net*tax_rate/100,4);
    RETURN jsonb_build_object('pricingTier',CASE WHEN warranty_license IS NULL THEN 'regular' ELSE 'warranty' END,
                              'pricingLicense',warranty_license,'lines',entries,'net',net::text,'tax',tax::text,'total',(net+tax)::text,'cost',CASE WHEN known_cost THEN cogs::text END,'profit',CASE WHEN known_cost THEN (net-cogs)::text END);
END;
$$;

COMMIT;
