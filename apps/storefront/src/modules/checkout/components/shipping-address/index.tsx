import { isCvsAddress } from "@lib/util/taiwan-address"
import { HttpTypes } from "@medusajs/types"
import { Container } from "@modules/common/components/ui"
import Input from "@modules/common/components/input"
import React, { useMemo, useState } from "react"
import AddressSelect from "../address-select"
import TaiwanAddressFields from "../taiwan-address-fields"

type Prefill = {
  first_name?: string | null
  phone?: string | null
  province?: string | null
  city?: string | null
  postal_code?: string | null
  address_1?: string | null
}

/**
 * 收件資料（比照正式站）：姓名、手機、Email 一律必填；
 * 縣市／鄉鎮市區／地址只有「宅配到府」才需要，選「超商取貨」時隱藏且不送出
 * （正式站的「超商取貨免填住址」行為）。欄位對應 Medusa 的方式見
 * @lib/util/taiwan-address。
 */
const ShippingAddress = ({
  customer,
  cart,
  cvsAvailable,
}: {
  customer: HttpTypes.StoreCustomer | null
  cart: HttpTypes.StoreCart | null
  cvsAvailable: boolean
}) => {
  const existing = cart?.shipping_address
  const [mode, setMode] = useState<"home" | "cvs">(
    cvsAvailable && isCvsAddress(existing) ? "cvs" : "home"
  )
  // 套用已儲存地址時換一個 key，讓非受控欄位重新載入預設值
  const [prefillKey, setPrefillKey] = useState(0)
  const [prefill, setPrefill] = useState<Prefill>({
    first_name: existing?.first_name,
    phone: existing?.phone,
    province: existing?.province,
    city: existing?.city,
    postal_code: existing?.postal_code,
    address_1: existing?.address_1,
  })

  const addressesInRegion = useMemo(
    () => customer?.addresses.filter((a) => a.country_code === "tw"),
    [customer?.addresses]
  )

  const applySaved = (address?: HttpTypes.StoreCartAddress) => {
    if (!address) return
    setPrefill((p) => ({
      ...p,
      first_name: [address.last_name, address.first_name]
        .filter(Boolean)
        .join(""),
      phone: address.phone,
      province: address.province,
      city: address.city,
      postal_code: address.postal_code,
      address_1: address.address_1,
    }))
    setPrefillKey((k) => k + 1)
  }

  return (
    <>
      {customer && (addressesInRegion?.length || 0) > 0 && mode === "home" && (
        <Container className="mb-6 flex flex-col gap-y-4 p-5">
          <p className="text-small-regular">
            {`您好 ${customer.first_name || ""}，要使用您已儲存的地址嗎？`}
          </p>
          <AddressSelect
            addresses={customer.addresses}
            addressInput={
              {
                ...prefill,
                country_code: "tw",
              } as unknown as HttpTypes.StoreCartAddress
            }
            onSelect={applySaved}
          />
        </Container>
      )}

      {cvsAvailable && (
        <div className="mb-6 flex gap-x-6" data-testid="receive-mode">
          {(
            [
              ["home", "宅配到府"],
              ["cvs", "超商取貨（免填住址）"],
            ] as const
          ).map(([value, label]) => (
            <label
              key={value}
              className="flex items-center gap-x-2 cursor-pointer text-base-regular"
            >
              <input
                type="radio"
                name="receive_mode_choice"
                value={value}
                checked={mode === value}
                onChange={() => setMode(value)}
              />
              {label}
            </label>
          ))}
        </div>
      )}
      <input type="hidden" name="receive_mode" value={mode} />

      <div className="grid grid-cols-1 small:grid-cols-2 gap-4" key={prefillKey}>
        <Input
          label={mode === "cvs" ? "收件人姓名" : "姓名"}
          name="shipping_address.first_name"
          autoComplete="name"
          defaultValue={prefill.first_name ?? ""}
          required
          data-testid="shipping-first-name-input"
        />
        <Input
          label="手機"
          name="shipping_address.phone"
          type="tel"
          autoComplete="tel"
          defaultValue={prefill.phone ?? ""}
          required
          pattern="09[0-9]{8}"
          title="請輸入 10 碼手機號碼，例如 0912345678"
          data-testid="shipping-phone-input"
        />
        <input type="hidden" name="shipping_address.last_name" value="" />
        <div className="small:col-span-2">
          <Input
            label="電子郵件地址"
            name="email"
            type="email"
            title="請輸入有效的 Email 地址。"
            autoComplete="email"
            defaultValue={cart?.email || customer?.email || ""}
            required
            data-testid="shipping-email-input"
          />
        </div>
        {mode === "home" ? (
          <>
            <TaiwanAddressFields
              prefix="shipping_address."
              defaultValues={prefill}
              testIdPrefix="shipping"
            />
          </>
        ) : (
          <input type="hidden" name="shipping_address.country_code" value="tw" />
        )}
      </div>
    </>
  )
}

export default ShippingAddress
