import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260822115841 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "mcp_refresh_token" drop constraint if exists "mcp_refresh_token_token_hash_unique";`);
    this.addSql(`alter table if exists "mcp_client" drop constraint if exists "mcp_client_client_id_unique";`);
    this.addSql(`alter table if exists "mcp_batch_operation" drop constraint if exists "mcp_batch_operation_batch_id_unique";`);
    this.addSql(`alter table if exists "mcp_authorization_code" drop constraint if exists "mcp_authorization_code_code_hash_unique";`);
    this.addSql(`alter table if exists "mcp_access_token" drop constraint if exists "mcp_access_token_token_hash_unique";`);
    this.addSql(`create table if not exists "mcp_access_token" ("id" text not null, "token_hash" text not null, "user_id" text not null, "connection_id" text not null, "client_id" text not null, "audience" text not null, "scopes" jsonb not null, "expires_at" timestamptz not null, "revoked_at" timestamptz null, "last_used_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "mcp_access_token_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_mcp_access_token_token_hash_unique" ON "mcp_access_token" ("token_hash") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_access_token_user_id" ON "mcp_access_token" ("user_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_access_token_connection_id" ON "mcp_access_token" ("connection_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_access_token_deleted_at" ON "mcp_access_token" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "mcp_authorization_code" ("id" text not null, "code_hash" text not null, "user_id" text not null, "connection_id" text not null, "client_id" text not null, "redirect_uri" text not null, "code_challenge" text not null, "scopes" jsonb not null, "resource" text not null, "expires_at" timestamptz not null, "used_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "mcp_authorization_code_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_mcp_authorization_code_code_hash_unique" ON "mcp_authorization_code" ("code_hash") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_authorization_code_user_id" ON "mcp_authorization_code" ("user_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_authorization_code_connection_id" ON "mcp_authorization_code" ("connection_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_authorization_code_deleted_at" ON "mcp_authorization_code" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "mcp_authorization_request" ("id" text not null, "client_id" text not null, "redirect_uri" text not null, "code_challenge" text not null, "code_challenge_method" text not null, "resource" text not null, "requested_scopes" jsonb not null, "state" text null, "status" text check ("status" in ('pending', 'approved', 'denied', 'expired')) not null default 'pending', "expires_at" timestamptz not null, "consumed_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "mcp_authorization_request_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_authorization_request_deleted_at" ON "mcp_authorization_request" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "mcp_batch_operation" ("id" text not null, "connection_id" text not null, "user_id" text not null, "batch_id" text not null, "type" text not null, "status" text check ("status" in ('prepared', 'committing', 'completed', 'failed', 'partial')) not null default 'prepared', "input_hash" text not null, "create_count" integer not null default 0, "update_count" integer not null default 0, "publish_count" integer not null default 0, "failed_count" integer not null default 0, "created_product_ids" jsonb null, "updated_product_ids" jsonb null, "failed_items" jsonb null, "started_at" timestamptz null, "completed_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "mcp_batch_operation_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_batch_operation_connection_id" ON "mcp_batch_operation" ("connection_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_batch_operation_user_id" ON "mcp_batch_operation" ("user_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_mcp_batch_operation_batch_id_unique" ON "mcp_batch_operation" ("batch_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_batch_operation_deleted_at" ON "mcp_batch_operation" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "mcp_client" ("id" text not null, "client_id" text not null, "client_name" text not null, "redirect_uris" jsonb not null, "token_endpoint_auth_method" text not null default 'none', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "mcp_client_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_mcp_client_client_id_unique" ON "mcp_client" ("client_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_client_deleted_at" ON "mcp_client" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "mcp_connection" ("id" text not null, "user_id" text not null, "client_id" text not null, "client_name" text not null, "scopes" jsonb not null, "user_agent" text null, "last_used_at" timestamptz null, "revoked_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "mcp_connection_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_connection_user_id" ON "mcp_connection" ("user_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_connection_client_id" ON "mcp_connection" ("client_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_connection_deleted_at" ON "mcp_connection" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "mcp_refresh_token" ("id" text not null, "token_hash" text not null, "connection_id" text not null, "client_id" text not null, "scopes" jsonb not null, "expires_at" timestamptz not null, "rotated_at" timestamptz null, "revoked_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "mcp_refresh_token_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_mcp_refresh_token_token_hash_unique" ON "mcp_refresh_token" ("token_hash") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_refresh_token_connection_id" ON "mcp_refresh_token" ("connection_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_refresh_token_deleted_at" ON "mcp_refresh_token" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "mcp_access_token" cascade;`);

    this.addSql(`drop table if exists "mcp_authorization_code" cascade;`);

    this.addSql(`drop table if exists "mcp_authorization_request" cascade;`);

    this.addSql(`drop table if exists "mcp_batch_operation" cascade;`);

    this.addSql(`drop table if exists "mcp_client" cascade;`);

    this.addSql(`drop table if exists "mcp_connection" cascade;`);

    this.addSql(`drop table if exists "mcp_refresh_token" cascade;`);
  }

}
