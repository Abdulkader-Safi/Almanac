import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_sync_runs_source" AS ENUM('gsc', 'ga4');
  CREATE TYPE "public"."enum_sync_runs_kind" AS ENUM('backfill', 'nightly', 'resync');
  CREATE TYPE "public"."enum_sync_runs_status" AS ENUM('queued', 'running', 'done', 'failed', 'paused_quota');
  ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'sync';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'sync';
  CREATE TABLE "sync_runs" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"source" "enum_sync_runs_source" NOT NULL,
  	"property_ref" integer NOT NULL,
  	"kind" "enum_sync_runs_kind" NOT NULL,
  	"date_start" date NOT NULL,
  	"date_end" date NOT NULL,
  	"status" "enum_sync_runs_status" DEFAULT 'queued' NOT NULL,
  	"progress" integer DEFAULT 0 NOT NULL,
  	"google_calls" integer DEFAULT 0 NOT NULL,
  	"error" varchar,
  	"attempts" integer DEFAULT 0 NOT NULL,
  	"wait_until" timestamp(3) with time zone,
  	"started_at" timestamp(3) with time zone,
  	"finished_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE INDEX "sync_runs_status_idx" ON "sync_runs" USING btree ("status");
  CREATE INDEX "sync_runs_updated_at_idx" ON "sync_runs" USING btree ("updated_at");
  CREATE INDEX "sync_runs_created_at_idx" ON "sync_runs" USING btree ("created_at");
  CREATE INDEX "source_propertyRef_createdAt_idx" ON "sync_runs" USING btree ("source","property_ref","created_at");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "sync_runs" CASCADE;
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'cleanup', 'check-connections');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'cleanup', 'check-connections');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  DROP TYPE "public"."enum_sync_runs_source";
  DROP TYPE "public"."enum_sync_runs_kind";
  DROP TYPE "public"."enum_sync_runs_status";`)
}
