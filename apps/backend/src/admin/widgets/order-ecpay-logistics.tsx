/**
 * 訂單詳情頁的「綠界物流資訊」區塊。
 *
 * 背景：`ecpay-logistics` 模組（地圖選店 → 建物流單 → 貨態通知)2026-08-15
 * 就已經完整實作並測試過（見 src/modules/ecpay-logistics/），但完全沒有任何
 * 介面把結果顯示出來——`all_pay_logistics_id` 只存在 `ecpay_logistics_order`
 * 這張表裡，後台看不到。這個 widget 補上「顯示」這一塊。
 *
 * 範圍原本刻意縮小：使用者參考正式站 WooCommerce 訂單頁截圖後，最初決定
 * 只顯示物流交易編號（`AllPayLogisticsID`）本身，不重現原站那張完整的
 * 多欄位資料表（物流類型/門市編號/申報價值/代收貨款…)或「取得物流單號」
 * 手動觸發按鈕——當時的理由是 Medusa 出貨選項裡還沒有超商取貨、storefront
 * 也沒有選店 UI，沒有任何訂單真的走過選店流程。這個前提後來已經不成立
 * （storefront 現在有完整的超商取貨選店流程了），但完整表格/建單按鈕
 * 仍然沒有重新評估要不要加回來，先不動。
 *
 * 2026-09-21：使用者反映管理人員需要用到「寄貨編號」（`CVSPaymentNo`,
 * 綠界官方文件裡的正式名稱)——加回這一個欄位，其餘（門市/申報價值/代收
 * 貨款等)維持原本刻意縮小的範圍不動，只補管理人員實際點名需要的這一項。
 *
 * 2026-09-21（同日修正）：一開始只顯示 `cvs_payment_no` 本身，使用者拿
 * 正式站的真實畫面截圖比對，發現「太短了，應該更長」——查證後確認：
 * 7-ELEVEN（UNIMARTC2C）的完整物流編號其實是 `cvs_payment_no` 後面再接
 * `cvs_validation_no`（驗證碼，官方文件註明只有 7-ELEVEN 才有這個欄位),
 * 兩段合在一起才是門市臨櫃實際核對用的完整號碼。其他超商（全家/萊爾富/
 * OK)沒有 `cvs_validation_no` 這個欄位，維持只顯示 `cvs_payment_no`
 * 本身——跟客人查詢頁（workflows/steps/lookup-order-status.ts 的
 * formatLogisticsNumber())同一套規則，這裡沒有直接 import 那個函式，
 * 是因為後台這個檔案跟後端 workflow 屬於不同的建置目標（admin dashboard
 * 前端 bundle vs. server),兩行邏輯直接複製比跨 bundle 互相依賴更乾淨。
 *
 * 2026-09-22（再次修正——這次直接拿真實 API 回應驗證過，不是猜的）：
 * 兩段中間原本留了一個空白，格式只是照著使用者給的一張截圖的視覺長度猜
 * 的。實際呼叫 ECPay 官方查詢 API 之後，發現回應裡本來就有一個
 * `ShipmentNo` 欄位，值剛好就是這兩段直接相接、中間完全沒有分隔符——
 * 這是綠界自己算出來的權威格式，所以拿掉空白。
 *
 * order_id 對應：ecpay_logistics_order 用純文字欄位存 order_id，沒有走
 * Medusa 的 module link（見 models/logistics-order.ts 的說明），所以這裡
 * 用現成的 GET /admin/ecpay-logistics/orders?order_id=... 查，跟後台建單用的
 * 是同一支 API（src/api/admin/ecpay-logistics/orders/route.ts）。
 *
 * 2026-09-22：補上「重新查詢狀態」按鈕——見
 * workflows/ecpay-logistics/query-logistics-status.ts 開頭的完整說明。
 * 在這之前物流狀態完全依賴綠界被動送來的通知，一旦漏收就會永遠卡在舊
 * 狀態，管理人員沒有任何辦法自己重新確認，只能等客人來問。按下去成功後
 * 直接 invalidate 掉這個 widget 自己的查詢快取，讓畫面立刻反映最新狀態，
 * 不用手動重新整理整個頁面。
 */

import { useState } from "react"
import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Button, Container, Heading, Text } from "@medusajs/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/types"

import { sdk } from "../lib/sdk"

