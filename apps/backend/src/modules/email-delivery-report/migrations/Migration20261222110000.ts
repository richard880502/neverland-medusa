import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261222110000 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "email_delivery_report" ("id" text not null, "email_id" text not null, "status" text check ("status" in ('delivered', 'bounced', 'complained', 'suppressed', 'failed')) not null, "reported_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "email_delivery_report_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_email_delivery_report_email_id_unique" ON "email_delivery_report" ("email_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_email_delivery_report_deleted_at" ON "email_delivery_report" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "email_delivery_report" cascade;`);
  }

}
