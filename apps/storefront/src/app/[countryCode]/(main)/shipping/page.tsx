import { createPageMetadata } from "@lib/util/canonical"

import { PolicyPage } from "@modules/policies/templates"

export const dynamic = "force-static"

export const generateMetadata = createPageMetadata("/shipping", {
  title: "付款與運送方式",
  description:
    "Neverland 的運費、外島運費、出貨時間與付款方式：超商取貨、郵局宅配、信用卡、ATM、超商代碼／條碼、銀行轉帳與取貨付款。",
})

// 內容照舊站（WooCommerce）的實際設定：運送區域「台灣本島」「台灣外島」的運費、
// 免運門檻、BACS 銀行轉帳與等待收款信的出貨說明。舊站沒有這一頁（頁尾連結 /payment/
// 會被導回首頁），所以這裡是依設定重寫，不是搬文字。運費改了要一起改這裡。

const h2 = "text-large-semi mt-4"
const list = "list-disc pl-5 flex flex-col gap-1"

export default function ShippingPage() {
  return (
    <PolicyPage title="付款與運送方式">
      <h2 className={h2}>運送方式與運費</h2>
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-ui-border-base">
            <th className="py-2 pr-4 font-normal text-ui-fg-subtle">運送方式</th>
            <th className="py-2 pr-4 font-normal text-ui-fg-subtle">運費</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-ui-border-base">
            <td className="py-2 pr-4">7-ELEVEN 超商取貨</td>
            <td className="py-2 pr-4">NT$60</td>
          </tr>
          <tr className="border-b border-ui-border-base">
            <td className="py-2 pr-4">全家超商取貨</td>
            <td className="py-2 pr-4">NT$60</td>
          </tr>
          <tr className="border-b border-ui-border-base">
            <td className="py-2 pr-4">郵局宅配（台灣本島）</td>
            <td className="py-2 pr-4">NT$80</td>
          </tr>
          <tr className="border-b border-ui-border-base">
            <td className="py-2 pr-4">郵局宅配（外島）</td>
            <td className="py-2 pr-4">NT$220</td>
          </tr>
        </tbody>
      </table>
      <ul className={list}>
        <li>單筆訂單商品金額滿 NT$2,000，超商取貨與本島郵局宅配免運。</li>
        <li>
          外島（連江、澎湖、金門、綠島、蘭嶼）郵局宅配運費固定
          NT$220，不適用滿額免運。
        </li>
        <li>實際可選的運送方式與運費以結帳頁顯示為準。</li>
      </ul>

      <h2 className={h2}>出貨時間</h2>
      <p>本賣場商品為現貨＋預購：</p>
      <ul className={list}>
        <li>現貨商品：下單後 1–3 天內寄出並通知。</li>
        <li>預購商品：下單後 2–3 週寄出並通知（不含假日及國定假日）。</li>
        <li>同一訂單中若同時有現貨與預購商品，會在商品全數到齊後統一寄出。</li>
        <li>預購商品的訂單未滿 21 天等待期，若想拆單先寄，需自付運費。</li>
        <li>選擇 ATM、超商代碼／條碼或銀行轉帳的訂單，確認收到款項後才會出貨。</li>
      </ul>

      <h2 className={h2}>付款方式</h2>
      <ul className={list}>
        <li>信用卡（綠界科技）</li>
        <li>ATM 轉帳（綠界科技，下單後取得專屬轉帳帳號）</li>
        <li>超商代碼、超商條碼繳費（綠界科技）</li>
        <li>
          銀行轉帳：送出訂單後，訂單完成頁與確認信會附上匯款帳號與應匯金額；
          若沒收到確認信，請先查看垃圾郵件。
        </li>
        <li>取貨付款：選擇 7-ELEVEN 或全家超商取貨時可用，取貨時付款。</li>
      </ul>
      <p>
        ATM、超商代碼／條碼的繳費資訊會顯示在訂單完成頁，並寄到您的信箱。
      </p>

      <h2 className={h2}>聯絡我們</h2>
      <p>
        有任何問題，歡迎私訊官方 Instagram，或來信{" "}
        <a
          href="mailto:neverland1332@gmail.com"
          className="underline underline-offset-2"
        >
          neverland1332@gmail.com
        </a>
        。
      </p>
    </PolicyPage>
  )
}
