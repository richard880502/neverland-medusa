import { model } from "@medusajs/framework/utils"

/**
 * 一筆「某個會員領到了哪張優惠券」的紀錄——這是這個模組唯一的資料表，
 * 疊在 Medusa 自己的 Promotion 模組之上，Medusa 本身沒有「這張券屬於
 * 這個顧客」這種個人化領取的概念（Promotion 的目標對象只到「客群」，
 * 不到單一顧客），所以這張表存的是「顧客與促銷碼之間的領取關係」，
 * 不是促銷碼本身——促銷碼的規則、金額、有效期限一律即時查 Promotion
 * 模組（見 lib/promotion-validity.ts 的說明，故意不快取這些會變動的欄位）。
 */
const CouponWalletEntry = model
  .define("coupon_wallet_entry", {
    id: model.id().primaryKey(),
    customer_id: model.text(),
    /** Medusa promotion 的 id，是這張券真正的身分——code 可能被改名 */
    promotion_id: model.text(),
    /** 領取當下的促銷碼，全大寫存，純粹是顯示/查詢用的備份 */
    code: model.text(),
    /** 領取當下算好的顯示文案（例如「折扣 10%」），見 lib/describe-promotion.ts */
    description: model.text().nullable(),
    /** "self_claim" | "admin_issued"，留給未來 "birthday_auto" 用同一個欄位 */
    source: model.text(),
    /** 後台發券的操作者 user id，只有 source 是 admin_issued 時才有值 */
    issued_by: model.text().nullable(),
    claimed_at: model.dateTime(),
    used_at: model.dateTime().nullable(),
    order_id: model.text().nullable(),
    /** 留給未來擴充用的自由欄位（例如生日任務可能想記錄觸發當月） */
    metadata: model.json().nullable(),
  })
  .indexes([
    // 同一個顧客不能重複領取同一張促銷碼——用 promotion_id 當唯一鍵，
    // 不是 code，因為 code 理論上可以被後台改名，promotion_id 才是穩定身分。
    { on: ["customer_id", "promotion_id"], unique: true },
    { on: ["customer_id"] },
    { on: ["order_id"] },
    { on: ["code"] },
  ])

export default CouponWalletEntry
