import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260824040458 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "mcp_connection" add column if not exists "client_type" text null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "mcp_connection" drop column if exists "client_type";`);
  }

}
