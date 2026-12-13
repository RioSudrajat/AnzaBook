DROP INDEX "admin_audit_logs_created_idx";--> statement-breakpoint
DROP INDEX "admin_audit_logs_actor_created_idx";--> statement-breakpoint
DROP INDEX "admin_audit_logs_action_idx";--> statement-breakpoint
CREATE INDEX "reading_sessions_created_user_idx" ON "reading_sessions" USING btree ("created_at" DESC NULLS LAST,"user_id");--> statement-breakpoint
CREATE INDEX "reading_sessions_book_created_idx" ON "reading_sessions" USING btree ("book_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "membership_orders_paid_effective_at_idx" ON "membership_orders" USING btree (COALESCE("paid_at", "created_at")) WHERE "membership_orders"."status" = 'paid';--> statement-breakpoint
CREATE INDEX "book_purchases_paid_effective_at_idx" ON "book_purchases" USING btree (COALESCE("paid_at", "created_at")) WHERE "book_purchases"."status" = 'paid';--> statement-breakpoint
CREATE INDEX "admin_audit_logs_created_id_idx" ON "admin_audit_logs" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "admin_audit_logs_actor_created_id_idx" ON "admin_audit_logs" USING btree ("actor_user_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "admin_audit_logs_action_created_id_idx" ON "admin_audit_logs" USING btree ("action","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "admin_audit_logs_target_type_created_id_idx" ON "admin_audit_logs" USING btree ("target_type","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "admin_audit_logs_req_id_idx" ON "admin_audit_logs" USING btree ("req_id") WHERE "admin_audit_logs"."req_id" IS NOT NULL;--> statement-breakpoint
CREATE OR REPLACE FUNCTION prevent_admin_audit_logs_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'admin_audit_logs is append-only; DELETE is forbidden'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.actor_user_id IS NOT NULL
       AND NEW.actor_user_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM "user" u WHERE u.id = OLD.actor_user_id)
       AND NEW.id IS NOT DISTINCT FROM OLD.id
       AND NEW.actor_name IS NOT DISTINCT FROM OLD.actor_name
       AND NEW.actor_email IS NOT DISTINCT FROM OLD.actor_email
       AND NEW.actor_role IS NOT DISTINCT FROM OLD.actor_role
       AND NEW.action IS NOT DISTINCT FROM OLD.action
       AND NEW.target_type IS NOT DISTINCT FROM OLD.target_type
       AND NEW.target_id IS NOT DISTINCT FROM OLD.target_id
       AND NEW.reason IS NOT DISTINCT FROM OLD.reason
       AND NEW.metadata_json IS NOT DISTINCT FROM OLD.metadata_json
       AND NEW.req_id IS NOT DISTINCT FROM OLD.req_id
       AND NEW.ip_address IS NOT DISTINCT FROM OLD.ip_address
       AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
    THEN
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'admin_audit_logs is append-only; UPDATE is forbidden'
      USING ERRCODE = '42501';
  END IF;

  RETURN NULL;
END;
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS admin_audit_logs_immutable_trg ON "admin_audit_logs";--> statement-breakpoint
CREATE TRIGGER admin_audit_logs_immutable_trg
BEFORE UPDATE OR DELETE ON "admin_audit_logs"
FOR EACH ROW
EXECUTE FUNCTION prevent_admin_audit_logs_mutation();
