import Script from "next/script"

import {
  GA4_LEGACY_MEASUREMENT_ID,
  GA4_MEASUREMENT_ID,
  GOOGLE_ADS_ID,
  GTM_ID,
  META_PIXEL_ID,
  TRACKING_HOSTNAMES,
} from "@lib/tracking/config"
import { IS_STAGING } from "@lib/util/site-env"
import PageViewTracker from "./page-view-tracker"

// 不是正式站網域就整段不執行（規則見 TRACKING_HOSTNAMES）。頁面是靜態產生的，
// 伺服器不知道訪客用哪個網域開，所以在瀏覽器判斷。下面兩段程式開頭都放這一行：
// 第一段不執行就沒有 gtag／fbq，事件函式會自己略過；第二段不執行就不下載追蹤碼。
const hostGuard = `if(${JSON.stringify(
  TRACKING_HOSTNAMES
)}.indexOf(location.hostname)<0)return;`

// 先把 dataLayer／gtag／fbq 的佇列建好，之後的事件（包含 React 水合時送的）
// 就算追蹤碼還沒載入也會排隊，載入後照順序處理。純內嵌、不下載任何東西。
// 舊 GA4 的頁面瀏覽由 GTM 送，所以關掉；新 GA4 由這裡送第一次載入的頁面瀏覽。
const bootstrap = `(function(w){
${hostGuard}
w.dataLayer=w.dataLayer||[];
w.gtag=w.gtag||function(){w.dataLayer.push(arguments)};
w.gtag('js',new Date());
w.gtag('config','${GOOGLE_ADS_ID}');
w.gtag('config','${GA4_LEGACY_MEASUREMENT_ID}',{send_page_view:false});
w.gtag('config','${GA4_MEASUREMENT_ID}');
if(!w.fbq){var n=w.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!w._fbq)w._fbq=n;n.push=n;n.loaded=true;n.version='2.0';n.queue=[];}
w.fbq('init','${META_PIXEL_ID}');
w.fbq('track','PageView');
})(window);`

// 追蹤碼本體：GTM（官方載入片語）、gtag.js、Meta Pixel。三個都等頁面可以互動後才下載。
const gtmLoader = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');`

const trackerSources = [
  `https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ADS_ID}`,
  "https://connect.facebook.net/en_US/fbevents.js",
]

const loaders = `(function(w,d){
${hostGuard}
${gtmLoader}
${JSON.stringify(
  trackerSources
)}.forEach(function(src){var s=d.createElement('script');s.async=true;s.src=src;d.head.appendChild(s);});
})(window,document);`

/**
 * 行銷／分析追蹤：GTM、GA4、Google Ads（gtag.js）、Meta Pixel。
 * 只放在商店頁面的 layout（(main)、(checkout)），Plasmic 編輯器、API、feed 不載入。
 * 只有正式站會送：測試站整個不輸出（IS_STAGING），本機和其他網域由 hostGuard 擋掉。
 */
export default function Tracking() {
  // staging 不送任何追蹤：事件函式本身會檢查 gtag／fbq 是否存在，不載入就不會送出。
  if (IS_STAGING) {
    return null
  }
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: bootstrap }} />
      <Script id="tracking-loaders" strategy="afterInteractive">
        {loaders}
      </Script>
      <noscript>
        <iframe
          src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
          height="0"
          width="0"
          style={{ display: "none", visibility: "hidden" }}
        />
      </noscript>
      <PageViewTracker />
    </>
  )
}
