import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * 依修正後的貨態代碼表（lib/status-table.ts）重新算一次既有物流單的階段。
 *
 * 2026-12-24 以前的對照把 7-ELEVEN 的 2067（買家已到店取貨）記成
 * delivery_failed、認不得 2073（到店）。這裡只改 semantic_stage，不寄信、
 * 不動訂單；Medusa 那邊的出貨狀態由 jobs/recheck-stale-logistics-orders.ts
 * 下一輪補上。可以重複執行。
 *
 * 代碼清單要跟 status-table.ts 裡有 stage 的代碼一致
 * （__tests__/migrations.unit.spec.ts 會檢查產生的 SQL）。
 *
 * 這個檔案只能匯出 migration 類別一個東西：Medusa 載入 migration 時拿的是
 * 「第一個匯出」，多匯出一個常數，正式環境就會因為拿錯東西而整個起不來
 * （2026-12-24 發生過）。
 */
const STAGE_BACKFILL: Array<{
  subType: string
  stage: string
  codes: string[]
}> = [
  { subType: "UNIMARTC2C", stage: "shipped", codes: ["2030", "2041", "2068"] },
  { subType: "UNIMARTC2C", stage: "arrived", codes: ["2073", "2098"] },
  { subType: "UNIMARTC2C", stage: "picked_up", codes: ["2067"] },
  { subType: "FAMIC2C", stage: "shipped", codes: ["3024", "3032"] },
  { subType: "FAMIC2C", stage: "arrived", codes: ["3018", "3029"] },
  { subType: "FAMIC2C", stage: "picked_up", codes: ["3022"] },
]

export class Migration20261224000000 extends Migration {

  override async up(): Promise<void> {
    for (const { subType, stage, codes } of STAGE_BACKFILL) {
      const list = codes.map((code) => `'${code}'`).join(", ");
      this.addSql(
        `update "ecpay_logistics_order" set "semantic_stage" = '${stage}' ` +
          `where "logistics_sub_type" = '${subType}' and "current_rtn_code" in (${list}) ` +
          `and "semantic_stage" is distinct from '${stage}';`
      );
    }
  }

  override async down(): Promise<void> {
    // 舊的階段是錯的，不還原
  }

}
