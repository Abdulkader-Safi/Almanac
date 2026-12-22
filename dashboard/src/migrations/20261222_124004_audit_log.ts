import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_audit_log_kind" AS ENUM('mcp_call', 'admin_action', 'sign_in');
  CREATE TYPE "public"."enum_audit_log_source" AS ENUM('history', 'google', 'mixed', 'none');
  CREATE TYPE "public"."enum_audit_log_outcome" AS ENUM('ok', 'denied', 'error');
  CREATE TABLE "audit_log" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"at" timestamp(3) with time zone NOT NULL,
  	"kind" "enum_audit_log_kind" NOT NULL,
  	"user_id" integer,
  	"user_email" varchar NOT NULL,
  	"client_name" varchar NOT NULL,
  	"tool" varchar NOT NULL,
  	"properties" jsonb,
  	"args" jsonb,
  	"source" "enum_audit_log_source" DEFAULT 'none' NOT NULL,
  	"google_calls" numeric DEFAULT 0 NOT NULL,
  	"result_chars" numeric,
  	"duration_ms" numeric,
  	"outcome" "enum_audit_log_outcome" DEFAULT 'ok' NOT NULL,
  	"error" varchar
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "audit_log_id" integer;
  ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "audit_log_at_idx" ON "audit_log" USING btree ("at");
  CREATE INDEX "audit_log_user_idx" ON "audit_log" USING btree ("user_id");
  CREATE INDEX "user_at_idx" ON "audit_log" USING btree ("user_id","at");
  CREATE INDEX "tool_at_idx" ON "audit_log" USING btree ("tool","at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_audit_log_fk" FOREIGN KEY ("audit_log_id") REFERENCES "public"."audit_log"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_audit_log_id_idx" ON "payload_locked_documents_rels" USING btree ("audit_log_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "audit_log" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "audit_log" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_audit_log_fk";
  
  DROP INDEX "payload_locked_documents_rels_audit_log_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "audit_log_id";
  DROP TYPE "public"."enum_audit_log_kind";
  DROP TYPE "public"."enum_audit_log_source";
  DROP TYPE "public"."enum_audit_log_outcome";`)
}
