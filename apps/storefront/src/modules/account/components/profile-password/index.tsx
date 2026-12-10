"use client"

import React from "react"
import { useFormState } from "react-dom"

import { requestPasswordReset } from "@lib/data/customer"
import { HttpTypes } from "@medusajs/types"
import ErrorMessage from "@modules/checkout/components/error-message"
import { SubmitButton } from "@modules/checkout/components/submit-button"

type ProfilePasswordProps = {
  customer: HttpTypes.StoreCustomer
}

/**
 * 變更密碼：Medusa 沒有「輸入舊密碼換新密碼」的 API，
 * 所以寄重設密碼信到會員自己的信箱，沿用忘記密碼的流程。
 */
const ProfilePassword: React.FC<ProfilePasswordProps> = ({ customer }) => {
  const [state, formAction] = useFormState(requestPasswordReset, null)

  return (
    <form
      action={formAction}
      className="w-full"
      data-testid="account-password-editor"
    >
      <input type="hidden" name="email" value={customer.email} />
      <div className="flex items-end justify-between gap-x-4">
        <div className="flex flex-col">
          <span className="uppercase text-ui-fg-base">密碼</span>
          <span className="font-semibold">
            {state?.state === "sent"
              ? `重設密碼信已寄到 ${customer.email}，請在 15 分鐘內點信中的連結設定新密碼。`
              : "為了安全，不顯示密碼。要變更密碼，請寄送重設密碼信到您的信箱。"}
          </span>
        </div>
        {state?.state !== "sent" && (
          <SubmitButton
            variant="secondary"
            className="w-[140px] min-h-[25px] py-1 shrink-0"
            data-testid="send-password-reset-button"
          >
            寄送重設密碼信
          </SubmitButton>
        )}
      </div>
      <ErrorMessage
        error={state?.state === "error" ? state.error : null}
        data-testid="password-reset-error"
      />
    </form>
  )
}

export default ProfilePassword
