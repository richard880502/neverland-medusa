import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260825093018 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "erp_order_sync" drop constraint if exists "erp_order_sync_order_id_unique";`);
    this.addSql(`create table if not exists "erp_order_sync" ("id" text not null, "order_id" text not null, "status" text check ("status" in ('pending', 'completed', 'failed')) not null default 'pending', "input_hash" text not null, "failed_reason" text null, "started_at" timestamptz null, "completed_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "erp_order_sync_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_erp_order_sync_order_id_unique" ON "erp_order_sync" ("order_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_erp_order_sync_deleted_at" ON "erp_order_sync" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "erp_order_sync" cascade;`);
  }

}
