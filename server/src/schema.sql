-- SehatSlot database schema (PostgreSQL)

DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('patient','doctor','accountant','founder');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  role          user_role NOT NULL,
  full_name     TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  google_id     TEXT UNIQUE,
  profile_picture TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS patients (
  user_id    INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  patient_code TEXT NOT NULL UNIQUE,
  age        INT CHECK (age BETWEEN 0 AND 130)
);

CREATE TABLE IF NOT EXISTS hospitals (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('government','private')),
  location    TEXT NOT NULL,
  address     TEXT,
  image       TEXT,
  details     TEXT,
  phone       TEXT,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  approved    BOOLEAN NOT NULL DEFAULT TRUE,   -- hospitals added by doctors wait for founder approval
  created_by  INT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS doctors (
  user_id       INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  doctor_code   TEXT NOT NULL UNIQUE,
  specialization TEXT NOT NULL,
  qualifications TEXT NOT NULL,
  experience_years INT NOT NULL DEFAULT 0,
  is_surgeon    BOOLEAN NOT NULL DEFAULT FALSE,
  bio           TEXT,
  consultation_fee INT NOT NULL DEFAULT 1000,
  affiliation_text TEXT,
  featured      BOOLEAN NOT NULL DEFAULT FALSE,
  verified      BOOLEAN NOT NULL DEFAULT FALSE,
  rejected      BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS doctor_hospitals (
  id          SERIAL PRIMARY KEY,
  doctor_id   INT NOT NULL REFERENCES doctors(user_id) ON DELETE CASCADE,
  hospital_id INT NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  UNIQUE (doctor_id, hospital_id)
);

-- Weekly availability: day_of_week 0=Sunday .. 6=Saturday
CREATE TABLE IF NOT EXISTS schedules (
  id           SERIAL PRIMARY KEY,
  doctor_id    INT NOT NULL REFERENCES doctors(user_id) ON DELETE CASCADE,
  hospital_id  INT NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  day_of_week  INT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time   TIME NOT NULL,
  end_time     TIME NOT NULL,
  slot_minutes INT NOT NULL DEFAULT 15 CHECK (slot_minutes BETWEEN 5 AND 120),
  max_tokens   INT NOT NULL DEFAULT 20 CHECK (max_tokens > 0),
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  CHECK (end_time > start_time)
);

CREATE TABLE IF NOT EXISTS subscription_plans (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL UNIQUE CHECK (name IN ('Bronze','Silver','Gold')),
  price         INT NOT NULL,
  discount_percent INT NOT NULL CHECK (discount_percent BETWEEN 0 AND 100),
  duration_days INT NOT NULL,
  benefits      TEXT NOT NULL,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id          SERIAL PRIMARY KEY,
  patient_id  INT NOT NULL REFERENCES patients(user_id) ON DELETE CASCADE,
  plan_id     INT NOT NULL REFERENCES subscription_plans(id),
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','expired','rejected')),
  amount      INT NOT NULL,
  payment_method_id INT,
  screenshot  TEXT,
  reference   TEXT,
  starts_at   TIMESTAMPTZ,
  ends_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payment_methods (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('jazzcash','easypaisa','nayapay','bank','other')),
  account_title TEXT NOT NULL,
  account_number TEXT NOT NULL,
  instructions  TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS appointments (
  id            SERIAL PRIMARY KEY,
  patient_id    INT NOT NULL REFERENCES patients(user_id),
  doctor_id     INT NOT NULL REFERENCES doctors(user_id),
  hospital_id   INT NOT NULL REFERENCES hospitals(id),
  schedule_id   INT REFERENCES schedules(id),
  appt_date     DATE NOT NULL,
  slot_time     TIME NOT NULL,
  -- awaiting_payment -> pending_verification -> confirmed -> completed | expired | cancelled | rejected
  status        TEXT NOT NULL DEFAULT 'awaiting_payment'
                CHECK (status IN ('awaiting_payment','pending_verification','confirmed','completed','expired','cancelled','rejected')),
  fee           INT NOT NULL,
  discount      INT NOT NULL DEFAULT 0,
  amount_due    INT NOT NULL,
  doctor_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  hold_until    TIMESTAMPTZ,            -- unpaid bookings release their slot after this time
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Prevent duplicate bookings of the same slot (only active appointments hold a slot)
CREATE UNIQUE INDEX IF NOT EXISTS uq_slot_active
  ON appointments (doctor_id, hospital_id, appt_date, slot_time)
  WHERE status IN ('awaiting_payment','pending_verification','confirmed','completed');
-- A patient cannot hold two active bookings at the same time
CREATE UNIQUE INDEX IF NOT EXISTS uq_patient_time_active
  ON appointments (patient_id, appt_date, slot_time)
  WHERE status IN ('awaiting_payment','pending_verification','confirmed');

CREATE TABLE IF NOT EXISTS payments (
  id             SERIAL PRIMARY KEY,
  appointment_id INT NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  patient_id     INT NOT NULL REFERENCES patients(user_id),
  method_id      INT REFERENCES payment_methods(id),
  amount         INT NOT NULL,
  reference      TEXT,
  screenshot     TEXT,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by    INT REFERENCES users(id),
  reviewed_at    TIMESTAMPTZ,
  review_note    TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_ref ON payments (method_id, reference) WHERE reference IS NOT NULL AND status <> 'rejected';

CREATE TABLE IF NOT EXISTS tokens (
  id             SERIAL PRIMARY KEY,
  appointment_id INT NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
  token_number   TEXT NOT NULL UNIQUE,
  verification_code TEXT NOT NULL UNIQUE,
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','used','expired','rejected')),
  expires_at     TIMESTAMPTZ NOT NULL,
  verified_by    INT REFERENCES users(id),
  verified_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS refunds (
  id             SERIAL PRIMARY KEY,
  appointment_id INT NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE, -- one refund per appointment
  patient_id     INT NOT NULL REFERENCES patients(user_id),
  original_amount INT NOT NULL,
  refund_amount  INT NOT NULL,                 -- exactly 50% of amount paid
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processed','rejected')),
  due_by         TIMESTAMPTZ NOT NULL,          -- 48h window from eligibility
  refund_reference TEXT,
  processed_by   INT REFERENCES users(id),
  processed_at   TIMESTAMPTZ,
  note           TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS prescriptions (
  id             SERIAL PRIMARY KEY,
  appointment_id INT REFERENCES appointments(id) ON DELETE SET NULL,
  doctor_id      INT NOT NULL REFERENCES doctors(user_id),
  patient_id     INT NOT NULL REFERENCES patients(user_id),
  diagnosis_notes TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS prescription_items (
  id              SERIAL PRIMARY KEY,
  prescription_id INT NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
  medicine        TEXT NOT NULL,
  dosage          TEXT NOT NULL,
  instructions    TEXT,
  duration        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS files (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  folder     TEXT NOT NULL CHECK (folder IN ('profiles','hospitals','payments','site')),
  mime       TEXT NOT NULL,
  data       BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE files ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS contact_messages (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  message    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id         SERIAL PRIMARY KEY,
  user_id    INT REFERENCES users(id),
  action     TEXT NOT NULL,
  detail     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_appt_patient ON appointments(patient_id);
CREATE INDEX IF NOT EXISTS idx_appt_doctor ON appointments(doctor_id, appt_date);
CREATE INDEX IF NOT EXISTS idx_tokens_status ON tokens(status, expires_at);

CREATE TABLE IF NOT EXISTS email_verifications (
  email      TEXT PRIMARY KEY,
  code_hash  TEXT NOT NULL,
  payload    JSONB NOT NULL,
  attempts   INT NOT NULL DEFAULT 0,
  sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE email_verifications ENABLE ROW LEVEL SECURITY;
