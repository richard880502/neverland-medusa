/**
 * GET /admin/abandoned-carts?days=30：未結帳購物車的統計（哪些商品被放進購物車卻沒結帳），給後台頁面 admin/routes/abandoned-carts/page.tsx 用。只讀資料，不寄信、不改購物車。
 * 規則（多久沒動才算、期間、走到哪一步）都在 lib/abandoned-carts.ts，說明在 docs/abandoned-carts.md。
 * 「已結帳」不在查詢條件裡篩，交給 lib 判斷：這個專案沒有查證過 query 的過濾器對 null 的語意（見 modules/neverland-coupon-wallet/service.ts 的同一個說明）。
 * /admin 底下由 Medusa 統一驗證管理員身分。
 */
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  ABANDONED_CART_PERIODS,
  ABANDONED_CART_SCAN_LIMIT,
  buildAbandonedCartsReport,
  resolvePeriodDays,
  scanSince,
  type CartInput,
} from "../../../lib/abandoned-carts"

const CART_FIELDS = [
  "id",
  "email",
  "customer_id",
  "customer.has_account",
  "currency_code",
  "created_at",
  "updated_at",
  "completed_at",
  "shipping_address.first_name",
  "shipping_address.phone",
  "shipping_address.address_1",
  "shipping_methods.id",
  "payment_collection.payment_sessions.id",
  "items.id",
  "items.title",
  "items.product_id",
  "items.product_title",
  "items.variant_id",
  "items.variant_title",
  "items.thumbnail",
  "items.quantity",
  "items.unit_price",
  "items.created_at",
  "items.updated_at",
]

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  const now = new Date()
  const periodDays = resolvePeriodDays(req.query.days)

  const { data: carts } = await query.graph({
    entity: "cart",
    fields: CART_FIELDS,
    filters: { created_at: { $gte: scanSince(now, periodDays) } },
    pagination: {
      take: ABANDONED_CART_SCAN_LIMIT,
      order: { created_at: "DESC" },
    },
  })

  const scanLimitReached = carts.length >= ABANDONED_CART_SCAN_LIMIT
  if (scanLimitReached) {
    logger.warn(
      `[admin/abandoned-carts] 讀取的購物車達到上限 ${ABANDONED_CART_SCAN_LIMIT} 台，統計可能不完整。`
    )
  }

  res.json({
    ...buildAbandonedCartsReport(carts as unknown as CartInput[], {
      now,
      periodDays,
    }),
    periods: ABANDONED_CART_PERIODS,
    scan_limit_reached: scanLimitReached,
  })
}
