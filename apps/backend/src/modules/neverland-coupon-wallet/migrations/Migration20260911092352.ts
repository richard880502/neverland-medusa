import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * 手寫，不信任 `medusa db:generate` 的自動輸出——照這個專案在
 * ecpay-logistics 模組已經踩過的教訓（見該模組
 * migrations/Migration20260911034119.ts 的說明），新表格自己手寫最安全，
 * 欄位/索引寫法照抄 ecpay-logistics 第一版 migration
 * （Migration20260815092912.ts）的既有慣例。
 */
export class Migration20260911092352 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "coupon_wallet_entry" ("id" text not null, "customer_id" text not null, "promotion_id" text not null, "code" text not null, "description" text null, "source" text not null, "issued_by" text null, "claimed_at" timestamptz not null, "used_at" timestamptz null, "order_id" text null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "coupon_wallet_entry_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_coupon_wallet_entry_deleted_at" ON "coupon_wallet_entry" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_coupon_wallet_entry_customer_id_promotion_id_unique" ON "coupon_wallet_entry" ("customer_id", "promotion_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_coupon_wallet_entry_customer_id" ON "coupon_wallet_entry" ("customer_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_coupon_wallet_entry_order_id" ON "coupon_wallet_entry" ("order_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_coupon_wallet_entry_code" ON "coupon_wallet_entry" ("code") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "coupon_wallet_entry" cascade;`);
  }

}
