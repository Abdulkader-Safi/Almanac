import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_oauth_clients_registration" AS ENUM('dcr', 'cimd');
  CREATE TYPE "public"."enum_oauth_tokens_type" AS ENUM('access', 'refresh');
  CREATE TABLE "oauth_clients" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"client_id" varchar NOT NULL,
  	"registration" "enum_oauth_clients_registration" NOT NULL,
  	"client_name" varchar NOT NULL,
  	"redirect_uris" jsonb NOT NULL,
  	"metadata" jsonb,
  	"fetched_at" timestamp(3) with time zone,
  	"last_used_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "oauth_codes" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"code_hash" varchar NOT NULL,
  	"client_id" integer NOT NULL,
  	"user_id" integer NOT NULL,
  	"redirect_uri" varchar NOT NULL,
  	"code_challenge" varchar NOT NULL,
  	"resource" varchar NOT NULL,
  	"expires_at" timestamp(3) with time zone NOT NULL,
  	"used_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "oauth_tokens" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"token_hash" varchar NOT NULL,
  	"type" "enum_oauth_tokens_type" NOT NULL,
  	"client_id" integer NOT NULL,
  	"user_id" integer NOT NULL,
  	"family_id" varchar NOT NULL,
  	"expires_at" timestamp(3) with time zone NOT NULL,
  	"revoked_at" timestamp(3) with time zone,
  	"last_used_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "oauth_clients_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "oauth_codes_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "oauth_tokens_id" integer;
  ALTER TABLE "oauth_codes" ADD CONSTRAINT "oauth_codes_client_id_oauth_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_clients"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "oauth_codes" ADD CONSTRAINT "oauth_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "oauth_tokens" ADD CONSTRAINT "oauth_tokens_client_id_oauth_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_clients"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "oauth_tokens" ADD CONSTRAINT "oauth_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "oauth_clients_client_id_idx" ON "oauth_clients" USING btree ("client_id");
  CREATE INDEX "oauth_clients_updated_at_idx" ON "oauth_clients" USING btree ("updated_at");
  CREATE INDEX "oauth_clients_created_at_idx" ON "oauth_clients" USING btree ("created_at");
  CREATE UNIQUE INDEX "oauth_codes_code_hash_idx" ON "oauth_codes" USING btree ("code_hash");
  CREATE INDEX "oauth_codes_client_idx" ON "oauth_codes" USING btree ("client_id");
  CREATE INDEX "oauth_codes_user_idx" ON "oauth_codes" USING btree ("user_id");
  CREATE INDEX "oauth_codes_expires_at_idx" ON "oauth_codes" USING btree ("expires_at");
  CREATE INDEX "oauth_codes_updated_at_idx" ON "oauth_codes" USING btree ("updated_at");
  CREATE INDEX "oauth_codes_created_at_idx" ON "oauth_codes" USING btree ("created_at");
  CREATE UNIQUE INDEX "oauth_tokens_token_hash_idx" ON "oauth_tokens" USING btree ("token_hash");
  CREATE INDEX "oauth_tokens_client_idx" ON "oauth_tokens" USING btree ("client_id");
  CREATE INDEX "oauth_tokens_user_idx" ON "oauth_tokens" USING btree ("user_id");
  CREATE INDEX "oauth_tokens_family_id_idx" ON "oauth_tokens" USING btree ("family_id");
  CREATE INDEX "oauth_tokens_expires_at_idx" ON "oauth_tokens" USING btree ("expires_at");
  CREATE INDEX "oauth_tokens_updated_at_idx" ON "oauth_tokens" USING btree ("updated_at");
  CREATE INDEX "oauth_tokens_created_at_idx" ON "oauth_tokens" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_oauth_clients_fk" FOREIGN KEY ("oauth_clients_id") REFERENCES "public"."oauth_clients"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_oauth_codes_fk" FOREIGN KEY ("oauth_codes_id") REFERENCES "public"."oauth_codes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_oauth_tokens_fk" FOREIGN KEY ("oauth_tokens_id") REFERENCES "public"."oauth_tokens"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_oauth_clients_id_idx" ON "payload_locked_documents_rels" USING btree ("oauth_clients_id");
  CREATE INDEX "payload_locked_documents_rels_oauth_codes_id_idx" ON "payload_locked_documents_rels" USING btree ("oauth_codes_id");
  CREATE INDEX "payload_locked_documents_rels_oauth_tokens_id_idx" ON "payload_locked_documents_rels" USING btree ("oauth_tokens_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "oauth_clients" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "oauth_codes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "oauth_tokens" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "oauth_clients" CASCADE;
  DROP TABLE "oauth_codes" CASCADE;
  DROP TABLE "oauth_tokens" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_oauth_clients_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_oauth_codes_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_oauth_tokens_fk";
  
  DROP INDEX "payload_locked_documents_rels_oauth_clients_id_idx";
  DROP INDEX "payload_locked_documents_rels_oauth_codes_id_idx";
  DROP INDEX "payload_locked_documents_rels_oauth_tokens_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "oauth_clients_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "oauth_codes_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "oauth_tokens_id";
  DROP TYPE "public"."enum_oauth_clients_registration";
  DROP TYPE "public"."enum_oauth_tokens_type";`)
}
