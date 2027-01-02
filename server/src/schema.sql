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

-- =====================================================================
-- v2: hybrid slot system, holds, booking IDs, policies (idempotent)
-- =====================================================================
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Private hospitals and clinics are supported first; 'government' stays valid but is hidden unless the founder enables it.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='hospitals_type_check' AND pg_get_constraintdef(oid) LIKE '%clinic%') THEN
    ALTER TABLE hospitals DROP CONSTRAINT IF EXISTS hospitals_type_check;
    ALTER TABLE hospitals ADD CONSTRAINT hospitals_type_check CHECK (type IN ('government','private','clinic'));
  END IF;
END $$;

-- Optional per-hospital consultation fee (falls back to doctors.consultation_fee)
ALTER TABLE doctor_hospitals ADD COLUMN IF NOT EXISTS fee INT CHECK (fee IS NULL OR fee BETWEEN 0 AND 100000);

-- Break times inside a working session (e.g. lunch 13:00-14:00)
CREATE TABLE IF NOT EXISTS schedule_breaks (
  id          SERIAL PRIMARY KEY,
  schedule_id INT NOT NULL REFERENCES schedules(id) ON DELETE CASCADE,
  start_time  TIME NOT NULL,
  end_time    TIME NOT NULL,
  label       TEXT,
  CHECK (end_time > start_time)
);
CREATE INDEX IF NOT EXISTS idx_breaks_schedule ON schedule_breaks(schedule_id);
ALTER TABLE schedule_breaks ENABLE ROW LEVEL SECURITY;

-- Time off / blocked slots on a specific date. hospital_id NULL = all hospitals; times NULL = whole day.
CREATE TABLE IF NOT EXISTS schedule_exceptions (
  id          SERIAL PRIMARY KEY,
  doctor_id   INT NOT NULL REFERENCES doctors(user_id) ON DELETE CASCADE,
  hospital_id INT REFERENCES hospitals(id) ON DELETE CASCADE,
  exc_date    DATE NOT NULL,
  start_time  TIME,
  end_time    TIME,
  reason      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((start_time IS NULL) = (end_time IS NULL)),
  CHECK (start_time IS NULL OR end_time > start_time)
);
CREATE INDEX IF NOT EXISTS idx_exc_doctor_date ON schedule_exceptions(doctor_id, exc_date);
ALTER TABLE schedule_exceptions ENABLE ROW LEVEL SECURITY;

-- Appointment duration is independent from token validity (tokens.expires_at).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='appointments' AND column_name='duration_minutes') THEN
    ALTER TABLE appointments ADD COLUMN duration_minutes INT NOT NULL DEFAULT 15 CHECK (duration_minutes BETWEEN 5 AND 120);
    UPDATE appointments a SET duration_minutes = s.slot_minutes FROM schedules s WHERE a.schedule_id = s.id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='appointments' AND column_name='booking_code') THEN
    ALTER TABLE appointments ADD COLUMN booking_code TEXT;
    UPDATE appointments SET booking_code = 'BK-' || upper(substr(md5(id::text || clock_timestamp()::text), 1, 8))
      WHERE status IN ('pending_verification','confirmed','completed','expired');
  END IF;
END $$;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS reschedule_count INT NOT NULL DEFAULT 0;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS cancel_reason TEXT;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;
-- Time range of the appointment; used by the exclusion constraints below.
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS period tsrange
  GENERATED ALWAYS AS (tsrange(appt_date + slot_time, appt_date + slot_time + make_interval(mins => duration_minutes), '[)')) STORED;
CREATE UNIQUE INDEX IF NOT EXISTS uq_booking_code ON appointments (booking_code) WHERE booking_code IS NOT NULL;

