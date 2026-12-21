import Script from "next/script"

import {
  GA4_LEGACY_MEASUREMENT_ID,
  GA4_MEASUREMENT_ID,
  GOOGLE_ADS_ID,
  GTM_ID,
  META_PIXEL_ID,
} from "@lib/tracking/config"
import { IS_STAGING } from "@lib/util/site-env"
import PageViewTracker from "./page-view-tracker"

// 先把 dataLayer／gtag／fbq 的佇列建好，之後的事件（包含 React 水合時送的）
// 就算追蹤碼還沒載入也會排隊，載入後照順序處理。純內嵌、不下載任何東西。
// 舊 GA4 的頁面瀏覽由 GTM 送，所以關掉；新 GA4 由這裡送第一次載入的頁面瀏覽。
const bootstrap = `(function(w){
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

// Google Tag Manager 官方載入片語
const gtmLoader = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');`

/**
 * 行銷／分析追蹤：GTM、GA4、Google Ads（gtag.js）、Meta Pixel。
 * 只放在商店頁面的 layout（(main)、(checkout)），Plasmic 編輯器、API、feed 不載入。
 */
export default function Tracking() {
  // staging 不送任何追蹤：事件函式本身會檢查 gtag／fbq 是否存在，不載入就不會送出。
  if (IS_STAGING) {
    return null
  }
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: bootstrap }} />
      <Script id="gtm-loader" strategy="afterInteractive">
        {gtmLoader}
      </Script>
      <Script
        id="gtag-loader"
        strategy="afterInteractive"
        src={`https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ADS_ID}`}
      />
      <Script
        id="fbevents-loader"
        strategy="afterInteractive"
        src="https://connect.facebook.net/en_US/fbevents.js"
      />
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
