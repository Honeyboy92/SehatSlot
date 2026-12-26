ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'hospital_admin';
CREATE TABLE IF NOT EXISTS hospital_managers (
 user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 hospital_id integer NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
 manage_staff boolean NOT NULL DEFAULT false,
 manage_schedule boolean NOT NULL DEFAULT false
);
ALTER TABLE hospital_managers ENABLE ROW LEVEL SECURITY;
