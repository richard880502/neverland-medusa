import { Metadata } from "next"

import { PolicyPage } from "@modules/policies/templates"

export const dynamic = "force-static"
export const revalidate = 60

export const metadata: Metadata = {
  title: "隱私權政策",
  description: "了解 Neverland 如何蒐集、處理及利用您的個人資料。",
}

export default function PrivacyPage() {
  return (
    <PolicyPage title="隱私權政策">
      <p>
        Neverland Shop 由奈文良多有限公司（統一編號 60343390）營運。本政策說明我們如何蒐集、處理及利用您在本網站提供或使用服務時產生的個人資料。
      </p>
      <h2 className="text-large-semi mt-4">一、蒐集的資料與用途</h2>
      <ul className="list-disc pl-5">
        <li>會員與客服：姓名、電子郵件地址、聯絡方式及您提供的訊息，用於會員註冊、身分驗證及回覆您的詢問。</li>
        <li>訂單、付款與配送：收件人姓名、聯絡電話、配送地址或取貨門市，以及訂單、付款與配送紀錄，用於處理交易、配送、退換貨及退款。</li>
        <li>網站運作：連線 IP 位址、存取時間及瀏覽器等技術資訊，用於維護網站、排除故障及保護帳號安全。</li>
      </ul>
      <p>
        您可自行決定是否提供個人資料。若未提供所需資料，我們可能無法為您完成註冊、處理訂單、配送或回覆詢問。
      </p>
      <h2 className="text-large-semi mt-4">二、利用期間、地區與對象</h2>
      <p>
        我們在提供服務所需期間及依法應保存的期間內，透過訂單系統、電子郵件或其他必要方式處理資料。資料會在本公司及受託服務商提供服務所需的地區處理。
      </p>
      <p>
        為處理訂單、付款、配送及通知，我們會在服務所需範圍內，將資料提供給受託的金流、物流、網站維運及通知服務商。線上付款由綠界科技處理，信用卡資料在綠界付款頁輸入。依法應提供資料時，我們也會向有權機關提供必要資料。
      </p>
      <h2 className="text-large-semi mt-4">三、資料保護與對外連結</h2>
      <p>
        我們限制個人資料的存取權限，並依法監督受託服務商處理個人資料。您前往其他網站時，請參閱該網站的隱私權政策。
      </p>
      <h2 className="text-large-semi mt-4">四、Cookie 的使用</h2>
      <p>
        本網站使用 Cookie 協助完成會員驗證、維持登入狀態及保留購物車。您可以透過瀏覽器設定刪除或封鎖 Cookie。封鎖後，登入或購物車等功能可能無法正常使用。
      </p>
      <h2 className="text-large-semi mt-4">五、您的權利與聯絡方式</h2>
      <p>
        您可以依法請求查詢、閱覽、製給複製本、補充或更正個人資料，也可請求停止蒐集、處理或利用，或刪除個人資料。請來信至{" "}
        <a className="underline" href="mailto:neverland1332@gmail.com">
          neverland1332@gmail.com
        </a>
        。我們會在確認身分後處理您的請求。
      </p>
      <h2 className="text-large-semi mt-4">六、政策更新</h2>
      <p>本政策更新時，將公布於本頁。</p>
    </PolicyPage>
  )
}
