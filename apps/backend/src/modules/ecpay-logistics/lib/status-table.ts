/**
 * 綠界物流貨態代碼表：每個代碼的官方說明，以及我們把它算成哪個階段。
 *
 * ## 來源
 *
 * 綠界官方的「物流貨態代碼表」（https://developers.ecpay.com.tw/7440.md 的下載檔
 * logistics_status.xlsx，2026-12-24 取得）。正式站實際收到的通知也對得上：
 * 2073「包裹配達取件門市」、2067「買家已到店取貨」。
 *
 * 2026-12-24 以前這裡用的是另一份整理過的速查表，把 2067 當成「逾期未取退回」，
 * 結果已取貨的訂單在客人頁面顯示成「逾期未取，已退回」。以後要改對照，只認上面
 * 那份官方檔和正式站收到的通知文字。
 *
 * ## 規則
 *
 * - 代碼的意思每家超商不同，一定要連同物流子類型一起查，不能只看代碼。
 * - 只收目前有在用的 7-ELEVEN 交貨便（UNIMARTC2C）和全家店到店（FAMIC2C）。
 *   其他子類型查不到就當作「不認得」，不猜。
 * - `stage` 沒寫的代碼只記錄、不改變階段（例如門市關轉、包裹異常，要人來處理）。
 * - 官方註明代碼會不定時更新。新增或改動時整份照官方檔重新產生，不要只改一行。
 *
 * 階段的意思與先後順序見 status-semantics.ts。
 */

export type LogisticsSemanticStage =
  | "shipped"
  | "arrived"
  | "picked_up"
  | "delivery_failed"

export type LogisticsStatusEntry = {
  /** 綠界官方的貨態說明 */
  message: string
  /** 這個代碼代表進到哪個階段；沒寫就是不改變階段 */
  stage?: LogisticsSemanticStage
}

export const LOGISTICS_STATUS_TABLE: Record<
  string,
  Record<string, LogisticsStatusEntry>
