import { Module } from "@medusajs/framework/utils"

import NeverlandCouponWalletModuleService from "./service"

/**
 * 會員優惠券錢包——追蹤每個顧客領取（自己輸入代碼、或後台直接發送）了
 * 哪些 Medusa Promotion，以及是否已經在某筆訂單用掉。促銷碼本身的規則、
 * 金額、有效期限全部即時查 Promotion 模組，這個模組只存「誰領了哪張」
 * 這層關係。
 */
export const NEVERLAND_COUPON_WALLET = "neverland_coupon_wallet"

export default Module(NEVERLAND_COUPON_WALLET, {
  service: NeverlandCouponWalletModuleService,
})
