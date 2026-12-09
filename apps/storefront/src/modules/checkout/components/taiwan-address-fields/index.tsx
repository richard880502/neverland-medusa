"use client"

import {
  TAIWAN_CITIES,
  districtsOf,
  postalCodeOf,
} from "@lib/util/taiwan-address"
import Input from "@modules/common/components/input"
import NativeSelect from "@modules/common/components/native-select"
import { useState } from "react"

type Props = {
  /** 欄位 name 前綴，例如 "shipping_address."；地址簿表單用空字串 */
  prefix?: string
  defaultValues?: {
    province?: string | null
    city?: string | null
    postal_code?: string | null
    address_1?: string | null
  }
  required?: boolean
  testIdPrefix?: string
}

/**
 * 台灣地址欄位：縣市 → 鄉鎮市區 → 郵遞區號（自動）→ 地址。
 * 欄位對應 Medusa 地址模型見 @lib/util/taiwan-address。
 * 國家固定為 tw，以 hidden input 送出，不顯示選單。
 */
export default function TaiwanAddressFields({
  prefix = "",
  defaultValues,
  required = true,
  testIdPrefix = "address",
}: Props) {
  const [province, setProvince] = useState(defaultValues?.province ?? "")
  const [city, setCity] = useState(defaultValues?.city ?? "")

  const postal =
    (province && city ? postalCodeOf(province, city) : "") ||
    defaultValues?.postal_code ||
    ""

  return (
    <>
      <input type="hidden" name={`${prefix}country_code`} value="tw" />
      <NativeSelect
        name={`${prefix}province`}
        placeholder="縣市"
        value={province}
        required={required}
        autoComplete="address-level1"
        onChange={(e) => {
          setProvince(e.target.value)
          setCity("")
        }}
        data-testid={`${testIdPrefix}-province-select`}
      >
        {TAIWAN_CITIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </NativeSelect>
      <NativeSelect
        name={`${prefix}city`}
        placeholder="鄉鎮市區"
        value={city}
        required={required}
        disabled={!province}
        autoComplete="address-level2"
        onChange={(e) => setCity(e.target.value)}
        data-testid={`${testIdPrefix}-city-select`}
      >
        {districtsOf(province).map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </NativeSelect>
      <Input
        label="郵遞區號"
        name={`${prefix}postal_code`}
        value={postal}
        readOnly
        required={required}
        autoComplete="postal-code"
        data-testid={`${testIdPrefix}-postal-code-input`}
      />
      <Input
        label="地址（門牌號碼與街道名稱）"
        name={`${prefix}address_1`}
        defaultValue={defaultValues?.address_1 ?? ""}
        required={required}
        autoComplete="address-line1"
        data-testid={`${testIdPrefix}-address-input`}
      />
    </>
  )
}
