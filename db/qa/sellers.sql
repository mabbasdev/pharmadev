-- Run on the PharmaDev QA database. Replace each hash placeholder locally.
-- Use a different Better Auth password hash for each account.
BEGIN;
SET LOCAL search_path TO public, pg_catalog;

DO $qa$
DECLARE
  workspace uuid;
  seller record;
  user_key text;
BEGIN
  SELECT id INTO STRICT workspace FROM distributors
    WHERE code='primary-distributor' AND name='Yousaf Medical'
      AND (SELECT count(*) FROM distributors)=1 FOR UPDATE;

  FOR seller IN
    SELECT * FROM (VALUES
      ('qa-seller-alpha@example.invalid','QA Seller Alpha','03000000021','96d3d9d4150717be63312180dd9535e7:8703d3f814e06227e75ede2711e8736dd0af0d3541bd8a38c63cdf38053ea66b63aa75d971d4b56caf0297c6a31d6f5d9ddc9db56e8d491ba8003a72ee378274'),
      ('qa-seller-beta@example.invalid','QA Seller Beta','03000000022','96d3d9d4150717be63312180dd9535e7:8703d3f814e06227e75ede2711e8736dd0af0d3541bd8a38c63cdf38053ea66b63aa75d971d4b56caf0297c6a31d6f5d9ddc9db56e8d491ba8003a72ee378274'),
      ('qa-seller-gamma@example.invalid','QA Seller Gamma','03000000023','96d3d9d4150717be63312180dd9535e7:8703d3f814e06227e75ede2711e8736dd0af0d3541bd8a38c63cdf38053ea66b63aa75d971d4b56caf0297c6a31d6f5d9ddc9db56e8d491ba8003a72ee378274')
    ) AS fixture(email,name,phone,password_hash)
  LOOP
    SELECT id INTO user_key FROM pharmadev_auth_user WHERE email=seller.email;
    IF FOUND THEN
      IF EXISTS (
        SELECT 1 FROM pharmadev_sellers s JOIN pharmadev_access_account a ON a.user_id=s.user_id
        WHERE s.user_id=user_key AND s.distributor_id=workspace AND a.role='staff'
      ) THEN CONTINUE; END IF;
      RAISE EXCEPTION 'Email already belongs to another account: %',seller.email;
    END IF;

    IF seller.password_hash !~ '^[a-f0-9]{32}:[a-f0-9]{128}$' THEN
      RAISE EXCEPTION 'Supply a Better Auth password hash for %',seller.email;
    END IF;

    user_key:=gen_random_uuid()::text;
    INSERT INTO pharmadev_auth_user(id,name,email,"emailVerified")
      VALUES(user_key,seller.name,seller.email,true);
    INSERT INTO pharmadev_access_account(user_id,role) VALUES(user_key,'staff');
    INSERT INTO pharmadev_auth_account(id,"accountId","providerId","userId",password)
      VALUES(gen_random_uuid()::text,user_key,'credential',user_key,seller.password_hash);
    INSERT INTO pharmadev_sellers(user_id,distributor_id,phone)
      VALUES(user_key,workspace,seller.phone);
  END LOOP;
END;
$qa$;

COMMIT;
