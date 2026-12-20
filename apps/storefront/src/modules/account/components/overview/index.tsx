import { HttpTypes } from "@medusajs/types"

import type { OrderStatusMap } from "@lib/data/order-status"
import { getCustomerGreeting, getCustomerName } from "@lib/util/customer-name"
import { convertToLocale } from "@lib/util/money"
import { getOrderCode } from "@lib/util/order-code"
import { formatOrderDate } from "@lib/util/order-status-labels"
import AccountPageHeader from "@modules/account/components/page-header"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import SectionHeading from "@modules/common/components/section-heading"
import ChevronDown from "@modules/common/icons/chevron-down"
import OrderStatusBadge from "@modules/order/components/order-status-badge"

/** 總覽頁顯示最近幾筆訂單 */
const RECENT_ORDER_COUNT = 5

const LINK_CLASS =
  "self-start text-base-regular text-ink underline underline-offset-4 hover:text-ui-fg-subtle"

type OverviewProps = {
  customer: HttpTypes.StoreCustomer | null
  orders: HttpTypes.StoreOrder[] | null
  /** 各訂單的狀態（訂單 id → 狀態），查不到的訂單就沒有 */
  statuses?: OrderStatusMap
}

const Overview = ({ customer, orders, statuses }: OverviewProps) => {
  const missingFields = getMissingProfileFields(customer)
  const addressCount = customer?.addresses?.length ?? 0
  const recentOrders = (orders ?? []).slice(0, RECENT_ORDER_COUNT)

  return (
    <div data-testid="overview-page-wrapper">
      {/* 手機版的問候語和各頁連結在選單（account-nav）裡，這一段只給桌機 */}
      <div className="hidden small:block">
        <AccountPageHeader
          title={
            <span
              data-testid="welcome-message"
              data-value={customer?.first_name}
            >
              {getCustomerGreeting(customer)}
            </span>
          }
          description={
            <>
              登入帳號：
              <span data-testid="customer-email" data-value={customer?.email}>
                {customer?.email}
              </span>
            </>
          }
        />
        <div className="mb-10 grid grid-cols-2 gap-4">
          <SummaryCard
            title="個人資料"
            text={
              missingFields.length > 0
                ? `還沒填：${missingFields.join("、")}`
                : "資料都填好了。"
            }
            href="/account/profile"
            action={missingFields.length > 0 ? "補上資料" : "查看資料"}
            testId="profile-summary"
          />
          <SummaryCard
            title="收件地址"
            text={
              addressCount > 0
                ? `已儲存 ${addressCount} 個地址。`
                : "還沒有儲存地址，存好後結帳可以直接帶入。"
            }
            href="/account/addresses"
            action={addressCount > 0 ? "管理地址" : "新增地址"}
            testId="addresses-summary"
          />
        </div>
      </div>

      <section className="mt-8 small:mt-0">
        <div className="mb-4 flex items-baseline justify-between gap-x-4">
          <SectionHeading>最近訂單</SectionHeading>
          {recentOrders.length > 0 && (
            <LocalizedClientLink href="/account/orders" className={LINK_CLASS}>
              查看全部訂單
            </LocalizedClientLink>
          )}
        </div>
        {recentOrders.length > 0 ? (
          <ul
            className="flex flex-col divide-y divide-gray-200 border-y border-gray-200"
            data-testid="orders-wrapper"
          >
            {recentOrders.map((order) => (
              <li
                key={order.id}
                data-testid="order-wrapper"
                data-value={order.id}
              >
                <LocalizedClientLink
                  href={`/account/orders/details/${order.id}`}
                  className="flex items-center justify-between gap-x-4 px-2 py-4 hover:bg-gray-50"
                >
                  <div className="flex min-w-0 flex-col gap-y-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span
                        className="text-base-semi text-ink"
                        data-testid="order-id"
                        data-value={order.display_id}
                      >
                        #{getOrderCode(order)}
                      </span>
                      <OrderStatusBadge status={statuses?.[order.id]} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 text-small-regular text-ui-fg-subtle">
                      <span data-testid="order-created-date">
                        {formatOrderDate(order.created_at)}
                      </span>
                      <span aria-hidden>·</span>
                      {/* 付款取消時 order.total 會變 0，狀態裡的 total 才是原本的金額 */}
                      <span data-testid="order-amount">
                        {convertToLocale({
                          amount: statuses?.[order.id]?.total ?? order.total,
                          currency_code: order.currency_code,
                        })}
                      </span>
                    </div>
                  </div>
                  <ChevronDown className="shrink-0 -rotate-90" />
                  <span className="sr-only">
                    查看訂單 #{getOrderCode(order)}
                  </span>
                </LocalizedClientLink>
              </li>
            ))}
          </ul>
        ) : (
          <p
            className="text-base-regular text-ui-fg-subtle"
            data-testid="no-orders-message"
          >
            目前沒有訂單。
          </p>
        )}
      </section>
    </div>
  )
}

type SummaryCardProps = {
  title: string
  text: string
  href: string
  action: string
  testId: string
}

const SummaryCard = ({ title, text, href, action, testId }: SummaryCardProps) => {
  return (
    <div
      className="flex flex-col gap-y-2 rounded-lg border border-gray-200 p-5"
      data-testid={testId}
    >
      <SectionHeading>{title}</SectionHeading>
      <p className="text-base-regular text-ui-fg-subtle">{text}</p>
      <LocalizedClientLink href={href} className={LINK_CLASS}>
        {action}
      </LocalizedClientLink>
    </div>
  )
}

/** 個人資料還缺哪些欄位（給總覽頁提醒用），都填了就是空陣列 */
const getMissingProfileFields = (
  customer: HttpTypes.StoreCustomer | null
): string[] => {
  const missing: string[] = []

  if (!getCustomerName(customer)) {
    missing.push("姓名")
  }
  if (!customer?.phone) {
    missing.push("手機")
  }
  if (!customer?.addresses?.some((address) => address.is_default_billing)) {
    missing.push("帳單地址")
  }

  return missing
}

export default Overview
