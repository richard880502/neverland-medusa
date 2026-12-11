import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * 手寫的 ALTER（原因同 Migration20260911034119：表已存在，generate 出來的
 * create table if not exists 不會加欄位）。冪等。
 */
export class Migration20261211000000 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "ecpay_logistics_order" add column if not exists "canceled_at" timestamptz null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "ecpay_logistics_order" drop column if exists "canceled_at";`);
  }

}
