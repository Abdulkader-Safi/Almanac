import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_audit_log_source" ADD VALUE 'umami';
  CREATE TABLE "umami_connections" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"url" varchar NOT NULL,
  	"secret" varchar NOT NULL,
  	"last_error" varchar,
  	"last_checked_at" timestamp(3) with time zone,
  	"added_by_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "umami_properties" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"enabled" boolean DEFAULT true NOT NULL,
  	"connection_id" integer NOT NULL,
  	"website_id" varchar NOT NULL,
  	"name" varchar NOT NULL,
  	"domain" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "users_rels" ADD COLUMN "umami_properties_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "umami_connections_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "umami_properties_id" integer;
  ALTER TABLE "umami_connections" ADD CONSTRAINT "umami_connections_added_by_id_users_id_fk" FOREIGN KEY ("added_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "umami_properties" ADD CONSTRAINT "umami_properties_connection_id_umami_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."umami_connections"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "umami_connections_url_idx" ON "umami_connections" USING btree ("url");
  CREATE INDEX "umami_connections_added_by_idx" ON "umami_connections" USING btree ("added_by_id");
  CREATE INDEX "umami_connections_updated_at_idx" ON "umami_connections" USING btree ("updated_at");
  CREATE INDEX "umami_connections_created_at_idx" ON "umami_connections" USING btree ("created_at");
  CREATE INDEX "umami_properties_enabled_idx" ON "umami_properties" USING btree ("enabled");
  CREATE INDEX "umami_properties_connection_idx" ON "umami_properties" USING btree ("connection_id");
  CREATE INDEX "umami_properties_website_id_idx" ON "umami_properties" USING btree ("website_id");
  CREATE INDEX "umami_properties_updated_at_idx" ON "umami_properties" USING btree ("updated_at");
  CREATE INDEX "umami_properties_created_at_idx" ON "umami_properties" USING btree ("created_at");
  CREATE UNIQUE INDEX "connection_websiteId_idx" ON "umami_properties" USING btree ("connection_id","website_id");
  ALTER TABLE "users_rels" ADD CONSTRAINT "users_rels_umami_properties_fk" FOREIGN KEY ("umami_properties_id") REFERENCES "public"."umami_properties"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_umami_connections_fk" FOREIGN KEY ("umami_connections_id") REFERENCES "public"."umami_connections"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_umami_properties_fk" FOREIGN KEY ("umami_properties_id") REFERENCES "public"."umami_properties"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "users_rels_umami_properties_id_idx" ON "users_rels" USING btree ("umami_properties_id");
  CREATE INDEX "payload_locked_documents_rels_umami_connections_id_idx" ON "payload_locked_documents_rels" USING btree ("umami_connections_id");
  CREATE INDEX "payload_locked_documents_rels_umami_properties_id_idx" ON "payload_locked_documents_rels" USING btree ("umami_properties_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "umami_connections" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "umami_properties" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "umami_connections" CASCADE;
  DROP TABLE "umami_properties" CASCADE;
  ALTER TABLE "users_rels" DROP CONSTRAINT "users_rels_umami_properties_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_umami_connections_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_umami_properties_fk";
  
  ALTER TABLE "audit_log" ALTER COLUMN "source" SET DATA TYPE text;
  ALTER TABLE "audit_log" ALTER COLUMN "source" SET DEFAULT 'none'::text;
  DROP TYPE "public"."enum_audit_log_source";
  CREATE TYPE "public"."enum_audit_log_source" AS ENUM('history', 'google', 'mixed', 'none');
  ALTER TABLE "audit_log" ALTER COLUMN "source" SET DEFAULT 'none'::"public"."enum_audit_log_source";
  ALTER TABLE "audit_log" ALTER COLUMN "source" SET DATA TYPE "public"."enum_audit_log_source" USING "source"::"public"."enum_audit_log_source";
  DROP INDEX "users_rels_umami_properties_id_idx";
  DROP INDEX "payload_locked_documents_rels_umami_connections_id_idx";
  DROP INDEX "payload_locked_documents_rels_umami_properties_id_idx";
  ALTER TABLE "users_rels" DROP COLUMN "umami_properties_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "umami_connections_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "umami_properties_id";`)
}
