import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261211124440 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "erp_product_candidate" drop constraint if exists "erp_product_candidate_sku_unique";`);
    this.addSql(`create table if not exists "erp_product_candidate" ("id" text not null, "sku" text not null, "name" text not null, "size" text null, "list_price" integer null, "erp_active" boolean not null default true, "warehouse" integer not null default 0, "status" text check ("status" in ('pending', 'linked', 'ignored')) not null default 'pending', "linked_product_id" text null, "first_seen_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "erp_product_candidate_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_erp_product_candidate_sku_unique" ON "erp_product_candidate" ("sku") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_erp_product_candidate_deleted_at" ON "erp_product_candidate" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "erp_product_candidate" cascade;`);
  }

}
