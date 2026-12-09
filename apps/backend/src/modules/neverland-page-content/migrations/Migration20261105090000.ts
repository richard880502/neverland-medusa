import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261105090000 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "neverland_page_content" ("slug" text not null, "data" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "neverland_page_content_pkey" primary key ("slug"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_neverland_page_content_deleted_at" ON "neverland_page_content" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "neverland_page_content" cascade;`);
  }

}
