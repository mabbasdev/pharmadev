-- Requires migration 025. Safe to rerun after a reset or a fresh migration.
-- Create or rename the distributor in Super Admin > Configuration.
BEGIN;
SELECT public.pharmadev_seed_admin_defaults();
SELECT public.pharmadev_seed_admin_defaults(id) FROM public.distributors;
COMMIT;
