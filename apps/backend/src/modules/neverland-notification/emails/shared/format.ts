/** 通知信共用的文字格式。 */

interface PersonName {
  first_name?: string | null
  last_name?: string | null
}

export interface EmailAddress extends PersonName {
  address_1?: string | null
  address_2?: string | null
  city?: string | null
  province?: string | null
  postal_code?: string | null
  phone?: string | null
}

export function formatName(person?: PersonName | null): string {
  return [person?.first_name, person?.last_name].filter(Boolean).join(" ")
}

/**
 * 收件人、地址、電話排成一行。地址照台灣的寫法：郵遞區號、縣市、鄉鎮市區、路名
 * （縣市存在 province，鄉鎮市區存在 city）。超商取貨沒有填地址，只會有收件人和電話。
 */
export function formatAddress(address?: EmailAddress | null): string | null {
  if (!address) {
    return null
  }

  const street = [
    address.province,
    address.city,
    address.address_1,
    address.address_2,
  ]
    .filter(Boolean)
    .join("")
  const line = [address.postal_code, street].filter(Boolean).join(" ")

  return [formatName(address), line, address.phone].filter(Boolean).join(" ・ ")
}

/** 沒有款式的商品，Medusa 會放 "Default variant"，客人不需要看到。 */
export function formatVariant(variant?: string | null): string | null {
  return variant && variant !== "Default variant" ? variant : null
}
