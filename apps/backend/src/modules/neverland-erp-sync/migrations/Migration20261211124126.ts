import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261211124126 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "erp_order_cancellation" drop constraint if exists "erp_order_cancellation_order_id_unique";`);
    this.addSql(`create table if not exists "erp_order_cancellation" ("id" text not null, "order_id" text not null, "status" text check ("status" in ('pending', 'completed', 'failed')) not null default 'pending', "failed_reason" text null, "started_at" timestamptz not null, "completed_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "erp_order_cancellation_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_erp_order_cancellation_order_id_unique" ON "erp_order_cancellation" ("order_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_erp_order_cancellation_deleted_at" ON "erp_order_cancellation" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "erp_stock_sync_run" ("id" text not null, "status" text check ("status" in ('running', 'completed', 'failed')) not null default 'running', "scope" text check ("scope" in ('full', 'partial')) not null, "requested_skus" text null, "adjustment_count" integer not null default 0, "decreased_count" integer not null default 0, "failed_reason" text null, "started_at" timestamptz not null, "completed_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "erp_stock_sync_run_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_erp_stock_sync_run_deleted_at" ON "erp_stock_sync_run" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "erp_order_cancellation" cascade;`);

    this.addSql(`drop table if exists "erp_stock_sync_run" cascade;`);
  }

}
