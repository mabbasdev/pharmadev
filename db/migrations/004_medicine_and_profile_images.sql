BEGIN;

ALTER TABLE medicines ADD COLUMN archived_at timestamptz;

CREATE TABLE medicine_images (
    distributor_id uuid NOT NULL,
    medicine_id uuid NOT NULL,
    slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 5),
    imagekit_file_id text NOT NULL,
    url text NOT NULL,
    PRIMARY KEY (distributor_id, medicine_id, slot),
    FOREIGN KEY (distributor_id, medicine_id) REFERENCES medicines (distributor_id, id)
);

CREATE TABLE profile_images (
    distributor_id uuid NOT NULL REFERENCES distributors (id),
    profile_id uuid NOT NULL,
    imagekit_file_id text NOT NULL,
    url text NOT NULL,
    PRIMARY KEY (distributor_id, profile_id)
);

COMMIT;