interface EcpayLogisticsOrder {
  id: string
  merchant_trade_no: string | null
  all_pay_logistics_id: string | null
  cvs_payment_no: string | null
  cvs_validation_no: string | null
  current_rtn_msg: string | null
}

interface QueryLogisticsStatusResponse {
  success: boolean
  message: string
  advanced?: boolean
}

const OrderEcpayLogisticsWidget = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const queryClient = useQueryClient()
  const queryKey = ["ecpay-logistics-order", order.id]
  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () =>
      sdk.client.fetch<{ orders: EcpayLogisticsOrder[] }>(
        "/admin/ecpay-logistics/orders",
        { query: { order_id: order.id } }
      ),
  })

  const [isRequerying, setIsRequerying] = useState(false)
  const [requeryResult, setRequeryResult] = useState<QueryLogisticsStatusResponse | null>(
    null
  )

  const logisticsOrder = data?.orders.find((o) => o.all_pay_logistics_id)

  const handleRequery = async () => {
    if (!logisticsOrder) {
      return
    }

    setIsRequerying(true)
    setRequeryResult(null)
    try {
      const response = await sdk.client.fetch<QueryLogisticsStatusResponse>(
        "/admin/ecpay-logistics/orders/query",
        {
          method: "POST",
          body: {
            merchant_trade_no: logisticsOrder.merchant_trade_no ?? undefined,
            all_pay_logistics_id: logisticsOrder.all_pay_logistics_id ?? undefined,
          },
        }
      )
      setRequeryResult(response)
      if (response.success) {
        await queryClient.invalidateQueries({ queryKey })
      }
    } catch (error) {
      setRequeryResult({
        success: false,
        message: error instanceof Error ? error.message : "查詢時發生未知錯誤。",
      })
    } finally {
      setIsRequerying(false)
    }
  }
  // 2026-09-22：兩段直接相接，不加空白——實際呼叫 ECPay 查詢 API 時發現
  // 回應本身就有一個 ShipmentNo 欄位，正是這樣接起來的結果，不是猜的格式
  // （之前這裡多了一個空白,已修正,同一套修法也套用在客人查詢頁的
  // workflows/steps/lookup-order-status.ts::formatLogisticsNumber()）。
  const fullCvsPaymentNo = logisticsOrder?.cvs_payment_no
    ? logisticsOrder.cvs_validation_no
      ? `${logisticsOrder.cvs_payment_no}${logisticsOrder.cvs_validation_no}`
      : logisticsOrder.cvs_payment_no
    : null

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">綠界物流資訊</Heading>
      </div>

      <div className="px-6 py-4">
        {isLoading ? (
          <Text size="small" className="text-ui-fg-subtle">
            載入中…
          </Text>
        ) : logisticsOrder ? (
          <div className="flex flex-col gap-y-2">
            <div className="flex items-center justify-between">
              <Text size="small" className="text-ui-fg-subtle">
                物流交易編號
              </Text>
              <Text size="small" weight="plus">
                {logisticsOrder.all_pay_logistics_id}
              </Text>
            </div>
            {fullCvsPaymentNo && (
              <div className="flex items-center justify-between">
                <Text size="small" className="text-ui-fg-subtle">
                  寄貨編號
                </Text>
                <Text size="small" weight="plus">
                  {fullCvsPaymentNo}
                </Text>
              </div>
            )}
            {logisticsOrder.current_rtn_msg && (
              <div className="flex items-center justify-between">
                <Text size="small" className="text-ui-fg-subtle">
                  物流狀態
                </Text>
                <Text size="small">{logisticsOrder.current_rtn_msg}</Text>
              </div>
            )}
            <div className="mt-2">
              <Button
                size="small"
                variant="secondary"
                isLoading={isRequerying}
                onClick={handleRequery}
              >
                重新查詢狀態
              </Button>
              {requeryResult && (
                <Text
                  size="small"
                  className={
                    requeryResult.success ? "mt-2 text-ui-fg-subtle" : "mt-2 text-ui-fg-error"
                  }
                >
                  {requeryResult.message}
                </Text>
              )}
            </div>
          </div>
        ) : (
          <Text size="small" className="text-ui-fg-subtle">
            此訂單目前沒有超商取貨物流單。
          </Text>
        )}
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.side.after",
})

export default OrderEcpayLogisticsWidget