-- A doctor can never have two overlapping active appointments (any hospital, any duration).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ex_doctor_no_overlap') THEN
    ALTER TABLE appointments ADD CONSTRAINT ex_doctor_no_overlap
      EXCLUDE USING gist (doctor_id WITH =, period WITH &&)
      WHERE (status IN ('awaiting_payment','pending_verification','confirmed','completed'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ex_patient_no_overlap') THEN
    ALTER TABLE appointments ADD CONSTRAINT ex_patient_no_overlap
      EXCLUDE USING gist (patient_id WITH =, period WITH &&)
      WHERE (status IN ('awaiting_payment','pending_verification','confirmed'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_appt_schedule_date ON appointments(schedule_id, appt_date);

-- Tokens can now also be cancelled (patient cancellation)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='tokens_status_check' AND pg_get_constraintdef(oid) LIKE '%cancelled%') THEN
    ALTER TABLE tokens DROP CONSTRAINT IF EXISTS tokens_status_check;
    ALTER TABLE tokens ADD CONSTRAINT tokens_status_check CHECK (status IN ('active','used','expired','rejected','cancelled'));
  END IF;
END $$;

ALTER TABLE refunds ADD COLUMN IF NOT EXISTS reason TEXT NOT NULL DEFAULT 'expired';

-- Audit trail of everything that happens to a booking (shown to the patient as history)
CREATE TABLE IF NOT EXISTS appointment_events (
  id             SERIAL PRIMARY KEY,
  appointment_id INT NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  event          TEXT NOT NULL,
  detail         JSONB,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_events_appt ON appointment_events(appointment_id);
ALTER TABLE appointment_events ENABLE ROW LEVEL SECURITY;

-- v3: virtual queue (live state is derived from these real records; nothing is stored as a "fake" number)
CREATE TABLE IF NOT EXISTS queue_sessions (
  id            SERIAL PRIMARY KEY,
  doctor_id     INT NOT NULL REFERENCES doctors(user_id) ON DELETE CASCADE,
  hospital_id   INT NOT NULL REFERENCES hospitals(id),
  queue_date    DATE NOT NULL,
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','on_break','paused','closed')),
  break_until   TIMESTAMPTZ,
  delay_minutes INT NOT NULL DEFAULT 0 CHECK (delay_minutes BETWEEN 0 AND 480),
  note          TEXT,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at      TIMESTAMPTZ,
  version       INT NOT NULL DEFAULT 1,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (doctor_id, hospital_id, queue_date)
);
ALTER TABLE queue_sessions ENABLE ROW LEVEL SECURITY;

ALTER TABLE appointments ADD COLUMN IF NOT EXISTS queue_status TEXT NOT NULL DEFAULT 'waiting';
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS arrived_at TIMESTAMPTZ;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS consult_started_at TIMESTAMPTZ;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS consult_ended_at TIMESTAMPTZ;
DO $$ BEGIN
  ALTER TABLE appointments ADD CONSTRAINT appointments_queue_status_check CHECK (queue_status IN ('waiting','in_consultation','done','skipped'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- A doctor can only be consulting one patient at a time (enforced by the database, not just the API)
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_consult_per_doctor ON appointments (doctor_id) WHERE queue_status = 'in_consultation';
CREATE INDEX IF NOT EXISTS idx_appt_queue ON appointments (doctor_id, hospital_id, appt_date) WHERE status IN ('confirmed','completed');
-- Legacy rows: anything already verified at reception before queues existed counts as arrived
UPDATE appointments a SET arrived_at = t.verified_at FROM tokens t WHERE t.appointment_id=a.id AND t.status='used' AND a.arrived_at IS NULL;

-- v4: receptionist role, arrivals, walk-ins, per-appointment delay
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'receptionist';
CREATE TABLE IF NOT EXISTS receptionist_hospitals (
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hospital_id INT NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, hospital_id)
);
ALTER TABLE receptionist_hospitals ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX IF NOT EXISTS receptionist_one_hospital ON receptionist_hospitals(user_id);
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_walk_in BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS gender TEXT;
DO $$ BEGIN
  ALTER TABLE patients ADD CONSTRAINT patients_gender_check CHECK (gender IS NULL OR gender IN ('male','female','other'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients (phone) WHERE phone IS NOT NULL;

ALTER TABLE appointments ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'online';
DO $$ BEGIN
  ALTER TABLE appointments ADD CONSTRAINT appointments_source_check CHECK (source IN ('online','walk_in'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS arrived_by INT REFERENCES users(id);
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS arrival_method TEXT;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS registered_by INT REFERENCES users(id);
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS cash_collected INT;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS delayed_until TIMESTAMPTZ;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS delay_reason TEXT;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS cancelled_by TEXT;

ALTER TABLE tokens ADD COLUMN IF NOT EXISTS extended_minutes INT NOT NULL DEFAULT 0;

-- ================= v5: payments verification, refund team, complaints =================
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'refund_team';

-- More Pakistani payment providers (all verified manually against the provider account - no card data is ever handled)
DO $$ BEGIN
  ALTER TABLE payment_methods DROP CONSTRAINT IF EXISTS payment_methods_kind_check;
  ALTER TABLE payment_methods ADD CONSTRAINT payment_methods_kind_check CHECK (kind IN ('jazzcash','easypaisa','nayapay','sadapay','raast','bank','other'));
END $$;
ALTER TABLE payment_methods ADD COLUMN IF NOT EXISTS bank_name TEXT;

-- Independent verification: a screenshot alone never confirms a payment
ALTER TABLE payments ADD COLUMN IF NOT EXISTS payer_account TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS received_amount INT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS verified_in_provider BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS receipt_no TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_receipt_no ON payments (receipt_no) WHERE receipt_no IS NOT NULL;

-- Refund workflow: pending -> approved -> processing -> processed (or rejected)
DO $$ BEGIN
  ALTER TABLE refunds DROP CONSTRAINT IF EXISTS refunds_status_check;
  ALTER TABLE refunds ADD CONSTRAINT refunds_status_check CHECK (status IN ('pending','approved','processing','processed','rejected'));
END $$;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS refund_percent INT NOT NULL DEFAULT 50;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS cause_note TEXT;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS payout_method TEXT;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS payout_account TEXT;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS payout_title TEXT;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS payout_started_at TIMESTAMPTZ;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS approved_by INT REFERENCES users(id);
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS payout_verified BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE refunds SET refund_percent = ROUND(refund_amount * 100.0 / original_amount)::int WHERE original_amount > 0;
UPDATE refunds SET payout_verified = TRUE WHERE status = 'processed';

CREATE TABLE IF NOT EXISTS refund_messages (
  id          SERIAL PRIMARY KEY,
  refund_id   INT NOT NULL REFERENCES refunds(id) ON DELETE CASCADE,
  sender_id   INT REFERENCES users(id),
  sender_role TEXT NOT NULL CHECK (sender_role IN ('patient','refund_team','founder','accountant','system')),
  body        TEXT NOT NULL,
  internal    BOOLEAN NOT NULL DEFAULT FALSE,   -- staff-only note, never shown to the patient
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_refund_messages ON refund_messages (refund_id, id);
ALTER TABLE refund_messages ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS complaints (
  id             SERIAL PRIMARY KEY,
  ticket_code    TEXT NOT NULL UNIQUE,
  patient_id     INT NOT NULL REFERENCES patients(user_id),
  category       TEXT NOT NULL CHECK (category IN ('refund','payment','appointment','doctor','hospital','other')),
  subject        TEXT NOT NULL,
  appointment_id INT REFERENCES appointments(id) ON DELETE SET NULL,
  refund_id      INT REFERENCES refunds(id) ON DELETE SET NULL,
  status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_complaints_patient ON complaints (patient_id, id DESC);
ALTER TABLE complaints ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS complaint_messages (
  id           SERIAL PRIMARY KEY,
  complaint_id INT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  sender_id    INT REFERENCES users(id),
  sender_role  TEXT NOT NULL,
  body         TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_complaint_messages ON complaint_messages (complaint_id, id);
ALTER TABLE complaint_messages ENABLE ROW LEVEL SECURITY;

ALTER TABLE appointments ADD COLUMN IF NOT EXISTS cancel_cause TEXT;

-- ===== v6: notifications, travel time, hospital coordinates =====
CREATE TABLE IF NOT EXISTS notifications (
  id             SERIAL PRIMARY KEY,
  user_id        INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL CHECK (kind IN ('booking_confirmed','turn_approaching','turn_now','cancelled','refund','payment','reminder','system')),
  title          TEXT NOT NULL,
  body           TEXT NOT NULL,
  appointment_id INT REFERENCES appointments(id) ON DELETE SET NULL,
  refund_id      INT REFERENCES refunds(id) ON DELETE SET NULL,
  dedupe_key     TEXT,
  email_pending  BOOLEAN NOT NULL DEFAULT FALSE,
  email_sent_at  TIMESTAMPTZ,
  read_at        TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_notification_dedupe ON notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, id DESC);
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

ALTER TABLE appointments ADD COLUMN IF NOT EXISTS travel_minutes INT CHECK (travel_minutes IS NULL OR travel_minutes BETWEEN 0 AND 600);
ALTER TABLE hospitals ADD COLUMN IF NOT EXISTS latitude  DOUBLE PRECISION CHECK (latitude  IS NULL OR latitude  BETWEEN -90  AND 90);
ALTER TABLE hospitals ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180);

-- ===== v7: admin role (day-to-day operator account, below the founder) =====
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'admin';

-- ===== v8: hospital/clinic codes + direct doctor<->patient chat (mobile app) =====
ALTER TABLE hospitals ADD COLUMN IF NOT EXISTS code TEXT;
UPDATE hospitals SET code = 'HC-' || lpad(id::text, 5, '0') WHERE code IS NULL;

CREATE TABLE IF NOT EXISTS chat_messages (
  id              SERIAL PRIMARY KEY,
  patient_id      INT NOT NULL REFERENCES patients(user_id) ON DELETE CASCADE,
  doctor_id       INT NOT NULL REFERENCES doctors(user_id) ON DELETE CASCADE,
  sender_role     TEXT NOT NULL CHECK (sender_role IN ('patient', 'doctor')),
  body            TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 3000),
  read_by_patient BOOLEAN NOT NULL DEFAULT FALSE,
  read_by_doctor  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_chat_pair ON chat_messages (patient_id, doctor_id, created_at);
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'hospital_admin';
CREATE TABLE IF NOT EXISTS hospital_managers (
 user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 hospital_id integer NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
 manage_staff boolean NOT NULL DEFAULT false,
 manage_schedule boolean NOT NULL DEFAULT false
);
ALTER TABLE hospital_managers ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ADD COLUMN IF NOT EXISTS refund_authorized boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS uq_refund_transfer ON refunds(payout_method,lower(trim(refund_reference))) WHERE refund_reference IS NOT NULL;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS delivered_at timestamptz;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS request_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_request ON chat_messages(patient_id,doctor_id,sender_role,request_id) WHERE request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_chat_access ON appointments(patient_id,doctor_id) WHERE status='confirmed';
CREATE UNIQUE INDEX IF NOT EXISTS uq_pending_plan ON subscriptions(patient_id) WHERE status='pending';
CREATE UNIQUE INDEX IF NOT EXISTS uq_plan_reference ON subscriptions(payment_method_id,lower(trim(reference))) WHERE status<>'rejected' AND reference IS NOT NULL;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS reviewed_by integer REFERENCES users(id);
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS verified_amount integer;
CREATE TABLE IF NOT EXISTS revoked_sessions (
 token_hash text PRIMARY KEY, expires_at timestamptz NOT NULL
);
ALTER TABLE revoked_sessions ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS revoked_sessions_expiry ON revoked_sessions(expires_at);
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS amends_id integer REFERENCES prescriptions(id) ON DELETE RESTRICT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS amendment_reason text;
CREATE UNIQUE INDEX IF NOT EXISTS uq_prescription_issue ON prescriptions(appointment_id) WHERE amends_id IS NULL AND appointment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_prescription_next ON prescriptions(amends_id) WHERE amends_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS chat_devices(
 token text PRIMARY KEY,
 user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 session_hash text NOT NULL,
 expires_at timestamptz NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE chat_devices ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS chat_devices_user ON chat_devices(user_id,expires_at);
CREATE INDEX IF NOT EXISTS chat_devices_session ON chat_devices(session_hash);

-- Apply once under the application schema owner, before deploying the new handlers.
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_until timestamptz;
CREATE TABLE IF NOT EXISTS security_events(
 id bigserial PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(),
 category text NOT NULL, severity text NOT NULL, actor integer, area text NOT NULL,
 action text NOT NULL, attempts int NOT NULL DEFAULT 1, reviewed_at timestamptz, reviewed_by integer
);
CREATE INDEX IF NOT EXISTS security_recent ON security_events(created_at DESC);
CREATE TABLE IF NOT EXISTS security_limits(
 bucket text PRIMARY KEY, hits int NOT NULL, until_at timestamptz NOT NULL,
 blocked_until timestamptz
);
CREATE TABLE IF NOT EXISTS security_sessions(
 id uuid PRIMARY KEY, user_id int NOT NULL REFERENCES users ON DELETE CASCADE,
 version int NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz DEFAULT now(),
 revoked boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS security_session_user ON security_sessions(user_id);
CREATE TABLE IF NOT EXISTS security_challenges(
 user_id int REFERENCES users ON DELETE CASCADE, purpose text, digest text NOT NULL,
 version int NOT NULL, attempts int DEFAULT 0, created_at timestamptz DEFAULT now(),
 expires_at timestamptz NOT NULL, PRIMARY KEY(user_id,purpose)
);
CREATE TABLE IF NOT EXISTS security_keys(
 user_id int PRIMARY KEY REFERENCES users ON DELETE CASCADE, credential text UNIQUE NOT NULL,
 public_key bytea NOT NULL, counter bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS security_alerts(
 slot text PRIMARY KEY, subject text NOT NULL, body text NOT NULL, created_at timestamptz DEFAULT now(),
 attempts int DEFAULT 0, next_try timestamptz DEFAULT now(), sent_at timestamptz
);
CREATE TABLE IF NOT EXISTS security_control(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), lockdown_until timestamptz
);
INSERT INTO security_control(singleton) VALUES(true) ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION public.ss_session_change() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.password_hash IS DISTINCT FROM OLD.password_hash OR NEW.role IS DISTINCT FROM OLD.role
 OR NEW.email IS DISTINCT FROM OLD.email OR NEW.is_active IS DISTINCT FROM OLD.is_active
 OR NEW.suspended_until IS DISTINCT FROM OLD.suspended_until OR NEW.session_version <> OLD.session_version THEN
   NEW.session_version := OLD.session_version + 1;
   DELETE FROM public.chat_devices WHERE user_id=OLD.id;
   UPDATE public.security_sessions SET revoked=true WHERE user_id=OLD.id AND NOT revoked;
   DELETE FROM public.security_challenges WHERE user_id=OLD.id;
 END IF;
 RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.ss_session_change() FROM PUBLIC;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='ss_change' AND tgrelid='public.users'::regclass) THEN
 CREATE TRIGGER ss_change BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.ss_session_change();
 END IF;
END $$;
-- Only the explicit SehatSlot tables, never unrelated Supabase schemas.
DO $$
DECLARE tbl text; client_role text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['users','patients','hospitals','doctors','doctor_hospitals','schedules','subscription_plans',
 'subscriptions','payment_methods','appointments','payments','tokens','refunds','prescriptions','prescription_items',
 'files','settings','contact_messages','audit_log','email_verifications','schedule_breaks','schedule_exceptions',
 'appointment_events','queue_sessions','receptionist_hospitals','refund_messages','complaints','complaint_messages',
 'notifications','chat_messages','hospital_managers','revoked_sessions','chat_devices','security_events','security_limits',
 'security_sessions','security_challenges','security_keys','security_alerts','security_control'] LOOP
   EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tbl);
   EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC',tbl);
   FOREACH client_role IN ARRAY ARRAY['anon','authenticated'] LOOP
     IF EXISTS(SELECT FROM pg_roles WHERE rolname=client_role) THEN
       EXECUTE format('REVOKE ALL ON public.%I FROM %I',tbl,client_role);
     END IF;
   END LOOP;
 END LOOP;
END $$;
ALTER TABLE security_events ADD COLUMN IF NOT EXISTS region_lat smallint;
ALTER TABLE security_events ADD COLUMN IF NOT EXISTS region_lon smallint;
ALTER TABLE security_events ADD COLUMN IF NOT EXISTS method text;
CREATE OR REPLACE FUNCTION public.ss_account_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='INSERT' AND NEW.role::text IN ('patient','doctor') THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND (NEW.role,NEW.is_active,NEW.password_hash,NEW.email,NEW.suspended_until)
   IS NOT DISTINCT FROM (OLD.role,OLD.is_active,OLD.password_hash,OLD.email,OLD.suspended_until) THEN RETURN NEW; END IF;
 INSERT INTO public.security_events(category,severity,area,action)
 VALUES('account_change',CASE WHEN NEW.role::text IN ('founder','admin','hospital_admin') THEN 'high' ELSE 'info' END,
 'database',TG_OP);
 RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.ss_account_audit() FROM PUBLIC;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='ss_user_audit' AND tgrelid='public.users'::regclass) THEN
   CREATE TRIGGER ss_user_audit AFTER INSERT OR UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.ss_account_audit();
 END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.doctor_feature_requests (
  id SERIAL PRIMARY KEY,
  doctor_id integer NOT NULL REFERENCES public.doctors(user_id) ON DELETE CASCADE,
  pmdc text NOT NULL CHECK (pmdc ~ '^[A-Z0-9][A-Z0-9/-]{1,30}[A-Z0-9]$' AND pmdc ~ '[0-9]'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','revoked')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by integer REFERENCES public.users(id),
  reviewed_at timestamptz,
  reason text
);
CREATE UNIQUE INDEX IF NOT EXISTS feature_open_doctor ON public.doctor_feature_requests(doctor_id) WHERE status IN ('pending','approved');
CREATE UNIQUE INDEX IF NOT EXISTS feature_approved_number ON public.doctor_feature_requests(regexp_replace(pmdc,'[^A-Z0-9]','','g')) WHERE status='approved';
CREATE INDEX IF NOT EXISTS feature_history ON public.doctor_feature_requests(doctor_id,id DESC);
ALTER TABLE public.doctor_feature_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.doctor_feature_requests FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON public.doctor_feature_requests FROM anon; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON public.doctor_feature_requests FROM authenticated; END IF;
END $$;
