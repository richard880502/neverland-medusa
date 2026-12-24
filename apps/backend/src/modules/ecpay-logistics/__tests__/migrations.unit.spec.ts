/**
 * Migration20261224000000 重算既有物流單的階段：產生的 SQL 要跟代碼表
 * （lib/status-table.ts）一致。
 */

import { LOGISTICS_STATUS_TABLE } from "../lib/status-table"
import { Migration20261224000000 } from "../migrations/Migration20261224000000"

const STAGES_TO_BACKFILL = ["shipped", "arrived", "picked_up"]

describe("Migration20261224000000", () => {
  const queries = (): string[] => {
    const migration = new Migration20261224000000(
      undefined as never,
      undefined as never
    )
    void migration.up()
    return migration.getQueries() as string[]
  }

  it("每個子類型、每個階段各一句，代碼和代碼表一致", () => {
    const expected = Object.entries(LOGISTICS_STATUS_TABLE).flatMap(
      ([subType, codes]) =>
        STAGES_TO_BACKFILL.map((stage) => ({
          subType,
          stage,
          codes: Object.entries(codes)
            .filter(([, entry]) => entry.stage === stage)
            .map(([code]) => code)
            .sort(),
        }))
    )

    const actual = queries().map((sql) => {
      const [, stage] = sql.match(/set "semantic_stage" = '(\w+)'/) ?? []
      const [, subType] = sql.match(/"logistics_sub_type" = '(\w+)'/) ?? []
      const [, list] = sql.match(/"current_rtn_code" in \(([^)]*)\)/) ?? []
      return {
        subType,
        stage,
        codes: (list ?? "")
          .split(",")
          .map((code) => code.trim().replace(/'/g, ""))
          .sort(),
      }
    })

    const byKey = (row: { subType: string; stage: string }) =>
      `${row.subType}:${row.stage}`
    expect(actual.sort((a, b) => byKey(a).localeCompare(byKey(b)))).toEqual(
      expected.sort((a, b) => byKey(a).localeCompare(byKey(b)))
    )
  })

  it("只改 semantic_stage，而且只動階段不對的列", () => {
    for (const sql of queries()) {
      expect(sql).toMatch(/^update "ecpay_logistics_order" set "semantic_stage" = /)
      expect(sql).toContain('"semantic_stage" is distinct from')
    }
  })
})
