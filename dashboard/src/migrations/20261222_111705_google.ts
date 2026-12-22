import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_google_connections_kind" AS ENUM('oauth', 'service_account');
  CREATE TYPE "public"."enum_google_connections_status" AS ENUM('connected', 'needs_attention', 'disconnected');
  CREATE TYPE "public"."enum_gsc_properties_property_type" AS ENUM('domain', 'url_prefix', 'platform');
  CREATE TYPE "public"."enum_gsc_properties_backfill_status" AS ENUM('none', 'queued', 'running', 'done', 'failed');
  CREATE TYPE "public"."enum_ga4_properties_backfill_status" AS ENUM('none', 'queued', 'running', 'done', 'failed');
  CREATE TABLE "google_connections" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"kind" "enum_google_connections_kind" NOT NULL,
  	"email" varchar NOT NULL,
  	"secret" varchar,
  	"scopes" varchar,
  	"status" "enum_google_connections_status" DEFAULT 'connected' NOT NULL,
  	"last_error" varchar,
  	"last_checked_at" timestamp(3) with time zone,
  	"added_by_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "gsc_properties_access" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"connection_id" integer NOT NULL,
  	"permission_level" varchar
  );
  
  CREATE TABLE "gsc_properties" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"site_url" varchar NOT NULL,
  	"property_type" "enum_gsc_properties_property_type" NOT NULL,
  	"enabled" boolean DEFAULT false NOT NULL,
  	"active_connection_id" integer,
  	"backfill_status" "enum_gsc_properties_backfill_status" DEFAULT 'none' NOT NULL,
  	"backfill_progress" numeric DEFAULT 0,
  	"last_sync_at" timestamp(3) with time zone,
  	"last_error" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "ga4_properties_access" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"connection_id" integer NOT NULL,
  	"permission_level" varchar
  );
  
  CREATE TABLE "ga4_properties" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"property_id" varchar NOT NULL,
  	"display_name" varchar NOT NULL,
  	"account_name" varchar,
  	"time_zone" varchar,
  	"currency_code" varchar,
  	"enabled" boolean DEFAULT false NOT NULL,
  	"active_connection_id" integer,
  	"backfill_status" "enum_ga4_properties_backfill_status" DEFAULT 'none' NOT NULL,
  	"backfill_progress" numeric DEFAULT 0,
  	"last_sync_at" timestamp(3) with time zone,
  	"last_error" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "google_connections_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "gsc_properties_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "ga4_properties_id" integer;
  ALTER TABLE "google_connections" ADD CONSTRAINT "google_connections_added_by_id_users_id_fk" FOREIGN KEY ("added_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "gsc_properties_access" ADD CONSTRAINT "gsc_properties_access_connection_id_google_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."google_connections"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "gsc_properties_access" ADD CONSTRAINT "gsc_properties_access_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."gsc_properties"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "gsc_properties" ADD CONSTRAINT "gsc_properties_active_connection_id_google_connections_id_fk" FOREIGN KEY ("active_connection_id") REFERENCES "public"."google_connections"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "ga4_properties_access" ADD CONSTRAINT "ga4_properties_access_connection_id_google_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."google_connections"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "ga4_properties_access" ADD CONSTRAINT "ga4_properties_access_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."ga4_properties"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "ga4_properties" ADD CONSTRAINT "ga4_properties_active_connection_id_google_connections_id_fk" FOREIGN KEY ("active_connection_id") REFERENCES "public"."google_connections"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "google_connections_email_idx" ON "google_connections" USING btree ("email");
  CREATE INDEX "google_connections_added_by_idx" ON "google_connections" USING btree ("added_by_id");
  CREATE INDEX "google_connections_updated_at_idx" ON "google_connections" USING btree ("updated_at");
  CREATE INDEX "google_connections_created_at_idx" ON "google_connections" USING btree ("created_at");
  CREATE INDEX "gsc_properties_access_order_idx" ON "gsc_properties_access" USING btree ("_order");
  CREATE INDEX "gsc_properties_access_parent_id_idx" ON "gsc_properties_access" USING btree ("_parent_id");
  CREATE INDEX "gsc_properties_access_connection_idx" ON "gsc_properties_access" USING btree ("connection_id");
  CREATE UNIQUE INDEX "gsc_properties_site_url_idx" ON "gsc_properties" USING btree ("site_url");
  CREATE INDEX "gsc_properties_enabled_idx" ON "gsc_properties" USING btree ("enabled");
  CREATE INDEX "gsc_properties_active_connection_idx" ON "gsc_properties" USING btree ("active_connection_id");
  CREATE INDEX "gsc_properties_updated_at_idx" ON "gsc_properties" USING btree ("updated_at");
  CREATE INDEX "gsc_properties_created_at_idx" ON "gsc_properties" USING btree ("created_at");
  CREATE INDEX "ga4_properties_access_order_idx" ON "ga4_properties_access" USING btree ("_order");
  CREATE INDEX "ga4_properties_access_parent_id_idx" ON "ga4_properties_access" USING btree ("_parent_id");
  CREATE INDEX "ga4_properties_access_connection_idx" ON "ga4_properties_access" USING btree ("connection_id");
  CREATE UNIQUE INDEX "ga4_properties_property_id_idx" ON "ga4_properties" USING btree ("property_id");
  CREATE INDEX "ga4_properties_enabled_idx" ON "ga4_properties" USING btree ("enabled");
  CREATE INDEX "ga4_properties_active_connection_idx" ON "ga4_properties" USING btree ("active_connection_id");
  CREATE INDEX "ga4_properties_updated_at_idx" ON "ga4_properties" USING btree ("updated_at");
  CREATE INDEX "ga4_properties_created_at_idx" ON "ga4_properties" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_google_connections_fk" FOREIGN KEY ("google_connections_id") REFERENCES "public"."google_connections"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_gsc_properties_fk" FOREIGN KEY ("gsc_properties_id") REFERENCES "public"."gsc_properties"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_ga4_properties_fk" FOREIGN KEY ("ga4_properties_id") REFERENCES "public"."ga4_properties"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_google_connections_id_idx" ON "payload_locked_documents_rels" USING btree ("google_connections_id");
  CREATE INDEX "payload_locked_documents_rels_gsc_properties_id_idx" ON "payload_locked_documents_rels" USING btree ("gsc_properties_id");
  CREATE INDEX "payload_locked_documents_rels_ga4_properties_id_idx" ON "payload_locked_documents_rels" USING btree ("ga4_properties_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "google_connections" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "gsc_properties_access" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "gsc_properties" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "ga4_properties_access" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "ga4_properties" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "google_connections" CASCADE;
  DROP TABLE "gsc_properties_access" CASCADE;
  DROP TABLE "gsc_properties" CASCADE;
  DROP TABLE "ga4_properties_access" CASCADE;
  DROP TABLE "ga4_properties" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_google_connections_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_gsc_properties_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_ga4_properties_fk";
  
  DROP INDEX "payload_locked_documents_rels_google_connections_id_idx";
  DROP INDEX "payload_locked_documents_rels_gsc_properties_id_idx";
  DROP INDEX "payload_locked_documents_rels_ga4_properties_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "google_connections_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "gsc_properties_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "ga4_properties_id";
  DROP TYPE "public"."enum_google_connections_kind";
  DROP TYPE "public"."enum_google_connections_status";
  DROP TYPE "public"."enum_gsc_properties_property_type";
  DROP TYPE "public"."enum_gsc_properties_backfill_status";
  DROP TYPE "public"."enum_ga4_properties_backfill_status";`)
}
