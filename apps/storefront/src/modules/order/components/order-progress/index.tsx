import type { OrderLookupResult } from "@lib/data/order-lookup"
import { formatOrderDate } from "@lib/util/order-status-labels"
import { clx } from "@modules/common/components/ui"

type OrderProgressProps = {
  progress?: OrderLookupResult["progress"]
}

/**
 * 訂單進度：依後端給的階段畫進度條；訂單取消或逾期退回時改顯示一句說明。
 * 階段名稱與目前進度都由後端算好（見 docs/order-status.md），這裡只負責畫。
 */
const OrderProgress = ({ progress }: OrderProgressProps) => {
  if (!progress) {
    return null
  }

  if (progress.is_failed) {
    return (
      <div
        className="border border-ui-border-error rounded-rounded p-4 text-base-regular"
        role="alert"
        data-testid="order-progress-failed"
      >
        {progress.failed_label}
      </div>
    )
  }

  const labels = progress.stage_labels ?? []

  if (labels.length === 0) {
    return null
  }

  const activeIndex = progress.active_index
  const updatedAt = formatOrderDate(progress.updated_at)

  return (
    <div data-testid="order-progress">
      <p className="mb-4 flex flex-wrap items-baseline gap-x-2">
        <span className="text-large-semi text-ink">{labels[activeIndex]}</span>
        {updatedAt && (
          <span className="text-small-regular text-ui-fg-subtle">
            {updatedAt}
          </span>
        )}
      </p>
      <ol
        className="grid"
        style={{
          gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))`,
        }}
      >
        {labels.map((label, index) => {
          const reached = index <= activeIndex

          return (
            <li
              key={label}
              className="relative flex flex-col items-center text-center"
              aria-current={index === activeIndex ? "step" : undefined}
            >
              {/* 連到前一個圓點的線：從前一格的中心畫到這一格的中心 */}
              {index > 0 && (
                <span
                  aria-hidden
                  className={clx(
                    "absolute right-1/2 top-[7px] h-0.5 w-full",
                    reached ? "bg-ink" : "bg-gray-200"
                  )}
                />
              )}
              <span
                aria-hidden
                className={clx(
                  "relative h-4 w-4 rounded-full border-2",
                  reached ? "border-ink bg-ink" : "border-gray-300 bg-white"
                )}
              />
              <span
                className={clx(
                  "mt-2 text-small-regular",
                  reached ? "font-semibold text-ink" : "text-ui-fg-muted"
                )}
              >
                {label}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export default OrderProgress
