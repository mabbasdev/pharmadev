-- PharmaDev client bootstrap for schema migrations 001–017.
-- Run after the data-only reset or after applying migrations 001–017.
-- Edit the two client settings below before the first run.
-- Re-running fills missing defaults and preserves existing client settings.

BEGIN;
SET LOCAL search_path TO public, pg_catalog;

DO $pharmadev_client$
DECLARE
    client_name text := 'PharmaDev QA';
    client_currency text := 'PKR';
    workspace_id uuid;
BEGIN
    -- The current application resolves this workspace by its code.
    INSERT INTO public.distributors (code, name, currency)
    VALUES ('primary-distributor', btrim(client_name), upper(btrim(client_currency)))
    ON CONFLICT (code) DO NOTHING;

    SELECT id, name INTO STRICT workspace_id, client_name
    FROM public.distributors
    WHERE code = 'primary-distributor';

    -- Required form lookups. General and Unspecified are neutral choices.
    INSERT INTO public.medicine_types (code, name) VALUES
        ('tablet', 'Tablet'), ('capsule', 'Capsule'), ('bottle', 'Bottle'),
        ('inhaler', 'Inhaler'), ('tube', 'Tube'), ('sachet', 'Sachet'),
        ('injection', 'Injection'), ('other', 'Other')
    ON CONFLICT DO NOTHING;

    INSERT INTO public.medicine_units (distributor_id, name)
    SELECT workspace_id, unit.name
    FROM (VALUES ('Tablet'), ('Capsule'), ('Bottle'), ('Inhaler'),
                 ('Tube'), ('Sachet'), ('Injection'), ('Unit')) AS unit(name)
    ON CONFLICT (distributor_id, name) DO NOTHING;

    INSERT INTO public.medicine_categories (distributor_id, name)
    VALUES (workspace_id, 'General')
    ON CONFLICT (distributor_id, name) DO NOTHING;

    INSERT INTO public.medicine_brands (distributor_id, name)
    VALUES (workspace_id, 'Unspecified')
    ON CONFLICT (distributor_id, name) DO NOTHING;

    INSERT INTO public.invoice_settings (distributor_id, appearance)
    VALUES (workspace_id, jsonb_build_object(
        'merchant', client_name,
        'address', '', 'phone', '', 'email', '', 'website', '',
        'footer', 'Thank you for your purchase. Please keep this receipt for your records.',
        'thermalWidth', '80'
    ))
    ON CONFLICT (distributor_id) DO NOTHING;

    INSERT INTO public.expiry_notification_settings
        (distributor_id, email_enabled, recipient, lead_days, lead_minutes,
         repeat_minutes, stock_email_enabled, stock_in_app)
    VALUES (workspace_id, false, '', 30, 43200, 1440, false, true)
    ON CONFLICT (distributor_id) DO NOTHING;

    -- Feature flags and per-browser profile preferences use application
    -- defaults until a user saves a change.
END;
$pharmadev_client$;

COMMIT;

SELECT d.code AS workspace_code, d.name AS workspace_name, d.currency,
       (SELECT count(*) FROM public.medicine_types) AS medicine_types,
       (SELECT count(*) FROM public.medicine_units u WHERE u.distributor_id = d.id) AS units,
       (SELECT count(*) FROM public.medicines m WHERE m.distributor_id = d.id) AS medicines,
       (SELECT count(*) FROM public.pos_customers c WHERE c.distributor_id = d.id) AS customers,
       (SELECT count(*) FROM public.inventory_documents i WHERE i.distributor_id = d.id) AS inventory_documents
FROM public.distributors d
WHERE d.code = 'primary-distributor';
