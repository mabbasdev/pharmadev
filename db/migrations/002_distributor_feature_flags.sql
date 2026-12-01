BEGIN;

CREATE TABLE distributor_feature_flags (
    distributor_id uuid NOT NULL REFERENCES distributors (id),
    feature_key text NOT NULL CHECK (feature_key ~ '^[a-z][a-z0-9_]*$'),
    enabled boolean NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (distributor_id, feature_key)
);

COMMIT;
