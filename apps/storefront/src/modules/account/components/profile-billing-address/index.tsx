"use client"

import React, { useEffect, useMemo } from "react"
import { useFormState } from "react-dom"

import Input from "@modules/common/components/input"

import { addCustomerAddress, updateCustomerAddress } from "@lib/data/customer"
import TaiwanAddressFields from "@modules/checkout/components/taiwan-address-fields"
import { HttpTypes } from "@medusajs/types"
import AccountInfo from "../account-info"

type MyInformationProps = {
  customer: HttpTypes.StoreCustomer
  regions: HttpTypes.StoreRegion[]
}

const ProfileBillingAddress: React.FC<MyInformationProps> = ({
  customer,
  regions: _regions,
}) => {
  const [successState, setSuccessState] = React.useState(false)

  const billingAddress = customer.addresses?.find(
    (addr) => addr.is_default_billing
  )

  const initialState: Record<string, unknown> = {
    isDefaultBilling: true,
    isDefaultShipping: false,
    error: false,
    success: false,
  }

  if (billingAddress) {
    initialState.addressId = billingAddress.id
  }

  const [state, formAction] = useFormState(
    billingAddress ? updateCustomerAddress : addCustomerAddress,
    initialState
  )

  const clearState = () => {
    setSuccessState(false)
  }

  useEffect(() => {
    setSuccessState(!!state.success)
  }, [state])

  const currentInfo = useMemo(() => {
    if (!billingAddress) {
      return "尚未設定帳單地址"
    }

    return (
      <div className="flex flex-col font-semibold" data-testid="current-info">
        <span>
          {`${billingAddress.last_name ?? ""}${
            billingAddress.first_name ?? ""
          }`}
        </span>
        <span>{billingAddress.phone}</span>
        <span>
          {`${billingAddress.postal_code ?? ""} ${
            billingAddress.province ?? ""
          }${billingAddress.city ?? ""}${
            billingAddress.address_1 ?? ""
          }`.trim()}
        </span>
      </div>
    )
  }, [billingAddress])

  return (
    <form action={formAction} onReset={() => clearState()} className="w-full">
      <input type="hidden" name="addressId" value={billingAddress?.id} />
      <AccountInfo
        label="帳單地址"
        currentInfo={currentInfo}
        isSuccess={successState}
        isError={!!state.error}
        clearState={clearState}
        data-testid="account-billing-address-editor"
      >
        <div className="grid grid-cols-1 gap-y-2">
          <input type="hidden" name="last_name" value="" />
          <Input
            label="姓名"
            name="first_name"
            required
            autoComplete="name"
            defaultValue={
              `${billingAddress?.last_name ?? ""}${
                billingAddress?.first_name ?? ""
              }` || undefined
            }
            data-testid="billing-first-name-input"
          />
          <Input
            label="手機"
            name="phone"
            type="tel"
            required
            autoComplete="tel"
            defaultValue={billingAddress?.phone ?? customer?.phone ?? ""}
            data-testid="billing-phone-input"
          />
          <TaiwanAddressFields
            defaultValues={{
              province: billingAddress?.province,
              city: billingAddress?.city,
              postal_code: billingAddress?.postal_code,
              address_1: billingAddress?.address_1,
            }}
            testIdPrefix="billing"
          />
        </div>
      </AccountInfo>
    </form>
  )
}

export default ProfileBillingAddress
