/**
 * 銀行轉帳。provider 註冊 id 為 "bank-transfer"、identifier 也是 "bank-transfer"，
 * Medusa 組出來的完整 id 是 `pp_<identifier>_<id>` = `pp_bank-transfer_bank-transfer`。
 */
export const BANK_TRANSFER_PROVIDER_ID = "pp_bank-transfer_bank-transfer"

/** neverland-settings 的群組名稱（欄位定義在 settings-schema.ts） */
export const BANK_TRANSFER_SETTINGS_GROUP = "bank_transfer"

/** 後台沒填「匯款說明」時使用的預設文字（沿用舊站 WooCommerce BACS 的說明） */
export const DEFAULT_BANK_TRANSFER_INSTRUCTIONS = [
  "感謝您的訂單，訂單及匯款資訊會於下訂後發送給您。",
  "『若沒有收到再麻煩查看\"垃圾郵件\"』",
  "我們將於收到款項後--核對、出貨及通知您",
  "有任何問題請私訊官方Instagram或官方信箱neverland1332@gmail.com",
  "感謝",
].join("\n")

/** 舊站「等待收款（on-hold）」信的說明文字，銀行轉帳訂單的確認信會附上 */
export const BANK_TRANSFER_ORDER_NOTICE = [
  "謝謝您的訂購，商品確認款項後才會安排出貨。",
  "『本賣場商品為現貨＋預購』",
  "現貨商品 ：下單後1-3天內寄出及通知",
  "預購商品：下單後2-3週寄出及通知（不含假日及國定假日）",
  "同一訂單中若包含現貨及需追加商品，會於商品全數到齊後統一寄出。",
  "預購商品之訂單未滿 21 天等待期，欲拆單者，需自付運費。",
  "有任何問題歡迎私訊IG小盒子或是E-Mail給我們～",
].join("\n")
