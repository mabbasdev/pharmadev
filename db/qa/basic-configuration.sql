-- Run this single block on your Neon QA branch after the 017 bootstrap
-- and the Medicine A–H seed. Refresh the app after it succeeds.
DO $pharmadev_qa$
DECLARE
    pharmacy_address text := ''; -- Enter a delivery address you control.
    test_inbox text := '';       -- Enter an email address you control.
    send_expiry_email boolean := false;
    send_stock_email boolean := false;

    workspace_id uuid;
    fixture record;
    customer_id uuid;
    customer_group_id uuid;
    restock_items jsonb;
BEGIN
    SELECT id INTO workspace_id
    FROM public.distributors
    WHERE code = 'primary-distributor' AND name = 'PharmaDev QA' AND currency = 'PKR'
    FOR UPDATE;

    IF workspace_id IS NULL THEN
        RAISE EXCEPTION 'Expected the PharmaDev QA workspace in PKR. Check the selected Neon branch and bootstrap.';
    END IF;

    pharmacy_address := btrim(pharmacy_address);
    test_inbox := btrim(test_inbox);
    IF (send_expiry_email OR send_stock_email OR test_inbox <> '')
       AND test_inbox !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
        RAISE EXCEPTION 'Enter a valid test inbox before enabling email alerts.';
    END IF;

    SELECT jsonb_agg(jsonb_build_object(
        'medicineId', m.id, 'quantity', f.quantity, 'unitPrice', f.unit_price
    ) ORDER BY f.sku)
    INTO restock_items
    FROM (VALUES ('QA-A', 60, '10.00'), ('QA-B', 20, '7.50'), ('QA-C', 10, '5.25'))
        AS f(sku, quantity, unit_price)
    JOIN public.medicines m ON m.distributor_id = workspace_id AND m.sku = f.sku;

    IF coalesce(jsonb_array_length(restock_items), 0) <> 3 THEN
        RAISE EXCEPTION 'QA Restock requires QA-A, QA-B and QA-C. Run the Medicine A–H seed first.';
    END IF;

    INSERT INTO public.warehouses (distributor_id, code, name, location)
    VALUES (workspace_id, 'MAIN', 'Main Warehouse', 'Islamabad'),
           (workspace_id, 'EAST', 'East Warehouse', 'Rawalpindi'),
           (workspace_id, 'TEMP', 'Temporary Warehouse', 'QA only')
    ON CONFLICT (distributor_id, code) DO NOTHING;

    INSERT INTO public.suppliers (distributor_id, name)
    VALUES (workspace_id, 'Company B')
    ON CONFLICT (distributor_id, name) DO NOTHING;

    INSERT INTO public.pos_customer_groups AS g (id, distributor_id, name, discount)
    VALUES (gen_random_uuid(), workspace_id, 'New', 0),
           (gen_random_uuid(), workspace_id, 'Verified', 0),
           (gen_random_uuid(), workspace_id, 'VIP', 10)
    ON CONFLICT (distributor_id, lower(name)) DO UPDATE
    SET discount = EXCLUDED.discount
    WHERE g.discount IS DISTINCT FROM EXCLUDED.discount;

    FOR fixture IN
        SELECT * FROM (VALUES
            ('Ayesha QA',        '03000000001', 'individual', 'VIP'),
            ('Bilal QA',         '03000000002', 'individual', 'New'),
            ('East QA Pharmacy', '03000000003', 'pharmacy',   'Verified')
        ) AS f(name, phone, kind, group_name)
    LOOP
        SELECT g.id INTO STRICT customer_group_id
        FROM public.pos_customer_groups g
        WHERE g.distributor_id = workspace_id AND lower(g.name) = lower(fixture.group_name);

        SELECT c.id INTO customer_id
        FROM public.pos_customers c
        WHERE c.distributor_id = workspace_id
          AND lower(c.name) = lower(fixture.name) AND c.phone = fixture.phone
          AND c.archived_at IS NULL AND c.deleted_at IS NULL;

        IF EXISTS (
            SELECT 1 FROM public.pos_customers c
            WHERE c.distributor_id = workspace_id
              AND (lower(c.name) = lower(fixture.name) OR c.phone = fixture.phone)
              AND c.id IS DISTINCT FROM customer_id
        ) THEN
            RAISE EXCEPTION 'An existing customer conflicts with % (%). Check the QA customer record.',
                fixture.name, fixture.phone;
        END IF;

        IF customer_id IS NULL THEN
            INSERT INTO public.pos_customers
                (id, distributor_id, name, phone, kind, group_id, delivery_address)
            VALUES (gen_random_uuid(), workspace_id, fixture.name, fixture.phone,
                    fixture.kind, customer_group_id,
                    CASE WHEN fixture.kind = 'pharmacy' THEN pharmacy_address ELSE '' END);
        ELSE
            UPDATE public.pos_customers c
            SET kind = fixture.kind,
                group_id = customer_group_id,
                delivery_address = CASE WHEN fixture.kind = 'pharmacy' AND pharmacy_address <> ''
                                        THEN pharmacy_address ELSE c.delivery_address END,
                delivery_lat = CASE WHEN fixture.kind = 'pharmacy' AND pharmacy_address <> ''
                                         AND c.delivery_address IS DISTINCT FROM pharmacy_address
                                    THEN NULL ELSE c.delivery_lat END,
                delivery_lng = CASE WHEN fixture.kind = 'pharmacy' AND pharmacy_address <> ''
                                         AND c.delivery_address IS DISTINCT FROM pharmacy_address
                                    THEN NULL ELSE c.delivery_lng END
            WHERE c.id = customer_id
              AND (c.kind IS DISTINCT FROM fixture.kind OR c.group_id IS DISTINCT FROM customer_group_id
                   OR (fixture.kind = 'pharmacy' AND pharmacy_address <> ''
                       AND c.delivery_address IS DISTINCT FROM pharmacy_address));
        END IF;
    END LOOP;

    INSERT INTO public.inventory_order_templates AS t (distributor_id, name, kind, items)
    VALUES (workspace_id, 'QA Restock', 'template', restock_items)
    ON CONFLICT (distributor_id, kind, lower(name)) WHERE archived_at IS NULL DO UPDATE
    SET items = EXCLUDED.items, updated_at = clock_timestamp()
    WHERE t.items IS DISTINCT FROM EXCLUDED.items;

    INSERT INTO public.invoice_settings AS i (distributor_id, appearance)
    VALUES (workspace_id, jsonb_build_object(
        'merchant', 'PharmaDev QA', 'address', 'QA Office, Islamabad',
        'footer', 'QA Receipt V1', 'thermalWidth', '80'
    ))
    ON CONFLICT (distributor_id) DO UPDATE
    SET appearance = i.appearance || EXCLUDED.appearance;

    INSERT INTO public.expiry_notification_settings
        (distributor_id, email_enabled, recipient, lead_days, lead_minutes,
         repeat_minutes, stock_email_enabled, stock_in_app)
    VALUES (workspace_id, send_expiry_email, test_inbox, 3, 4320, 60, send_stock_email, true)
    ON CONFLICT (distributor_id) DO UPDATE SET
        email_enabled = EXCLUDED.email_enabled,
        recipient = EXCLUDED.recipient,
        lead_days = EXCLUDED.lead_days,
        lead_minutes = EXCLUDED.lead_minutes,
        repeat_minutes = EXCLUDED.repeat_minutes,
        stock_email_enabled = EXCLUDED.stock_email_enabled,
        stock_in_app = EXCLUDED.stock_in_app;

    RAISE NOTICE 'QA setup complete. QA Restock contains 90 units at a total of PKR 802.50.';
END;
$pharmadev_qa$;
