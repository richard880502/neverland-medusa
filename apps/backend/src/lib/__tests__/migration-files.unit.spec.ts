/**
 * 每個 migration 檔只能匯出 migration 類別一個東西。
 *
 * Medusa 載入 migration 時拿的是檔案的「第一個匯出」
 * （@medusajs/utils 的 custom-db-migrator：`Object.values(migration)[0]`）。
 * 多匯出一個常數，正式環境建置後的匯出順序可能把常數排在前面，啟動時就會
 * 「MigrationClass is not a constructor」、整個 API 起不來。測試環境的匯出順序
 * 不一樣，所以其他測試抓不到——2026-12-24 就是這樣上了正式站才壞。
 */

import fs from "node:fs"
import path from "node:path"

import { Migration } from "@medusajs/framework/mikro-orm/migrations"

const MODULES_DIR = path.resolve(__dirname, "../../modules")

const migrationFiles = fs
  .readdirSync(MODULES_DIR)
  .flatMap((moduleName) => {
    const dir = path.join(MODULES_DIR, moduleName, "migrations")
    if (!fs.existsSync(dir)) {
      return []
    }
    return fs
      .readdirSync(dir)
      .filter((file) => /^Migration.*\.ts$/.test(file))
      .map((file) => path.join(dir, file))
  })

describe("自訂模組的 migration 檔", () => {
  it("找得到 migration 檔（路徑沒寫錯）", () => {
    expect(migrationFiles.length).toBeGreaterThan(10)
  })

  it.each(migrationFiles.map((file) => [path.relative(MODULES_DIR, file), file]))(
    "%s 只匯出一個 migration 類別",
    (_name, file) => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const exported = require(file) as Record<string, unknown>
      const values = Object.values(exported)

      expect(Object.keys(exported)).toHaveLength(1)
      expect(typeof values[0]).toBe("function")
      expect((values[0] as { prototype: unknown }).prototype).toBeInstanceOf(
        Migration
      )
    }
  )
})
