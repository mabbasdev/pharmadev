BEGIN;

CREATE TABLE medicine_catalog_preferences (
    distributor_id uuid NOT NULL REFERENCES distributors (id),
    profile_id uuid NOT NULL,
    hidden_columns jsonb NOT NULL CHECK (jsonb_typeof(hidden_columns) = 'array'),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (distributor_id, profile_id)
);

COMMIT;
