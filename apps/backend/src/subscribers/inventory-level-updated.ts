/**
 * 庫存數量異動時判斷要不要寄庫存警示信（低庫存示警／售完通知）。
 *
 * Medusa 的 `inventory-level.updated` 事件只帶 inventory level 的 id，
 * 不含「異動前」的數字，所以「有沒有跨越門檻」不能只看這次事件本身的
 * 數字——直接查一次現在的庫存不代表「這是不是第一次低於門檻」。這裡用
 * inventory item 自己的 metadata（`nvmd_alert_level`）記住上一次判定的
 * 等級，只在等級真的**變嚴重**時才寄信：
 *   none → low：第一次寄低庫存示警
 *   low/none → out：寄售完通知（就算從 none 直接掉到 out 也只寄一封，
 *                    不會先補寄一封「低庫存」)
 *   out/low → none（補貨回升)：只更新旗標，不寄信——下次真的再降到門檻
 *                    以下時才會又寄一次，不會因為補貨就永久不通知
 *   等級沒變（例如同一批訂單扣了兩次庫存,但都還在同一個等級)：不重複寄信
 *
 * inventory item ↔ 商品/款式的對應是靠 sku 字串比對，不是走 Product 模組
 * 跟 Inventory 模組之間的 remote link 查詢——這兩個模組是分開的資料來源，
 * 這裡直接用兩個模組各自的 service 查（inventory 查 inventory item 本身，
 * product 用 sku 查對應的 variant),用我們自己遷移時就保證一致的 sku
 * （scripts/setup-inventory.js 建立 inventory item 時就是拿 variant 的
 * sku 直接當 inventory item 的 sku)手動兜起來,不依賴猜測 remote query
 * 的關聯欄位名稱。
 *
 * 實際寄信透過 send-stock-alert.ts workflow（背後用跟訂單確認信同一個
 * sendNotificationStep,會先把後台「訂單通知信」設定推進 provider 讀得到
 * 的快取,不能跳過直接呼叫 notification module,否則 provider 解析不到
 * 後台設定的寄件位址/API金鑰,見 send-notification.ts 開頭的說明)。
 */

import type { IProductModuleService, Logger } from "@medusajs/framework/types"
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { NEVERLAND_SETTINGS } from "../modules/neverland-settings"
import type NeverlandSettingsModuleService from "../modules/neverland-settings/service"
import { sendStockAlertWorkflow } from "../workflows/send-stock-alert"

const DEFAULT_LOW_STOCK_THRESHOLD = 2
const DEFAULT_NO_STOCK_THRESHOLD = 0
const DEFAULT_RECIPIENT = "neverland1332@gmail.com"

type AlertLevel = "none" | "low" | "out"

const SEVERITY: Record<AlertLevel, number> = { none: 0, low: 1, out: 2 }

export default async function inventoryLevelUpdatedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const inventoryModuleService = container.resolve(Modules.INVENTORY)

  const level = await inventoryModuleService.retrieveInventoryLevel(data.id)
  const item = await inventoryModuleService.retrieveInventoryItem(level.inventory_item_id)

  // 我們自己遷移建立的 inventory item 一律帶 sku（見
  // scripts/setup-inventory.js），沒有 sku 代表這不是我們認得的商品
  // （例如 seed demo 資料),不嘗試猜測要不要通知。
  if (!item.sku) {
    return
  }

  const available = Math.max(
    0,
    Number(level.stocked_quantity) - Number(level.reserved_quantity)
  )

  let lowThreshold = DEFAULT_LOW_STOCK_THRESHOLD
  let noThreshold = DEFAULT_NO_STOCK_THRESHOLD
  let recipient = DEFAULT_RECIPIENT

  try {
    const settings =
      container.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)
    const stored = await settings.getGroup("inventory_alerts")

    if (stored.low_stock_threshold) {
      lowThreshold = Number(stored.low_stock_threshold)
    } else if (process.env.INVENTORY_LOW_STOCK_THRESHOLD) {
      lowThreshold = Number(process.env.INVENTORY_LOW_STOCK_THRESHOLD)
    }

    if (stored.no_stock_threshold) {
      noThreshold = Number(stored.no_stock_threshold)
    } else if (process.env.INVENTORY_NO_STOCK_THRESHOLD) {
      noThreshold = Number(process.env.INVENTORY_NO_STOCK_THRESHOLD)
    }

    if (stored.recipient_email) {
      recipient = String(stored.recipient_email)
    } else if (process.env.INVENTORY_ALERT_RECIPIENT) {
      recipient = process.env.INVENTORY_ALERT_RECIPIENT
    }
  } catch (error) {
    // 讀不到後台設定不該讓庫存事件處理整條掛掉——退回預設門檻繼續判斷。
    logger.warn(
      `[inventory-alert] 讀取後台設定失敗，本次使用預設門檻：${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  const newLevel: AlertLevel =
    available <= noThreshold ? "out" : available <= lowThreshold ? "low" : "none"
  const currentLevel = (item.metadata?.nvmd_alert_level as AlertLevel) ?? "none"

  if (newLevel === currentLevel) {
    return
  }

  await inventoryModuleService.updateInventoryItems({
    id: item.id,
    metadata: { ...(item.metadata ?? {}), nvmd_alert_level: newLevel },
  })

  // 只有「變嚴重」才寄信；補貨回升只更新旗標，不寄信。
  // （newLevel === "none" 這個分支邏輯上不會走到——嚴重度比較不可能讓
  // "none" 通過下面的判斷——這裡明確排除是為了讓 TS 把 newLevel 的型別
  // 縮小成 "low" | "out"，跟 sendStockAlertWorkflow 的輸入型別一致。）
  if (newLevel === "none" || SEVERITY[newLevel] <= SEVERITY[currentLevel]) {
    return
  }

  const productModuleService = container.resolve<IProductModuleService>(Modules.PRODUCT)
  const [variant] = await productModuleService.listProductVariants(
    { sku: [item.sku] },
    { relations: ["product"] }
  )

  if (!variant) {
    logger.warn(
      `[inventory-alert] inventory item ${item.id}（sku=${item.sku}）找不到對應的 variant，無法寄出通知`
    )
    return
  }

  await sendStockAlertWorkflow(container).run({
    input: {
      to: recipient,
      level: newLevel,
      product: {
        title: variant.product?.title ?? "商品",
        variant_title: variant.title,
        thumbnail: variant.product?.thumbnail ?? null,
      },
      available_quantity: available,
      threshold: newLevel === "out" ? noThreshold : lowThreshold,
      admin_url: `/app/inventory/${item.id}`,
    },
  })
}

export const config: SubscriberConfig = {
  event: "inventory-level.updated",
}
