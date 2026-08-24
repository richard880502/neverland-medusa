import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260824012237 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "mcp_order_operation" drop constraint if exists "mcp_order_operation_operation_id_unique";`);
    this.addSql(`create table if not exists "mcp_order_operation" ("id" text not null, "connection_id" text not null, "user_id" text not null, "operation_id" text not null, "order_id" text not null, "type" text check ("type" in ('update_metadata', 'create_fulfillment', 'create_shipment', 'cancel_order', 'create_refund')) not null, "status" text check ("status" in ('pending', 'completed', 'failed')) not null default 'pending', "input_hash" text not null, "input_snapshot" jsonb null, "result_snapshot" jsonb null, "failed_reason" text null, "started_at" timestamptz null, "completed_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "mcp_order_operation_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_order_operation_connection_id" ON "mcp_order_operation" ("connection_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_order_operation_user_id" ON "mcp_order_operation" ("user_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_mcp_order_operation_operation_id_unique" ON "mcp_order_operation" ("operation_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_order_operation_order_id" ON "mcp_order_operation" ("order_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mcp_order_operation_deleted_at" ON "mcp_order_operation" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "mcp_order_operation" cascade;`);
  }

}
