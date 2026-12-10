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
      <h2 className="text-large-semi mt-4">四、Cookie 與類似技術</h2>
      <p>
        本網站使用 Cookie 協助完成會員驗證、維持登入狀態及保留購物車。我們也會在瀏覽器儲存已送出購買事件的訂單識別碼，以減少同一筆訂單重複計入。
      </p>
      <p>
        本網站也使用以下分析及廣告工具。這些工具可能設定或讀取 Cookie，或透過像素標籤等技術收集頁面網址、裝置與瀏覽器資訊、瀏覽器識別碼及網站互動事件。資料會依各工具的用途傳送給對應的服務商。
      </p>
      <ul className="list-disc pl-5 space-y-2">
        <li>
          <strong>Google Analytics 4（GA4）</strong>：統計網站流量及使用情形，例如頁面瀏覽、商品瀏覽、加入購物車、開始結帳和訂單成立。
        </li>
        <li>
          <strong>Google Ads</strong>：衡量廣告帶來的購買轉換與成效。依 Google 帳戶及廣告設定，相關資料也可能用於個人化廣告。
        </li>
        <li>
          <strong>Meta Pixel</strong>：將頁面瀏覽、加入購物車、結帳及購買等事件傳送給 Meta，用於衡量 Facebook 和 Instagram 廣告成效及最佳化投放。依廣告及個人設定，相關資料也可能用於再行銷。
        </li>
        <li>
          <strong>Hotjar（Contentsquare）</strong>：分析訪客如何使用頁面，例如點擊、捲動及瀏覽操作。這些互動可用於產生熱圖或操作紀錄，協助改善網站版面與使用體驗。
        </li>
      </ul>
      <p>
        您可透過瀏覽器設定刪除 Cookie、清除網站儲存資料，或限制第三方 Cookie。封鎖維持網站功能所需的 Cookie，可能影響登入或購物車。各服務的資料處理與選項，請參閱{" "}
        <a className="underline" href="https://policies.google.com/technologies/partner-sites?hl=zh-TW">
          Google 資料使用說明
        </a>
        {"、"}
        <a className="underline" href="https://www.facebook.com/privacy/policies/cookies/">
          Meta Cookie 政策
        </a>
        {"、"}
        <a className="underline" href="https://contentsquare.com/privacy-center/">
          Contentsquare 隱私權中心
        </a>
        。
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
