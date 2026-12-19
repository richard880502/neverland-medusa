import React from "react"

import { HttpTypes } from "@medusajs/types"

type MyInformationProps = {
  customer: HttpTypes.StoreCustomer
}

/** Medusa 不支援會員自行修改 Email（登入帳號），這裡只顯示 */
const ProfileEmail: React.FC<MyInformationProps> = ({ customer }) => {
  return (
    <div
      className="flex flex-col text-base-regular"
      data-testid="account-email-editor"
    >
      <span className="text-ui-fg-subtle">電子郵件</span>
      <span className="font-semibold" data-testid="current-info">
        {customer.email}
      </span>
      <span className="text-small-regular text-ui-fg-subtle mt-1">
        電子郵件是登入帳號，無法在網站上修改；如需變更請聯絡客服。
      </span>
    </div>
  )
}

export default ProfileEmail
