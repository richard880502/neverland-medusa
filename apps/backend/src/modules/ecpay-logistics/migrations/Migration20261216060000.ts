import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261216060000 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "ecpay_logistics_attempt" ("id" text not null, "order_id" text not null, "merchant_trade_no" text not null, "status" text check ("status" in ('pending', 'failed', 'rejected', 'created')) not null default 'pending', "attempts" integer not null default 0, "last_error" text null, "retry_started_at" timestamptz not null, "last_attempt_at" timestamptz null, "next_attempt_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "ecpay_logistics_attempt_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_ecpay_logistics_attempt_order_id_unique" ON "ecpay_logistics_attempt" ("order_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_ecpay_logistics_attempt_merchant_trade_no_unique" ON "ecpay_logistics_attempt" ("merchant_trade_no") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_ecpay_logistics_attempt_deleted_at" ON "ecpay_logistics_attempt" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "ecpay_logistics_attempt" cascade;`);
  }

}
