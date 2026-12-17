import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261216100000 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "ecpay_payment_attempt" ("id" text not null, "merchant_trade_no" text not null, "session_id" text not null, "payment_collection_id" text not null, "amount" integer not null, "payment_method" text not null, "status" text check ("status" in ('open', 'settled', 'closed', 'attention')) not null default 'open', "checks" integer not null default 0, "failures" integer not null default 0, "last_error" text null, "last_checked_at" timestamptz null, "next_check_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "ecpay_payment_attempt_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_ecpay_payment_attempt_merchant_trade_no_unique" ON "ecpay_payment_attempt" ("merchant_trade_no") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_ecpay_payment_attempt_deleted_at" ON "ecpay_payment_attempt" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_ecpay_payment_attempt_next_check_at" ON "ecpay_payment_attempt" ("next_check_at") WHERE deleted_at IS NULL AND next_check_at IS NOT NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "ecpay_payment_attempt" cascade;`);
  }

}
