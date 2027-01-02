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
