-- Run on the PharmaDev QA database. All three records are fictional.
BEGIN;
SET LOCAL search_path TO public, pg_catalog;

DO $qa$
DECLARE
  workspace uuid;
  expiry date := (statement_timestamp() AT TIME ZONE 'Asia/Karachi')::date+365;
BEGIN
  SELECT id INTO STRICT workspace FROM distributors
    WHERE code='primary-distributor' AND name='PharmaDev QA'
      AND (SELECT count(*) FROM distributors)=1 FOR UPDATE;

  INSERT INTO delivery_riders(id,distributor_id,name,phone,address,license_number,license_expires_on,vehicle,verified,active)
  VALUES
    ('aceb8314-135e-4f3a-b71b-25c81d181a36',workspace,'QA Rider Alpha','03000000011','QA route Alpha','QA-RDL-01',expiry,'QA-BIKE-01',true,true),
    ('e8927a5b-09e2-43aa-8501-bfe7cd2af236',workspace,'QA Rider Beta','03000000012','QA route Beta','QA-RDL-02',expiry,'QA-BIKE-02',true,true),
    ('41db586d-4490-48d8-a890-4e19ffc99166',workspace,'QA Rider Inactive','03000000013','QA route Inactive','QA-RDL-03',expiry,'QA-BIKE-03',false,false)
  ON CONFLICT (id) DO NOTHING;
END;
$qa$;

COMMIT;
