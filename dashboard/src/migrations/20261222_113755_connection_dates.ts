import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "google_connections" ADD COLUMN "last_worked_at" timestamp(3) with time zone;
  ALTER TABLE "google_connections" ADD COLUMN "disconnected_at" timestamp(3) with time zone;
  ALTER TABLE "google_connections" ADD COLUMN "disconnected_by_id" integer;
  ALTER TABLE "google_connections" ADD CONSTRAINT "google_connections_disconnected_by_id_users_id_fk" FOREIGN KEY ("disconnected_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "google_connections_disconnected_by_idx" ON "google_connections" USING btree ("disconnected_by_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "google_connections" DROP CONSTRAINT "google_connections_disconnected_by_id_users_id_fk";
  
  DROP INDEX "google_connections_disconnected_by_idx";
  ALTER TABLE "google_connections" DROP COLUMN "last_worked_at";
  ALTER TABLE "google_connections" DROP COLUMN "disconnected_at";
  ALTER TABLE "google_connections" DROP COLUMN "disconnected_by_id";`)
}
