-- Run after migrations 001–030 and the QA medicine/basic-data seeds.
-- Creates the QA companies if needed and fills blank profile fields.
BEGIN;
SET LOCAL search_path TO public, pg_catalog;

DO $qa$
DECLARE
  workspace uuid;
BEGIN
  SELECT id INTO STRICT workspace FROM distributors
  WHERE code='primary-distributor' AND name='PharmaDev QA' AND currency='PKR'
    AND (SELECT count(*) FROM distributors)=1
  FOR UPDATE;

  INSERT INTO suppliers (distributor_id,name,contact_name,email,address,drug_license,tax_number,notes)
  VALUES
    (workspace,'Company A','QA Contact A','company-a@example.test','QA Office A, Islamabad','QA-DL-A','QA-TAX-A','Synthetic supplier for QA.'),
    (workspace,'Company B','QA Contact B','company-b@example.test','QA Office B, Rawalpindi','QA-DL-B','QA-TAX-B','Synthetic supplier for QA.')
  ON CONFLICT (distributor_id,name) DO UPDATE SET
    contact_name=coalesce(nullif(suppliers.contact_name,''),excluded.contact_name),
    email=coalesce(nullif(suppliers.email,''),excluded.email),
    address=coalesce(nullif(suppliers.address,''),excluded.address),
    drug_license=coalesce(nullif(suppliers.drug_license,''),excluded.drug_license),
    tax_number=coalesce(nullif(suppliers.tax_number,''),excluded.tax_number),
    notes=coalesce(nullif(suppliers.notes,''),excluded.notes),
    profile_version=suppliers.profile_version+1
  WHERE '' IN (suppliers.contact_name,suppliers.email,suppliers.address,suppliers.drug_license,suppliers.tax_number,suppliers.notes);

  UPDATE medicines m SET preferred_supplier_id=s.id
  FROM suppliers s
  WHERE m.distributor_id=workspace AND s.distributor_id=workspace
    AND m.preferred_supplier_id IS NULL
    AND ((m.sku IN ('QA-A','QA-B','QA-C','QA-D') AND s.name='Company A')
      OR (m.sku IN ('QA-E','QA-F','QA-G','QA-H') AND s.name='Company B'));
END;
$qa$;

COMMIT;
