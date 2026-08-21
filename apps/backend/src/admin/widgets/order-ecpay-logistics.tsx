/**
 * 訂單詳情頁的「綠界物流資訊」區塊。
 *
 * 背景：`ecpay-logistics` 模組（地圖選店 → 建物流單 → 貨態通知)2026-08-15
 * 就已經完整實作並測試過（見 src/modules/ecpay-logistics/），但完全沒有任何
 * 介面把結果顯示出來——`all_pay_logistics_id` 只存在 `ecpay_logistics_order`
 * 這張表裡，後台看不到。這個 widget 補上「顯示」這一塊。
 *
 * 範圍刻意縮小：使用者參考正式站 WooCommerce 訂單頁截圖後，最後決定這次
 * 只要顯示物流交易編號（`AllPayLogisticsID`）本身，不需要重現原站那張完整
 * 的多欄位資料表（物流類型/門市編號/申報價值/代收貨款…)或「取得物流單號」
 * 手動觸發按鈕——而且觸發按鈕現在也還用不上：Medusa 的出貨選項裡目前沒有
 * 超商取貨,storefront 也沒有選店 UI,所以還沒有任何訂單真的走過選店流程,
 * 手動建單需要的 receiver_store_id 等欄位無從而來。等那條路徑接通之後，
 * 這裡若要加回完整表格或建單按鈕，直接擴充這個 widget 即可。
 *
 * order_id 對應：ecpay_logistics_order 用純文字欄位存 order_id，沒有走
 * Medusa 的 module link（見 models/logistics-order.ts 的說明），所以這裡
 * 用現成的 GET /admin/ecpay-logistics/orders?order_id=... 查，跟後台建單用的
 * 是同一支 API（src/api/admin/ecpay-logistics/orders/route.ts）。
 */

import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Container, Heading, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/types"

import { sdk } from "../lib/sdk"

interface EcpayLogisticsOrder {
  id: string
  all_pay_logistics_id: string | null
  current_rtn_msg: string | null
}

const OrderEcpayLogisticsWidget = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const { data, isLoading } = useQuery({
    queryKey: ["ecpay-logistics-order", order.id],
    queryFn: () =>
      sdk.client.fetch<{ orders: EcpayLogisticsOrder[] }>(
        "/admin/ecpay-logistics/orders",
        { query: { order_id: order.id } }
      ),
  })

  const logisticsOrder = data?.orders.find((o) => o.all_pay_logistics_id)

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
            {logisticsOrder.current_rtn_msg && (
              <div className="flex items-center justify-between">
                <Text size="small" className="text-ui-fg-subtle">
                  物流狀態
                </Text>
                <Text size="small">{logisticsOrder.current_rtn_msg}</Text>
              </div>
            )}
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
