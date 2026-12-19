import { HttpTypes } from "@medusajs/types"

type NamedCustomer = Pick<HttpTypes.StoreCustomer, "first_name" | "last_name"> | null | undefined

// 會員的顯示名稱（姓＋名）；都沒填就是空字串。
export const getCustomerName = (customer: NamedCustomer): string => {
  return `${customer?.last_name ?? ""}${customer?.first_name ?? ""}`.trim()
}

// 問候語：有名字是「您好，王小明」，沒填名字就只說「您好」，不留一個多餘的逗號。
export const getCustomerGreeting = (customer: NamedCustomer): string => {
  const name = getCustomerName(customer)

  return name ? `您好，${name}` : "您好"
}
