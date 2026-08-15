import { model } from "@medusajs/framework/utils"

/**
 * 通用設定的 key-value 儲存。
 *
 * key 用「群組.欄位」的點號命名（例：`ecpay.merchant_id`），群組即第一個點號
 * 之前的字串。用扁平的 key-value 而不是每個群組一張表，是為了讓「新增一種設定」
 * 不需要 migration —— 只要在 settings-schema.ts 加定義就好。
 *
 * value 用 text 而不是 json：後台表單送出的值一律是字串（開關存 "true"/"false"，
 * 下拉存選項值），存 text 型別最直接。用 json 反而會讓型別變成
 * Record<string, unknown>，存純字串會過不了型別檢查。
 */
const NeverlandSetting = model.define("neverland_setting", {
  key: model.text().primaryKey(),
  value: model.text(),
})

export default NeverlandSetting
