import type { OrderLookupResult } from "@lib/data/order-lookup"
import { convertToLocale } from "@lib/util/money"

const PAYMENT_LABELS: Record<string, string> = {
  not_paid: "尚未付款",
  awaiting: "付款處理中",
  authorized: "已授權，等待請款",
  partially_authorized: "部分授權",
  captured: "已付款",
  completed: "已付款",
  partially_captured: "部分付款",
  failed: "付款失敗",
  refunded: "已退款",
  partially_refunded: "部分退款",
  canceled: "付款已取消",
  requires_action: "付款需要進一步驗證",
}

const ORDER_LABELS: Record<string, string> = {
  pending: "處理中",
  completed: "已完成",
  archived: "已封存",
  canceled: "已取消",
  requires_action: "需要進一步處理",
}

const formatDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString("zh-TW", {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : ""

type Props = {
  orderCode: string
  email: string
  submitted: boolean
  order: OrderLookupResult | null
  error: boolean
}

const TrackOrder = ({ orderCode, email, submitted, order, error }: Props) => {
  const progress = order?.progress ?? null
  const stageLabels = progress?.stage_labels ?? []
  const activeIndex = progress?.active_index ?? 0
  const fillPercent =
    stageLabels.length > 1
      ? Math.max(0, Math.min(100, (activeIndex / (stageLabels.length - 1)) * 100))
      : 0
  const progressDate = formatDate(progress?.updated_at)

  return (
    <div className="max-w-2xl w-full" data-testid="track-order-page">
      <h1 className="text-large-semi mb-4">查詢訂單狀態</h1>
      <p className="text-base-regular text-ui-fg-base mb-6">
        輸入訂單確認信裡的訂單編號，以及當初結帳使用的 Email，即可查詢訂單目前狀態。
      </p>

      <form method="get" className="flex flex-col gap-y-4 mb-8">
        <label className="flex flex-col gap-y-1 text-small-regular">
          訂單編號
          <input
            type="text"
            name="order_code"
            placeholder="NL20260815-X7K2P9"
            defaultValue={orderCode}
            required
            className="border border-ui-border-base rounded-rounded px-3 py-2"
            data-testid="track-order-code-input"
          />
        </label>
        <label className="flex flex-col gap-y-1 text-small-regular">
          當初結帳使用的 Email
          <input
            type="email"
            name="email"
            defaultValue={email}
            required
            className="border border-ui-border-base rounded-rounded px-3 py-2"
            data-testid="track-order-email-input"
          />
        </label>
        <button
          type="submit"
          className="self-start bg-ui-button-inverted text-ui-fg-on-inverted rounded-rounded px-6 py-2"
          data-testid="track-order-submit"
        >
          查詢
        </button>
      </form>

      {submitted && error && (
        <div className="border border-ui-border-error rounded-rounded p-4" role="alert">
          查詢時發生問題，請稍後再試一次。
        </div>
      )}

      {submitted && !error && !order && (
        <div className="border border-ui-border-base bg-ui-bg-subtle rounded-rounded p-4" role="alert">
          查無符合的訂單，請確認訂單編號與 Email 是否正確。
        </div>
      )}

      {order && (
        <div data-testid="track-order-result">
          <div className="flex flex-wrap justify-between items-end gap-2 mb-4">
            <h2 className="text-large-semi">訂單詳細資訊</h2>
            <div className="text-small-regular text-ui-fg-subtle text-right">
              <p>訂單編號：{order.order_code}</p>
              {order.created_at && <p>訂購日期：{formatDate(order.created_at)}</p>}
            </div>
          </div>

          {progress?.is_failed ? (
            <div className="border border-ui-border-error rounded-rounded p-4 mb-6" role="alert">
              {progress.failed_label}
            </div>
          ) : (
            stageLabels.length > 0 && (
              <div className="mb-6">
                <p className="text-base-semi mb-2">
                  {stageLabels[activeIndex]} {progressDate}
                </p>
                <div className="h-1 w-full bg-ui-bg-subtle rounded-full overflow-hidden">
                  <div
                    className="h-full bg-ui-fg-base"
                    style={{ width: `${fillPercent}%` }}
                  />
                </div>
                <div className="flex justify-between mt-2 text-small-regular">
                  {stageLabels.map((label, index) => (
                    <span
                      key={label}
                      className={
                        index <= activeIndex
                          ? "text-ui-fg-base font-semibold"
                          : "text-ui-fg-muted"
                      }
                    >
                      {label}
                    </span>
                  ))}
                </div>
              </div>
            )
          )}

          <table className="w-full text-base-regular mb-6">
            <tbody>
              <tr>
                <th className="text-left py-1 pr-4 font-normal">訂單狀態</th>
                <td>{ORDER_LABELS[order.status] ?? order.status}</td>
              </tr>
              <tr>
                <th className="text-left py-1 pr-4 font-normal">付款狀態</th>
                <td>
                  {PAYMENT_LABELS[order.payment_status] ?? order.payment_status}
                </td>
              </tr>
              {order.shipping_method && (
                <tr>
                  <th className="text-left py-1 pr-4 font-normal">運送方式</th>
                  <td>{order.shipping_method}</td>
                </tr>
              )}
              {order.pickup_store_name && (
                <tr>
                  <th className="text-left py-1 pr-4 font-normal">取貨門市</th>
                  <td>{order.pickup_store_name}</td>
                </tr>
              )}
              {order.logistics_number && (
                <tr>
                  <th className="text-left py-1 pr-4 font-normal">物流編號</th>
                  <td>{order.logistics_number}</td>
                </tr>
              )}
              <tr>
                <th className="text-left py-1 pr-4 font-normal">訂單總計</th>
                <td>
                  {convertToLocale({
                    amount: order.total,
                    currency_code: order.currency_code,
                    locale: "zh-TW",
                  })}
                </td>
              </tr>
            </tbody>
          </table>

          {order.items?.length > 0 && (
            <ul className="flex flex-col gap-y-3">
              {order.items.map((item, index) => (
                <li key={index} className="flex items-center gap-x-3">
                  {item.thumbnail && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.thumbnail}
                      alt=""
                      loading="lazy"
                      className="w-14 h-14 object-cover rounded-rounded"
                    />
                  )}
                  <span className="flex-1">
                    {item.title}
                    {item.variant_title && item.variant_title !== "Default variant"
                      ? ` - ${item.variant_title}`
                      : ""}
                  </span>
                  <span>× {item.quantity}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

export default TrackOrder
