import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_gsc_rows_search_type" AS ENUM('web', 'image', 'video', 'news', 'discover', 'googleNews');
  CREATE TYPE "public"."enum_gsc_rows_dataset" AS ENUM('total', 'query', 'page', 'country', 'device', 'query_page');
  CREATE TYPE "public"."enum_coverage_source" AS ENUM('gsc', 'ga4');
  CREATE TYPE "public"."enum_report_cache_source" AS ENUM('gsc', 'ga4');
  CREATE TYPE "public"."enum_report_cache_kind" AS ENUM('report', 'metadata', 'sitemaps', 'sitemap', 'property_details', 'annotations');
  CREATE TYPE "public"."enum_quota_usage_source" AS ENUM('gsc', 'ga4', 'gsc_inspect');
  CREATE TABLE "gsc_rows" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"property_id" integer NOT NULL,
  	"search_type" "enum_gsc_rows_search_type" NOT NULL,
  	"dataset" "enum_gsc_rows_dataset" NOT NULL,
  	"date" date NOT NULL,
  	"query" varchar DEFAULT '' NOT NULL,
  	"page" varchar DEFAULT '' NOT NULL,
  	"country" varchar DEFAULT '' NOT NULL,
  	"device" varchar DEFAULT '' NOT NULL,
  	"clicks" integer DEFAULT 0 NOT NULL,
  	"impressions" integer DEFAULT 0 NOT NULL,
  	"ctr" double precision DEFAULT 0 NOT NULL,
  	"position" double precision DEFAULT 0 NOT NULL,
  	"row_key" text GENERATED ALWAYS AS (md5(query || chr(31) || page || chr(31) || country || chr(31) || device)) STORED NOT NULL
  );
  
  CREATE TABLE "coverage" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"source" "enum_coverage_source" NOT NULL,
  	"property_ref" integer NOT NULL,
  	"dataset" varchar NOT NULL,
  	"date" date NOT NULL,
  	"fetched_at" timestamp(3) with time zone NOT NULL,
  	"row_count" integer DEFAULT 0 NOT NULL,
  	"truncated" boolean DEFAULT false NOT NULL
  );
  
  CREATE TABLE "report_cache" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"source" "enum_report_cache_source" NOT NULL,
  	"property_ref" integer NOT NULL,
  	"kind" "enum_report_cache_kind" NOT NULL,
  	"request_hash" varchar NOT NULL,
  	"request" jsonb NOT NULL,
  	"date_start" date,
  	"date_end" date,
  	"result" jsonb NOT NULL,
  	"fetched_at" timestamp(3) with time zone NOT NULL,
  	"final" boolean DEFAULT false NOT NULL
  );
  
  CREATE TABLE "url_inspections" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"property_id" integer NOT NULL,
  	"url" varchar NOT NULL,
  	"verdict" varchar,
  	"coverage_state" varchar,
  	"last_crawl_time" timestamp(3) with time zone,
  	"result" jsonb NOT NULL,
  	"fetched_at" timestamp(3) with time zone NOT NULL,
  	"url_key" text GENERATED ALWAYS AS (md5(url)) STORED NOT NULL
  );
  
  CREATE TABLE "quota_usage" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"source" "enum_quota_usage_source" NOT NULL,
  	"property_ref" integer NOT NULL,
  	"day" date NOT NULL,
  	"hour" integer NOT NULL,
  	"units" integer DEFAULT 0 NOT NULL,
  	"sync_units" integer DEFAULT 0 NOT NULL
  );
  
  ALTER TABLE "gsc_properties" ADD COLUMN "history_from" date;
  ALTER TABLE "gsc_properties" ADD COLUMN "history_to" date;
  ALTER TABLE "ga4_properties" ADD COLUMN "history_from" date;
  ALTER TABLE "ga4_properties" ADD COLUMN "history_to" date;
  ALTER TABLE "gsc_rows" ADD CONSTRAINT "gsc_rows_property_id_gsc_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."gsc_properties"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "url_inspections" ADD CONSTRAINT "url_inspections_property_id_gsc_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."gsc_properties"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "gsc_rows_property_idx" ON "gsc_rows" USING btree ("property_id");
  CREATE UNIQUE INDEX "gsc_rows_key" ON "gsc_rows" USING btree ("property_id","search_type","dataset","date","row_key");
  CREATE UNIQUE INDEX "coverage_key" ON "coverage" USING btree ("source","property_ref","dataset","date");
  CREATE UNIQUE INDEX "report_cache_key" ON "report_cache" USING btree ("source","property_ref","request_hash");
  CREATE INDEX "url_inspections_property_idx" ON "url_inspections" USING btree ("property_id");
  CREATE INDEX "url_inspections_key" ON "url_inspections" USING btree ("property_id","url_key","fetched_at");
  CREATE UNIQUE INDEX "quota_usage_key" ON "quota_usage" USING btree ("source","property_ref","day","hour");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "gsc_rows" CASCADE;
  DROP TABLE "coverage" CASCADE;
  DROP TABLE "report_cache" CASCADE;
  DROP TABLE "url_inspections" CASCADE;
  DROP TABLE "quota_usage" CASCADE;
  ALTER TABLE "gsc_properties" DROP COLUMN "history_from";
  ALTER TABLE "gsc_properties" DROP COLUMN "history_to";
  ALTER TABLE "ga4_properties" DROP COLUMN "history_from";
  ALTER TABLE "ga4_properties" DROP COLUMN "history_to";
  DROP TYPE "public"."enum_gsc_rows_search_type";
  DROP TYPE "public"."enum_gsc_rows_dataset";
  DROP TYPE "public"."enum_coverage_source";
  DROP TYPE "public"."enum_report_cache_source";
  DROP TYPE "public"."enum_report_cache_kind";
  DROP TYPE "public"."enum_quota_usage_source";`)
}
