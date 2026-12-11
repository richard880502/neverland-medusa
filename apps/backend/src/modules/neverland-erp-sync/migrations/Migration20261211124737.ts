import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261211124737 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "erp_product_candidate" add column if not exists "linked_list_price" integer null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "erp_product_candidate" drop column if exists "linked_list_price";`);
  }

}
