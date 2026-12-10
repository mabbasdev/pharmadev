-- Run only on an isolated QA branch with the PharmaDev QA distributor (PKR).
DO $qa$
DECLARE workspace_id uuid;
BEGIN
  SELECT id INTO STRICT workspace_id FROM public.distributors
  WHERE code = 'primary-distributor' AND name = 'PharmaDev QA' AND currency = 'PKR'
    AND (SELECT count(*) FROM public.distributors) = 1
  FOR UPDATE;

  INSERT INTO public.warehouses (distributor_id, code, name, location)
  VALUES (workspace_id, 'MAIN', 'Main Warehouse', 'Islamabad'),
         (workspace_id, 'EAST', 'East Warehouse', 'Rawalpindi'),
         (workspace_id, 'TEMP', 'Temporary Warehouse', 'QA only')
  ON CONFLICT (distributor_id, code) DO NOTHING;
END
$qa$;
