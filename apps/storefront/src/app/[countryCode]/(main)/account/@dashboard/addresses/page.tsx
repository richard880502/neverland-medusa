import { Metadata } from "next"
import { notFound } from "next/navigation"

import AddressBook from "@modules/account/components/address-book"
import AccountPageHeader from "@modules/account/components/page-header"

import { getRegion } from "@lib/data/regions"
import { retrieveCustomer } from "@lib/data/customer"

export const metadata: Metadata = {
  title: "收件地址 - Neverland",
  description: "檢視您的收件地址",
}

export default async function Addresses(props: {
  params: Promise<{ countryCode: string }>
}) {
  const params = await props.params
  const { countryCode } = params
  const customer = await retrieveCustomer()
  const region = await getRegion(countryCode)

  if (!customer || !region) {
    notFound()
  }

  return (
    <div className="w-full" data-testid="addresses-page-wrapper">
      <AccountPageHeader
        title="收件地址"
        description="檢視並更新您的收件地址，您可以新增多個地址。儲存地址後，結帳時即可直接使用。"
      />
      <AddressBook customer={customer} region={region} />
    </div>
  )
}
