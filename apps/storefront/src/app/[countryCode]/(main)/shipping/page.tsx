import { Metadata } from "next"

import { getStorePolicies } from "@lib/data/store-policies"
import {
  PoliciesUnavailable,
  PolicyPage,
  ShippingSummary,
} from "@modules/policies/templates"

export const dynamic = "force-static"
export const revalidate = 60

export const metadata: Metadata = {
  title: "付款與運送方式",
  description: "運費與出貨時間說明。",
}

export default async function ShippingPage(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params
  const { current, currencyCode } = await getStorePolicies(countryCode)

  return (
    <PolicyPage title="付款與運送方式">
      {current ? (
        <>
          <p>
            寄送至 {countryCode.toUpperCase()} 的訂單，運費與出貨時間如下。
          </p>
          <ShippingSummary policies={current} currencyCode={currencyCode} />
          <p className="text-ui-fg-subtle">
            實際可用的運送方式與最終運費，請於結帳時查看。
          </p>
        </>
      ) : (
        <PoliciesUnavailable />
      )}
      <h2 className="text-large-semi mt-4">運送方式</h2>
      <ul className="list-disc pl-5">
        <li>7-ELEVEN 超商取貨 NT$60</li>
        <li>全家超商取貨 NT$60</li>
        <li>郵局宅配 NT$80</li>
        <li>單筆訂單滿 NT$2,000 免運</li>
      </ul>
      <h2 className="text-large-semi mt-4">付款方式</h2>
      <ul className="list-disc pl-5">
        <li>綠界信用卡</li>
        <li>ATM 轉帳</li>
        <li>超商代碼</li>
        <li>超商條碼</li>
        <li>選擇超商取貨可使用取貨付款（貨到付款）</li>
      </ul>
      <h2 className="text-large-semi mt-4">出貨</h2>
      <ul className="list-disc pl-5">
        <li>現貨商品於付款完成後 1–3 個工作天內出貨</li>
        <li>預購商品依商品頁標示時間出貨</li>
      </ul>
    </PolicyPage>
  )
}
