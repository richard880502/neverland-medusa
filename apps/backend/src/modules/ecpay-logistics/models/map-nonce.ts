import { model } from "@medusajs/framework/utils"

/**
 * 電子地圖選店用的一次性短碼（nonce）。
 *
 * 為什麼需要它：綠界電子地圖的 `ExtraData` 只有 **20 字元**，而 Medusa 的
 * cart id（`cart_01K...`，27 字元）塞不進去，所以無法直接把 cart id 帶出去
 * 再帶回來。做法是發一組 16 碼短碼，把 `短碼 -> cart id` 存在這裡，
 * 選店結果回來時用短碼查回 cart。
 *
 * 它同時是**安全機制**：綠界的選店回傳可能不帶 CheckMacValue（官方 8795.md
 * 的回傳參數表沒有列出，待向綠界確認），也就是說 map-result 端點收到的門市
 * 資料本身無法驗簽。有了一次性、有期限的短碼，攻擊者至少必須先取得一組我們
 * 發出且尚未使用的短碼，才有辦法污染某個 cart 的門市資訊。
 *
 * 存資料庫而不是行程內 Map：選店流程橫跨兩個 HTTP 請求且中間會離開我們的站台，
 * 期間伺服器可能重啟或被路由到另一個實例，行程內狀態會遺失。
 */
const EcpayLogisticsMapNonce = model
  .define("ecpay_logistics_map_nonce", {
    /** 短碼本身即主鍵，長度受 ExtraData 的 20 字元上限約束 */
    nonce: model.text().primaryKey(),
    cart_id: model.text(),
    /** 這次選店針對哪一種超商，回來時要與綠界回傳的值比對 */
    logistics_sub_type: model.text(),
    /** 送給電子地圖的 MerchantTradeNo，用於對帳 */
    merchant_trade_no: model.text(),
    /**
     * 選完店後要導回的前台網址（已通過 safeStorefrontReturnUrl 白名單檢查）。
     * 為什麼存在這裡：選店流程橫跨綠界站台，ExtraData 只有 20 字元，網址塞不下，
     * 所以跟 cart id 一樣由短碼對應回來。null 代表使用後台設定的預設值。
     */
    return_url: model.text().nullable(),
    expires_at: model.dateTime(),
    /** 已使用的時間；非 null 代表這組短碼已被消費，不可再用 */
    consumed_at: model.dateTime().nullable(),
  })
  .indexes([{ on: ["cart_id"] }])

export default EcpayLogisticsMapNonce
