import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * 手寫的 ALTER（原因同 Migration20260911034119：表已存在，generate 出來的
 * create table if not exists 不會加欄位）。冪等。
 */
export class Migration20261209000000 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "ecpay_logistics_map_nonce" add column if not exists "return_url" text null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "ecpay_logistics_map_nonce" drop column if exists "return_url";`);
  }

}