> = {
  UNIMARTC2C: {
    "300": { message: "訂單處理中(綠界已收到訂單資料)" },
    "2030": { message: "物流中心驗收成功", stage: "shipped" },
    "2041": { message: "物流中心理貨中", stage: "shipped" },
    "2042": { message: "包裹遺失，進入賠償程序" },
    "2043": { message: "門市指定時間不配送，後續配送中" },
    "2048": { message: "包裝異常，請洽客服" },
    "2051": { message: "賣家要求提早退貨" },
    "2053": { message: "門市誤刷取件，包裹退回中" },
    "2058": { message: "天候不佳，後續配送中" },
    "2061": { message: "包裹異常，請洽客服" },
    "2062": { message: "包裹門市確認中" },
    "2066": { message: "包裹確認中，將退回物流中心" },
    "2067": { message: "買家已到店取貨", stage: "picked_up" },
    "2068": { message: "賣家已到門市寄件", stage: "shipped" },
    "2069": { message: "退貨便收件(商品退回指定C門市)" },
    "2070": { message: "賣家已取退回包裹", stage: "delivery_failed" },
    "2072": { message: "包裹已退至原寄件門市", stage: "delivery_failed" },
    "2073": { message: "包裹配達取件門市", stage: "arrived" },
    "2074": { message: "買家未取包裹，將退回物流中心", stage: "delivery_failed" },
    "2075": { message: "賣家未取包裹，將退回物流中心" },
    "2076": { message: "買家未取包裹，已退回物流中心", stage: "delivery_failed" },
    "2077": { message: "賣家未取包裹，待申請退回" },
    "2078": { message: "買家未取包裹，已退回物流中心", stage: "delivery_failed" },
    "2079": { message: "買家未取貨退回物流中心-商品瑕疵(進物流中心)", stage: "delivery_failed" },
    "2080": { message: "買家未取貨退回物流中心-超材", stage: "delivery_failed" },
    "2081": { message: "買家未取貨退回物流中心-違禁品(退貨及罰款處理)", stage: "delivery_failed" },
    "2082": { message: "買家未取貨退回物流中心-訂單資料重複上傳", stage: "delivery_failed" },
    "2083": { message: "買家未取貨退回物流中心-已過門市進貨日（未於指定時間內寄至物流中心)", stage: "delivery_failed" },
    "2084": { message: "買家未取貨退回物流中心-第一段標籤規格錯誤", stage: "delivery_failed" },
    "2085": { message: "買家未取貨退回物流中心-第一段標籤無法判讀", stage: "delivery_failed" },
    "2086": { message: "買家未取貨退回物流中心-第一段標籤資料錯誤", stage: "delivery_failed" },
    "2087": { message: "買家未取貨退回物流中心-物流中心理貨中", stage: "delivery_failed" },
    "2088": { message: "買家未取貨退回物流中心-商品遺失", stage: "delivery_failed" },
    "2089": { message: "買家未取退回物流中心-門市指定不配送(六、日)", stage: "delivery_failed" },
    "2092": { message: "買家未取退回物流中心-門市關轉", stage: "delivery_failed" },
    "2093": { message: "買家未取退回物流中心-爆量", stage: "delivery_failed" },
    "2094": { message: "包裹異常，請洽客服" },
    "2096": { message: "賣家未取包裹，待申請退回" },
    "2097": { message: "包裹宅配退回中" },
    "2098": { message: "包裹重新配達取件門市", stage: "arrived" },
    "2099": { message: "包裹重新配達寄件門市" },
    "2101": { message: "門市關轉店" },
    "2102": { message: "門市舊店號更新" },
    "2103": { message: "無取件門市資料" },
    "2104": { message: "門市關轉，請重選門市" },
    "2105": { message: "已申請門市變更" },
    "4444": { message: "訂單建立失敗" },
    "7013": { message: "訂單超過驗收期限（賣家未出貨）" },
    "7017": { message: "取件包裹異常，協尋中" },
    "7018": { message: "包裹遺失，進入賠償程序" },
    "7019": { message: "寄件包裹異常，協尋中" },
    "7020": { message: "包裹遺失，進入賠償程序" },
    "7038": { message: "門市驗收異常，請洽客服" },
    "9999": { message: "訂單取消" },
  },
  FAMIC2C: {
    "300": { message: "訂單處理中(綠界已收到訂單資料)" },
    "310": { message: "訂單上傳物流中" },
    "2105": { message: "已申請門市變更" },
    "3018": { message: "包裹配達取件門市", stage: "arrived" },
    "3019": { message: "包裹已退至原寄件門市", stage: "delivery_failed" },
    "3020": { message: "買家未取包裹，將退回物流中心", stage: "delivery_failed" },
    "3021": { message: "賣家未取包裹，待申請退回" },
    "3022": { message: "買家已到店取貨", stage: "picked_up" },
    "3023": { message: "賣家已取退回包裹", stage: "delivery_failed" },
    "3024": { message: "物流中心驗收成功", stage: "shipped" },
    "3025": { message: "買家未取包裹，已退回物流中心", stage: "delivery_failed" },
    "3029": { message: "包裹已配達指定取件門市", stage: "arrived" },
    "3031": { message: "包裹已退至指定寄件門市", stage: "delivery_failed" },
    "3032": { message: "賣家已到門市寄件", stage: "shipped" },
    "4001": { message: "買家已到門市寄件" },
    "4002": { message: "退貨商品已至物流中心" },
    "4444": { message: "訂單建立失敗" },
    "5009": { message: "包裹異常，請洽客服" },
    "7006": { message: "包裹遺失，進入賠償程序" },
    "7007": { message: "包裹遺失，進入賠償程序" },
    "7008": { message: "包裹破損，請洽客服" },
    "7009": { message: "包裝異常，請洽客服" },
    "7010": { message: "包裝異常，請洽客服" },
    "7011": { message: "取件門市關轉，請重選門市" },
    "7012": { message: "條碼錯誤，廠退處理" },
    "7013": { message: "訂單超過驗收期限（賣家未出貨）" },
    "7014": { message: "等待賣家出貨" },
    "7015": { message: "條碼重複，請洽客服" },
    "7016": { message: "包裹超材，退回賣家" },
    "7032": { message: "寄件門市關轉，請重選門市" },
    "7034": { message: "貨物進店發生異常，請洽客服" },
    "7035": { message: "逾期未領，貨件銷毀" },
    "7036": { message: "貨件破損，請洽客服" },
  },
}

export function findLogisticsStatus(
  logisticsSubType: string | null | undefined,
  rtnCode: string | null | undefined
): LogisticsStatusEntry | null {
  if (!logisticsSubType || !rtnCode) {
    return null
  }

  return LOGISTICS_STATUS_TABLE[logisticsSubType]?.[rtnCode] ?? null
}
