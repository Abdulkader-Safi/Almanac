import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "users_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"gsc_properties_id" integer,
  	"ga4_properties_id" integer
  );
  
  ALTER TABLE "users" ADD COLUMN "disabled_at" timestamp(3) with time zone;
  ALTER TABLE "users" ADD COLUMN "created_by_id" integer;
  ALTER TABLE "users_rels" ADD CONSTRAINT "users_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "users_rels" ADD CONSTRAINT "users_rels_gsc_properties_fk" FOREIGN KEY ("gsc_properties_id") REFERENCES "public"."gsc_properties"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "users_rels" ADD CONSTRAINT "users_rels_ga4_properties_fk" FOREIGN KEY ("ga4_properties_id") REFERENCES "public"."ga4_properties"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "users_rels_order_idx" ON "users_rels" USING btree ("order");
  CREATE INDEX "users_rels_parent_idx" ON "users_rels" USING btree ("parent_id");
  CREATE INDEX "users_rels_path_idx" ON "users_rels" USING btree ("path");
  CREATE INDEX "users_rels_gsc_properties_id_idx" ON "users_rels" USING btree ("gsc_properties_id");
  CREATE INDEX "users_rels_ga4_properties_id_idx" ON "users_rels" USING btree ("ga4_properties_id");
  ALTER TABLE "users" ADD CONSTRAINT "users_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "users_created_by_idx" ON "users" USING btree ("created_by_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "users_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "users_rels" CASCADE;
  ALTER TABLE "users" DROP CONSTRAINT "users_created_by_id_users_id_fk";
  
  DROP INDEX "users_created_by_idx";
  ALTER TABLE "users" DROP COLUMN "disabled_at";
  ALTER TABLE "users" DROP COLUMN "created_by_id";`)
}
