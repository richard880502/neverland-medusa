import React from "react"

import AccountNav from "../components/account-nav"
import { HttpTypes } from "@medusajs/types"

interface AccountLayoutProps {
  customer: HttpTypes.StoreCustomer | null
  children: React.ReactNode
}

const AccountLayout: React.FC<AccountLayoutProps> = ({
  customer,
  children,
}) => {
  // 未登入：登入／註冊表單自己置中（1040px），不留左側選單欄
  if (!customer) {
    return (
      <div className="flex-1 bg-white" data-testid="account-page">
        {children}
      </div>
    )
  }

  return (
    <div className="flex-1 small:py-6" data-testid="account-page">
      <div className="flex-1 content-container h-full max-w-6xl mx-auto bg-white flex flex-col">
        <div className="grid grid-cols-1 small:grid-cols-[220px_1fr] small:gap-x-12 py-8">
          <div>
            <AccountNav customer={customer} />
          </div>
          <div className="flex-1 min-w-0">{children}</div>
        </div>
      </div>
    </div>
  )
}

export default AccountLayout
