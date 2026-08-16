/**
 * 對 get-order-by-merchant-trade-no workflow 裡「查訂單用的欄位清單」做
 * 純資料層級的迴歸測試。
 *
 * 背景：上一版直接在 `order_payment_collection` entity 上巢狀查
 * `order.total`、`order.items.product_title`／`variant_title`／`quantity`／
 * `unit_price` 個別列出，在真實 staging 環境量到 `items[].quantity` 是
 * null、`total` 誤抓成等於運費的數字。
 *
 * 改成直接查 `entity: "order"` 頂層一開始還是錯的：本機用真的
 * PostgreSQL＋Redis 建一筆訂單實測後才發現，即使是頂層查詢，只要
 * items 底下同時列出 quantity（屬於 order_item 表）跟
 * product_title／variant_title／unit_price（屬於 order_line_item 表）
 * 這種橫跨兩張底層表的個別欄位，一樣會拿到沒有正確合併的資料。改用
 * "items.*" 整包要（不拆成個別欄位）才是實測正確的寫法（詳見
 * ../get-order-by-merchant-trade-no.ts 檔案開頭的長註解，附了完整的
 * 實測過程，不是只憑讀原始碼推論）。
 *
 * 這裡不連資料庫，只鎖住「欄位清單本身的形狀」不會又被改回個別欄位的寫法：
 *   - total 必須是攤平的頂層欄位。
 *   - items 必須是 "items.*" 整包，不能拆成 items.quantity /
 *     items.product_title 這種個別路徑（那組合已知會壞掉）。
 *   - 敏感欄位的把關交給 buildOrderSummaryView() 的白名單轉換（見
 *     ../../modules/ecpay-payment/__tests__/order-lookup.unit.spec.ts 的
 *     「不會洩漏白名單以外的欄位」測試），這裡不重複驗證。
 */

import { ORDER_SUMMARY_QUERY_FIELDS } from "../get-order-by-merchant-trade-no"

describe("ORDER_SUMMARY_QUERY_FIELDS", () => {
  it("total 是攤平的頂層欄位，不是巢狀路徑", () => {
    expect(ORDER_SUMMARY_QUERY_FIELDS).toContain("total")
    expect(ORDER_SUMMARY_QUERY_FIELDS).not.toContain("order.total")
  })

  it("items 是 \"items.*\" 整包要，不能拆成個別欄位（quantity 跟 product_title 分屬兩張表，混著點名已知會壞）", () => {
    expect(ORDER_SUMMARY_QUERY_FIELDS).toContain("items.*")
    expect(ORDER_SUMMARY_QUERY_FIELDS).not.toContain("items.quantity")
    expect(ORDER_SUMMARY_QUERY_FIELDS).not.toContain("items.product_title")
    expect(ORDER_SUMMARY_QUERY_FIELDS).not.toContain("items.variant_title")
    expect(ORDER_SUMMARY_QUERY_FIELDS).not.toContain("items.unit_price")
    expect(ORDER_SUMMARY_QUERY_FIELDS).not.toContain("items.item.quantity")
  })

  it("沒有任何欄位帶 order. 前綴 -- 這清單是對 entity: \"order\" 頂層查詢用的，不是巢狀穿過 order_payment_collection", () => {
    const prefixedFields = ORDER_SUMMARY_QUERY_FIELDS.filter((field) =>
      field.startsWith("order.")
    )

    expect(prefixedFields).toEqual([])
  })

  it("頂層欄位齊全：display_id、status、email、currency_code、created_at", () => {
    expect(ORDER_SUMMARY_QUERY_FIELDS).toEqual(
      expect.arrayContaining([
        "id",
        "display_id",
        "status",
        "email",
        "currency_code",
        "created_at",
      ])
    )
  })
})
