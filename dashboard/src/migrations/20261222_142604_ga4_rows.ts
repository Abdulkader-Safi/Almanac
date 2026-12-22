import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_ga4_rows_dataset" AS ENUM('total', 'channel', 'source_medium', 'landing_page', 'country', 'device');
  CREATE TABLE "ga4_rows" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"property_id" integer NOT NULL,
  	"dataset" "enum_ga4_rows_dataset" NOT NULL,
  	"date" date NOT NULL,
  	"value" varchar DEFAULT '' NOT NULL,
  	"active_users" integer DEFAULT 0 NOT NULL,
  	"new_users" integer DEFAULT 0 NOT NULL,
  	"sessions" integer DEFAULT 0 NOT NULL,
  	"engaged_sessions" integer DEFAULT 0 NOT NULL,
  	"screen_page_views" integer DEFAULT 0 NOT NULL,
  	"key_events" double precision DEFAULT 0 NOT NULL,
  	"user_engagement_duration" double precision DEFAULT 0 NOT NULL,
  	"row_key" text GENERATED ALWAYS AS (md5(value)) STORED NOT NULL
  );
  
  ALTER TABLE "ga4_rows" ADD CONSTRAINT "ga4_rows_property_id_ga4_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."ga4_properties"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "ga4_rows_property_idx" ON "ga4_rows" USING btree ("property_id");
  CREATE UNIQUE INDEX "ga4_rows_key" ON "ga4_rows" USING btree ("property_id","dataset","date","row_key");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "ga4_rows" CASCADE;
  DROP TYPE "public"."enum_ga4_rows_dataset";`)
}
