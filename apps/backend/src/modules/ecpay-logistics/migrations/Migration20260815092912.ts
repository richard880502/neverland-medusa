import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260815092912 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "ecpay_logistics_order" drop constraint if exists "ecpay_logistics_order_merchant_trade_no_unique";`);
    this.addSql(`create table if not exists "ecpay_logistics_map_nonce" ("nonce" text not null, "cart_id" text not null, "logistics_sub_type" text not null, "merchant_trade_no" text not null, "expires_at" timestamptz not null, "consumed_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "ecpay_logistics_map_nonce_pkey" primary key ("nonce"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_ecpay_logistics_map_nonce_deleted_at" ON "ecpay_logistics_map_nonce" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_ecpay_logistics_map_nonce_cart_id" ON "ecpay_logistics_map_nonce" ("cart_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "ecpay_logistics_order" ("id" text not null, "merchant_trade_no" text not null, "order_id" text null, "cart_id" text null, "logistics_type" text not null, "logistics_sub_type" text not null, "receiver_store_id" text not null, "receiver_store_name" text null, "goods_amount" integer not null, "all_pay_logistics_id" text null, "cvs_payment_no" text null, "cvs_validation_no" text null, "current_rtn_code" text null, "current_rtn_msg" text null, "last_status_at" text null, "create_raw_response" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "ecpay_logistics_order_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_ecpay_logistics_order_deleted_at" ON "ecpay_logistics_order" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_ecpay_logistics_order_merchant_trade_no_unique" ON "ecpay_logistics_order" ("merchant_trade_no") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_ecpay_logistics_order_all_pay_logistics_id" ON "ecpay_logistics_order" ("all_pay_logistics_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_ecpay_logistics_order_order_id" ON "ecpay_logistics_order" ("order_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "ecpay_logistics_status_log" ("id" text not null, "merchant_trade_no" text not null, "all_pay_logistics_id" text null, "rtn_code" text not null, "rtn_msg" text null, "update_status_date" text null, "source" text not null, "payload" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "ecpay_logistics_status_log_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_ecpay_logistics_status_log_deleted_at" ON "ecpay_logistics_status_log" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_ecpay_logistics_status_log_merchant_trade_no" ON "ecpay_logistics_status_log" ("merchant_trade_no") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_ecpay_logistics_status_log_all_pay_logistics_id" ON "ecpay_logistics_status_log" ("all_pay_logistics_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "ecpay_logistics_map_nonce" cascade;`);

    this.addSql(`drop table if exists "ecpay_logistics_order" cascade;`);

    this.addSql(`drop table if exists "ecpay_logistics_status_log" cascade;`);
  }

}
