export type StockSyncErpItem = { sku: string; warehouse: number }

export type StockSyncMedusaItem = {
  sku: string
  inventoryItemId: string
  locationId: string
  stockedQuantity: number
  reservedQuantity: number
}

export type StockSyncAdjustment = {
  sku: string
  inventoryItemId: string
  locationId: string
  erpWarehouse: number
  unsyncedQuantity: number
  reservedQuantity: number
  availableQuantity: number
  previousStockedQuantity: number
  stockedQuantity: number
}

export function planStockSync(
  erpItems: StockSyncErpItem[],
  medusaItems: StockSyncMedusaItem[],
  unsyncedBySku: ReadonlyMap<string, number> | Record<string, number>
): StockSyncAdjustment[] {
  const erpBySku = new Map(erpItems.map((item) => [item.sku, item]))
  const getUnsynced = (sku: string) =>
    unsyncedBySku instanceof Map
      ? (unsyncedBySku.get(sku) ?? 0)
      : ((unsyncedBySku as Record<string, number>)[sku] ?? 0)

  return medusaItems.flatMap((item) => {
    const erp = erpBySku.get(item.sku)
    if (!erp) return []
    const unsyncedQuantity = Math.max(0, Number(getUnsynced(item.sku)) || 0)
    const reservedQuantity = Math.max(0, Number(item.reservedQuantity) || 0)
    const availableQuantity = Math.max(
      0,
      (Number(erp.warehouse) || 0) - unsyncedQuantity
    )
    const stockedQuantity = availableQuantity + reservedQuantity
    if (stockedQuantity === Number(item.stockedQuantity)) return []
    return [{
      sku: item.sku,
      inventoryItemId: item.inventoryItemId,
      locationId: item.locationId,
      erpWarehouse: Number(erp.warehouse) || 0,
      unsyncedQuantity,
      reservedQuantity,
      availableQuantity,
      previousStockedQuantity: Number(item.stockedQuantity) || 0,
      stockedQuantity,
    }]
  })
}
