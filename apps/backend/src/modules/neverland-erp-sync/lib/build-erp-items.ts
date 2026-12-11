import type { ErpOrderSyncItem } from "./erp-client"

export interface KitComponent {
  /** 庫存項目的 SKU（＝ERP 貨號） */
  sku: string
  /** 一件規格要用幾個這個庫存項目（Medusa 的 required_quantity） */
  requiredQuantity: number
  /** 這個零件單買一件的價格（同幣別），用來分攤套裝價格；不知道就給 null/undefined */
  priceWeight?: number | null
}

export interface OrderLineForErp {
  variantId: string | null
  variantSku: string
  quantity: number
  /** 一件的售價；不知道就 undefined */
  unitPrice?: number
}

/** 四捨五入到小數第二位 */
function round2(value: number): number {
  return Math.round(value * 100) / 100
}

/** 判斷此規格是否為套裝（需拆成零組件） */
export function isKit(variantSku: string, components: KitComponent[] | undefined): boolean {
  if (!components || components.length === 0) {
    return false
  }
  if (components.length >= 2) {
    return true
  }
  const only = components[0]
  return only.requiredQuantity !== 1 || only.sku !== variantSku
}

/** 依權重分攤一套的總價，最後一項吃餘數，總和恆等於原價 */
function splitShares(unitPrice: number, weights: number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  const shares: number[] = []
  let used = 0
  for (let i = 0; i < weights.length - 1; i += 1) {
    const share = Math.floor((unitPrice * weights[i]) / total)
    shares.push(share)
    used += share
  }
  shares.push(unitPrice - used)
  return shares
}

/** 同 SKU 合併數量，單價採加權平均 */
function mergeBySku(items: ErpOrderSyncItem[]): ErpOrderSyncItem[] {
  const indexBySku = new Map<string, number>()
  const merged: ErpOrderSyncItem[] = []

  for (const item of items) {
    const existing = indexBySku.get(item.sku)
    if (existing === undefined) {
      indexBySku.set(item.sku, merged.length)
      merged.push({ ...item })
      continue
    }

    const target = merged[existing]
    const prevQuantity = target.quantity
    const nextQuantity = prevQuantity + item.quantity
    if (target.unitPrice !== undefined && item.unitPrice !== undefined) {
      target.unitPrice = round2(
        (target.unitPrice * prevQuantity + item.unitPrice * item.quantity) / nextQuantity
      )
    } else {
      // 任一方沒有單價，合併後也不帶單價
      delete target.unitPrice
    }
    target.quantity = nextQuantity
  }

  return merged
}

/** 把訂單行轉成 ERP 品項，套裝行會展開成零組件 */
export function buildErpItems(
  lines: OrderLineForErp[],
  componentsByVariantId: Map<string, KitComponent[]>
): ErpOrderSyncItem[] {
  const built: ErpOrderSyncItem[] = []

  for (const line of lines) {
    const components = line.variantId
      ? componentsByVariantId.get(line.variantId)
      : undefined

    // 一般品：原樣帶出
    if (!line.variantId || !isKit(line.variantSku, components)) {
      const item: ErpOrderSyncItem = { sku: line.variantSku, quantity: line.quantity }
      if (line.unitPrice !== undefined) {
        item.unitPrice = line.unitPrice
      }
      built.push(item)
      continue
    }

    const parts = components as KitComponent[]
    for (const part of parts) {
      if (!part.sku) {
        throw new Error(`套裝 ${line.variantSku} 的零組件 SKU 是空的`)
      }
    }

    // 全部零件都有權重才用權重分攤，否則按件數平均
    const weighted = parts.every(
      (part) =>
        typeof part.priceWeight === "number" &&
        Number.isFinite(part.priceWeight) &&
        part.priceWeight > 0
    )
    const weights = parts.map((part) =>
      weighted ? (part.priceWeight as number) * part.requiredQuantity : part.requiredQuantity
    )
    const shares =
      line.unitPrice === undefined
        ? parts.map(() => undefined)
        : splitShares(line.unitPrice, weights)

    parts.forEach((part, index) => {
      const item: ErpOrderSyncItem = {
        sku: part.sku,
        quantity: line.quantity * part.requiredQuantity,
      }
      const share = shares[index]
      if (share !== undefined) {
        item.unitPrice = round2(share / part.requiredQuantity)
      }
      built.push(item)
    })
  }

  return mergeBySku(built)
}
