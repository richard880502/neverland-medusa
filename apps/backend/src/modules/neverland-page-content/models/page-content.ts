import { model } from "@medusajs/framework/utils"

/**
 * 儲存 Puck 拖拉編輯器產生的頁面版面 JSON（目前只有首頁行銷區塊用到）。
 *
 * `slug` 是頁面識別碼（目前只有 "home"，之後要支援活動頁/banner 頁不需要
 * 改 schema，直接用新的 slug 存一筆就好）。`data` 存 Puck 的完整 Data 物件
 * （content 陣列 + root），結構由 Puck 自己定義、會隨使用的 block 組合而變，
 * 用 json 而不是拆欄位是因為沒有固定形狀可以拆。
 */
const NeverlandPageContent = model.define("neverland_page_content", {
  slug: model.text().primaryKey(),
  data: model.json(),
})

export default NeverlandPageContent
