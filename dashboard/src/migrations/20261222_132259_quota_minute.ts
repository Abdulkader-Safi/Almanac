import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "quota_usage" ADD COLUMN "minute" integer DEFAULT 0 NOT NULL;
  ALTER TABLE "quota_usage" ADD COLUMN "minute_units" integer DEFAULT 0 NOT NULL;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "quota_usage" DROP COLUMN "minute";
  ALTER TABLE "quota_usage" DROP COLUMN "minute_units";`)
}
