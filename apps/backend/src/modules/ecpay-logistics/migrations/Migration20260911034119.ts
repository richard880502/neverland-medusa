import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * 手動改寫，不是 `medusa db:generate` 的原始輸出——那個指令針對這次的
 * model 變更，生出的是重建整張表的 `create table if not exists`（含
 * 原本就有的欄位跟新欄位），但這三張表**都已經存在**，`IF NOT EXISTS`
 * 會讓整個 CREATE TABLE 語句被跳過，兩個新欄位永遠不會真的被加上去。
 * 改成直接下 `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`，語意清楚、
 * 保證會生效，也一樣是幂等的（重跑不會出錯）。
 */
export class Migration20260911034119 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "ecpay_logistics_order" add column if not exists "semantic_stage" text null;`);
    this.addSql(`alter table if exists "ecpay_logistics_order" add column if not exists "shipped_email_sent_at" timestamptz null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "ecpay_logistics_order" drop column if exists "semantic_stage";`);
    this.addSql(`alter table if exists "ecpay_logistics_order" drop column if exists "shipped_email_sent_at";`);
  }

}
