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
