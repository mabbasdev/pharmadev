BEGIN;

CREATE TABLE pharmadev_auth_user (
  id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE CHECK (email = lower(email)),
  "emailVerified" boolean NOT NULL DEFAULT false, image text,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE pharmadev_auth_session (
  id text PRIMARY KEY, "expiresAt" timestamptz NOT NULL, token text NOT NULL UNIQUE,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
  "ipAddress" text, "userAgent" text,
  "userId" text NOT NULL REFERENCES pharmadev_auth_user(id) ON DELETE CASCADE
);
CREATE INDEX ON pharmadev_auth_session ("userId");
CREATE TABLE pharmadev_auth_account (
  id text PRIMARY KEY, "accountId" text NOT NULL, "providerId" text NOT NULL,
  "userId" text NOT NULL REFERENCES pharmadev_auth_user(id) ON DELETE CASCADE,
  "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz, scope text, password text,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("providerId", "accountId")
);
CREATE INDEX ON pharmadev_auth_account ("userId");
CREATE TABLE pharmadev_auth_verification (
  id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL, "expiresAt" timestamptz NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON pharmadev_auth_verification(identifier);
CREATE TABLE pharmadev_auth_rate_limit (
  id text PRIMARY KEY, key text NOT NULL UNIQUE, count integer NOT NULL, "lastRequest" bigint NOT NULL
);
CREATE TABLE pharmadev_access_account (
  user_id text PRIMARY KEY REFERENCES pharmadev_auth_user(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('staff', 'admin')),
  revoked_at timestamptz, reason text NOT NULL DEFAULT ''
);
CREATE TABLE pharmadev_client_access (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  device_limit integer NOT NULL DEFAULT 3 CHECK (device_limit BETWEEN 1 AND 100),
  suspended boolean NOT NULL DEFAULT false, reason text NOT NULL DEFAULT ''
);
INSERT INTO pharmadev_client_access DEFAULT VALUES;
CREATE TABLE pharmadev_access_browser (
  fingerprint text PRIMARY KEY CHECK (length(fingerprint) = 64),
  label text NOT NULL, last_email text NOT NULL, last_seen timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE TABLE pharmadev_browser_session (
  session_id text PRIMARY KEY REFERENCES pharmadev_auth_session(id) ON DELETE CASCADE,
  fingerprint text NOT NULL REFERENCES pharmadev_access_browser(fingerprint)
);
CREATE INDEX ON pharmadev_browser_session(fingerprint);
CREATE TABLE pharmadev_admin_notice (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient text REFERENCES pharmadev_access_account(user_id) ON DELETE CASCADE,
  title text NOT NULL, body text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('message','alert','notification')),
  created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz
);
CREATE TABLE pharmadev_admin_notice_ack (
  notice_id uuid NOT NULL REFERENCES pharmadev_admin_notice(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES pharmadev_access_account(user_id) ON DELETE CASCADE,
  acknowledged_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (notice_id, user_id)
);
CREATE TABLE pharmadev_deployment_credentials (
  service text PRIMARY KEY CHECK (service IN ('neon','imagekit','better-auth')),
  account_label text NOT NULL DEFAULT '', vault_reference text NOT NULL DEFAULT '',
  encrypted_value text
);

-- Serialize new browser registrations and cap edits against the deployment's settings row.
CREATE FUNCTION pharmadev_bind_browser(p_session text, p_fingerprint text, p_label text)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE settings pharmadev_client_access%ROWTYPE;
        access_record record;
        browser pharmadev_access_browser%ROWTYPE;
BEGIN
  SELECT * INTO STRICT settings FROM pharmadev_client_access WHERE singleton FOR UPDATE;
  SELECT a.role,a.revoked_at,a.reason,u.email INTO access_record
  FROM pharmadev_auth_session s JOIN pharmadev_access_account a ON a.user_id=s."userId"
    JOIN pharmadev_auth_user u ON u.id=a.user_id
  WHERE s.id=p_session AND s."expiresAt">now();
  IF NOT FOUND OR access_record.role<>'staff' THEN RETURN 'invalid'; END IF;
  IF access_record.revoked_at IS NOT NULL THEN RETURN 'revoked'; END IF;
  IF settings.suspended THEN RETURN 'suspended'; END IF;
  SELECT * INTO browser FROM pharmadev_access_browser WHERE fingerprint=p_fingerprint;
  IF FOUND THEN
    IF browser.revoked_at IS NOT NULL THEN RETURN 'browser-revoked'; END IF;
  ELSIF (SELECT count(*) FROM pharmadev_access_browser WHERE revoked_at IS NULL)>=settings.device_limit THEN
    RETURN 'device-limit';
  END IF;
  INSERT INTO pharmadev_access_browser(fingerprint,label,last_email)
  VALUES (p_fingerprint,left(p_label,180),access_record.email)
  ON CONFLICT(fingerprint) DO UPDATE SET last_seen=now(),last_email=excluded.last_email;
  INSERT INTO pharmadev_browser_session VALUES(p_session,p_fingerprint);
  RETURN 'ok';
END;
$$;

-- Server-generated SQL supplies only a Better Auth password hash.
CREATE FUNCTION pharmadev_set_login(p_email text, p_name text, p_password_hash text, p_role text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE uid text;
BEGIN
  IF p_role NOT IN ('staff','admin') OR length(trim(p_name)) NOT BETWEEN 1 AND 160
     OR p_password_hash !~ '^[a-f0-9]{32}:[a-f0-9]{128}$' THEN
    RAISE EXCEPTION 'Invalid login details or password hash';
  END IF;
  INSERT INTO pharmadev_auth_user(id,name,email,"emailVerified")
    VALUES(gen_random_uuid()::text,trim(p_name),lower(trim(p_email)),true)
  ON CONFLICT(email) DO UPDATE SET name=excluded.name,"updatedAt"=now()
  RETURNING id INTO uid;
  INSERT INTO pharmadev_access_account(user_id,role) VALUES(uid,p_role)
  ON CONFLICT(user_id) DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM pharmadev_access_account WHERE user_id=uid AND role=p_role) THEN
    RAISE EXCEPTION 'Existing account has a different role';
  END IF;
  INSERT INTO pharmadev_auth_account(id,"accountId","providerId","userId",password)
    VALUES(gen_random_uuid()::text,uid,'credential',uid,p_password_hash)
  ON CONFLICT("providerId","accountId") DO UPDATE SET password=excluded.password,"updatedAt"=now();
  DELETE FROM pharmadev_auth_session WHERE "userId"=uid;
END;
$$;

ALTER TABLE pos_customers ADD COLUMN contact_email text NOT NULL DEFAULT '',
  ADD COLUMN contact_name text NOT NULL DEFAULT '',
  ADD COLUMN license_expires_on date,
  ADD CONSTRAINT customer_contact_lengths CHECK (length(contact_email)<=160 AND length(contact_name)<=160),
  ADD CONSTRAINT customer_license_expiry_kind CHECK (kind='pharmacy' OR license_expires_on IS NULL);

COMMIT;
