-- Consent records are evidence (DPDP Act 2023): never deleted, and the only permitted change
-- is setting withdrawn_at once (NULL -> timestamp). Enforced here so no code path can bypass it.
CREATE OR REPLACE FUNCTION consents_append_only() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'consents are append-only: rows cannot be deleted';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.purpose IS DISTINCT FROM OLD.purpose
     OR NEW.policy_version IS DISTINCT FROM OLD.policy_version
     OR NEW.granted_at IS DISTINCT FROM OLD.granted_at
     OR NEW.ip_hash IS DISTINCT FROM OLD.ip_hash
     OR OLD.withdrawn_at IS NOT NULL
     OR NEW.withdrawn_at IS NULL THEN
    RAISE EXCEPTION 'consents are append-only: only withdrawn_at may be set, once';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER consents_append_only_trg
  BEFORE UPDATE OR DELETE ON consents
  FOR EACH ROW EXECUTE FUNCTION consents_append_only();
