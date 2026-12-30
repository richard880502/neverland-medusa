/**
 * 訪客下單後，要不要把收件人姓名補進顧客資料。
 *
 * 訪客結帳只會留下 Email，顧客資料沒有姓名，後台訂單列表的「顧客」欄就只能
 * 顯示 Email（Medusa 內建規則：有姓名顯示姓名，沒有才顯示 Email）。會員註冊時
 * 填過姓名，所以顯示姓名，兩種混在一起很難看出誰是誰。
 *
 * 規則：
 * - 只補訪客（has_account 為 false）。會員的姓名是本人填的，不替他改。
 * - 顧客已經有姓或名就不動；同一個 Email 之後再下單換了收件人，也保留第一次的。
 * - 收件人姓名去掉前後空白後都是空的，就不補。
 */

export interface GuestNameCustomerLike {
  has_account?: boolean | null
  first_name?: string | null
  last_name?: string | null
}

export interface GuestNameAddressLike {
  first_name?: string | null
  last_name?: string | null
}

export interface GuestNameFill {
  first_name: string | null
  last_name: string | null
}

const clean = (value: string | null | undefined): string => (value ?? "").trim()

export function resolveGuestNameFill(
  customer: GuestNameCustomerLike | null | undefined,
  shippingAddress: GuestNameAddressLike | null | undefined
): GuestNameFill | null {
  if (!customer || customer.has_account) {
    return null
  }

  if (clean(customer.first_name) || clean(customer.last_name)) {
    return null
  }

  const firstName = clean(shippingAddress?.first_name)
  const lastName = clean(shippingAddress?.last_name)

  if (!firstName && !lastName) {
    return null
  }

  return { first_name: firstName || null, last_name: lastName || null }
}
