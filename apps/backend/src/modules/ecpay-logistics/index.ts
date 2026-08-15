import { Module } from "@medusajs/framework/utils"

import EcpayLogisticsModuleService from "./service"

/**
 * 綠界超商取貨（C2C）物流模組。
 *
 * 與 ecpay-payment 是**兩套獨立的 API**：不同的特店編號、不同的 HashKey/HashIV、
 * 不同的網域，連檢查碼演算法都不同（物流 MD5、金流 SHA256）。兩邊的設定不可混用。
 *
 * 這個模組刻意不是 fulfillment provider：選店導轉、短碼映射、狀態通知都不屬於
 * Medusa fulfillment provider 介面的職責，且 provider 有模組隔離問題
 * （見 ecpay-payment/lib/runtime-config.ts）。之後要接上 Medusa 的出貨流程時，
 * 再另外加一個 provider 呼叫這裡的服務。
 */
export const ECPAY_LOGISTICS = "ecpay_logistics"

export default Module(ECPAY_LOGISTICS, {
  service: EcpayLogisticsModuleService,
})
