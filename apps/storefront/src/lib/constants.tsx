import { CreditCard } from "@medusajs/icons"
import Bancontact from "@modules/common/icons/bancontact"
import Ideal from "@modules/common/icons/ideal"
import PayPal from "@modules/common/icons/paypal"
import React from "react"

/* Map of payment provider_id to their title and icon. Add in any payment providers you want to use. */
export const paymentInfoMap: Record<
  string,
  { title: string; icon: React.JSX.Element }
> = {
  pp_stripe_stripe: {
    title: "Credit card",
    icon: <CreditCard />,
  },
  "pp_stripe-ideal_stripe": {
    title: "iDeal",
    icon: <Ideal />,
  },
  "pp_stripe-bancontact_stripe": {
    title: "Bancontact",
    icon: <Bancontact />,
  },
  pp_paypal_paypal: {
    title: "PayPal",
    icon: <PayPal />,
  },
  pp_system_default: {
    title: "測試付款",
    icon: <CreditCard />,
  },
  // Add more payment providers here
}

/*
 * Medusa Payments registers one provider per payment account, with the ID
 * `pp_medusa-payments_{account}`, where `{account}` is the Medusa Cloud payment account ID.
 */
const MEDUSA_PAYMENTS_PREFIX = "pp_medusa-payments_"

const medusaPaymentsInfo = {
  title: "Credit card",
  icon: <CreditCard />,
}

/*
 * Adyen registers its provider with the ID `pp_adyen_{id}`, where `{id}` is the ID set in
 * `medusa-config.ts`. Its Drop-in offers cards, Apple Pay, and Google Pay.
 */
const ADYEN_PREFIX = "pp_adyen_"

const adyenInfo = {
  title: "Card, Apple Pay, or Google Pay",
  icon: <CreditCard />,
}

/*
 * ECPay (綠界) is one Medusa provider with several ChoosePayment methods. In the
 * checkout UI each method is its own option, identified as `pp_ecpay_ecpay:<method>`.
 * Titles, descriptions and order follow the production checkout.
 */
export const ECPAY_PROVIDER_ID = "pp_ecpay_ecpay"
export const COD_PROVIDER_ID = "pp_cod_cod"
export const BANK_TRANSFER_PROVIDER_ID = "pp_bank-transfer_bank-transfer"

export type EcpayChoosePayment = "Credit" | "ATM" | "CVS" | "BARCODE"

export const ECPAY_METHOD_INFO: Record<
  EcpayChoosePayment,
  { title: string; description: string; order: number }
> = {
  Credit: {
    title: "綠界信用卡",
    description: "使用信用卡付款",
    order: 10,
  },
  BARCODE: {
    title: "綠界超商條碼",
    description: "取得繳費條碼後，請於期限內至便利商店繳費。",
    order: 20,
  },
  CVS: {
    title: "綠界超商代碼",
    description: "取得繳費代碼後，請於期限內至便利商店臨櫃繳費。",
    order: 25,
  },
  ATM: {
    title: "綠界 ATM 櫃員機",
    description: "取得虛擬帳號後，請於期限內完成轉帳。",
    order: 40,
  },
}

export const COD_INFO = {
  title: "貨到付款",
  description: "僅適用超商取貨，取貨時於店內付款。",
}

export const BANK_TRANSFER_INFO = {
  title: "銀行轉帳",
  // 後端還沒回傳匯款說明（或連不上）時結帳頁顯示的備援文字
  description: "下單後請依訂單頁與信件上的匯款資訊轉帳，我們確認收到款項後才會出貨。",
}

export const ecpayOptionId = (method: string) =>
  `${ECPAY_PROVIDER_ID}:${method}`

/** Splits a checkout option id into the Medusa provider id and ECPay method. */
export const parsePaymentOption = (optionId?: string | null) => {
  const [providerId = "", method] = (optionId ?? "").split(":")
  return { providerId, ecpayMethod: method as EcpayChoosePayment | undefined }
}

export const isEcpay = (providerId?: string | null) =>
  !!providerId?.startsWith(ECPAY_PROVIDER_ID)

export const isCod = (providerId?: string | null) =>
  !!providerId?.startsWith(COD_PROVIDER_ID)

export const isBankTransfer = (providerId?: string | null) =>
  !!providerId?.startsWith(BANK_TRANSFER_PROVIDER_ID)

export const getPaymentInfo = (providerId?: string) => {
  if (!providerId) {
    return undefined
  }

  if (isEcpay(providerId)) {
    const { ecpayMethod } = parsePaymentOption(providerId)
    return {
      title: ecpayMethod
        ? ECPAY_METHOD_INFO[ecpayMethod]?.title ?? "綠界付款"
        : "綠界付款",
      icon: <CreditCard />,
    }
  }

  if (isCod(providerId)) {
    return { title: COD_INFO.title, icon: <CreditCard /> }
  }

  if (isBankTransfer(providerId)) {
    return { title: BANK_TRANSFER_INFO.title, icon: <CreditCard /> }
  }

  if (isMedusaPayments(providerId)) {
    return medusaPaymentsInfo
  }

  if (isAdyen(providerId)) {
    return adyenInfo
  }

  return paymentInfoMap[providerId]
}

export const isAdyen = (providerId?: string) => {
  return !!providerId?.startsWith(ADYEN_PREFIX)
}

export const isMedusaPayments = (providerId?: string) => {
  return !!providerId?.startsWith(MEDUSA_PAYMENTS_PREFIX)
}

// Medusa Payments returns the Stripe account that holds the payment, which Stripe.js has to be initialized with.
// It isn't derived from the provider ID, as non-production environments take payments with a sandbox account.
export const getMedusaPaymentsAccount = (paymentSession?: {
  provider_id: string
  data?: Record<string, unknown>
}) => {
  const account = paymentSession?.data?.stripe_account
  return isMedusaPayments(paymentSession?.provider_id) &&
    typeof account === "string"
    ? account
    : undefined
}

// This only checks if it is native stripe or medusa payments for card payments, it ignores the other stripe-based providers
export const isStripeLike = (providerId?: string) => {
  return providerId?.startsWith("pp_stripe_") || isMedusaPayments(providerId)
}

export const isPaypal = (providerId?: string) => {
  return providerId?.startsWith("pp_paypal")
}
export const isManual = (providerId?: string) => {
  return providerId?.startsWith("pp_system_default")
}

// Add currencies that don't need to be divided by 100
export const noDivisionCurrencies = [
  "krw",
  "jpy",
  "vnd",
  "clp",
  "pyg",
  "xaf",
  "xof",
  "bif",
  "djf",
  "gnf",
  "kmf",
  "mga",
  "rwf",
  "xpf",
  "htg",
  "vuv",
  "xag",
  "xdr",
  "xau",
]
