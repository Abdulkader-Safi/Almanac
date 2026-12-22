import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "sync_runs" ADD COLUMN "asked_by_id" integer;
  ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_asked_by_id_users_id_fk" FOREIGN KEY ("asked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "sync_runs_asked_by_idx" ON "sync_runs" USING btree ("asked_by_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "sync_runs" DROP CONSTRAINT "sync_runs_asked_by_id_users_id_fk";
  
  DROP INDEX "sync_runs_asked_by_idx";
  ALTER TABLE "sync_runs" DROP COLUMN "asked_by_id";`)
}
