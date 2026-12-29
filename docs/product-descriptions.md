# 商品描述（含圖片）

前台商品頁「描述」分頁顯示的是 `product.metadata.description_html`。Medusa 內建的 Description 欄位只是純文字框，不能放圖片，所以後台另外加了「商品描述（含圖片）」編輯區塊（`apps/backend/src/admin/widgets/product-description-editor.tsx`，用 TipTap 實作）。

## 圖片連結

- 在編輯器裡點選圖片，再按工具列的「圖片連結」，可以直接選 @neverland.studio_、@shao.taipei，也可以貼網址或輸入 `@IG帳號`。已經有連結的圖片可以按「移除連結」。
- 常用帳號清單和網址規則集中在 `apps/backend/src/admin/lib/description-link-presets.ts`。
- 從舊 WordPress 搬來的描述常是 `<a href="…instagram…"><img></a>`。TipTap 內建的圖片節點沒辦法帶連結，原本打開再存檔會把連結刪掉，所以改用 `LinkedImage`（`apps/backend/src/admin/lib/linked-image.ts`），把連結存在圖片節點上。
- 編輯器用的擴充清單只寫在 `description-editor-extensions.ts` 一個地方，後台和單元測試（`lib/__tests__/description-editor.unit.spec.ts`）共用，避免測試通過、實際編輯器卻不一樣。

## 前台顯示規則

- 前台用 `apps/storefront/src/lib/util/sanitize-html.ts` 過濾描述 HTML，只留下允許的標籤和屬性。
- 連到外部網站的連結一律加上 `target="_blank"` 和 `rel="noopener noreferrer"`，客人點了 IG 以後商店頁還在。是不是外站由 `lib/util/external-link.ts` 判斷：`neverland-shop.com` 和它的子網域都算站內。
- 這條規則在前台顯示時套用，舊描述不用重新存檔就有效。

## 空白與段落間距

說明裡的空白不用靠後台內容控制，前台會整理：

- 換行變成段落或 `<br />` 只在 `lib/util/autop.ts` 做一次。表格和清單標籤之間的換行會拿掉；留著的話瀏覽器會把它們移到表格上方，尺寸表前面就是一大片空白。
- 沒有文字也沒有圖片的段落和標題由 `lib/util/product-html.ts` 的 `dropEmptyBlocks` 拿掉，右欄介紹、描述分頁、短說明共用。短說明整段都是空白時，那一塊不顯示。
- 商品頁外層是 Plasmic，它的樣式是 `white-space: pre-wrap`，會繼承到裡面的內容。直接顯示 HTML 的區塊都要加 `whitespace-normal`，不然標籤之間的換行會各多出一行。
- 改 `autop.ts` 之後執行 `node apps/storefront/scripts/test-autop.mjs`。

## 只給搜尋用的中文名稱

商品名稱只有英文時，在後台商品的「副標題」（Subtitle）填中文，例如「打摺鉚釘寬版長褲」。

- Google 搜尋結果的標題會是「商品名稱＋副標題」，站內搜尋也找得到副標題。
- Google 購物的標題是「商品名稱＋副標題＋規格」，例如「Neverland Pleated Pants 打摺鉚釘寬版長褲 - M」。[Google 的規定](https://support.google.com/merchants/answer/6324415)是標題和商品頁要指同一件商品，不必一字不差，但不要放裝飾符號、多餘空白和客人看不懂的外文，所以開頭的《品牌》換成品牌名稱，選項裡寫「…備註」的括號不送。同一件商品有套裝也有單件時（例如 Motion Track），單件的標題不接寫著「套裝」的副標題，免得看起來像整套只賣單件的價格。
- 商品頁、列表、購物車、訂單和分享連結的預覽都只顯示商品名稱。
- 副標題只寫這件商品是什麼，不要堆關鍵字，也不要寫價格或活動。
- 規則在 `product-text.ts` 的 `productSearchTitle` 和 `productShoppingTitle`。不要用看不見的文字把中文藏在頁面裡，Google 會當成作弊。

## 給 Google 的說明、顏色、圖案、材質

Google 商品清單（`/feeds/google-merchant.xml`）、搜尋結果的頁面說明、結構化資料和 markdown 商品頁，都用 `apps/storefront/src/lib/util/product-text.ts` 整理出來的文字。

首頁不是商品，說明寫在 `apps/storefront/src/lib/util/site.ts` 的 `STORE_DESCRIPTION`，Google 摘要和 LINE、FB 的連結預覽共用。「全部商品」頁的說明寫在 `app/[countryCode]/(main)/store/page.tsx`。賣的品項有變時，兩句都要改。

- 文字來自「商品描述（含圖片）」；那裡沒有文字時才用內建的 Description。短說明不送，因為幾乎都是免運活動。
- 從「洗滌建議」或「提醒事項」開始的內容不送，每件商品都一樣。提到預購、現貨、免運、價格的整行也不送，Google 不收這些內容。
- 要讓 Google 知道顏色、圖案、材質，在「洗滌建議」前面加一行：「顏色：黑、灰｜圖案：格紋｜材質：100% 棉」。客人在商品頁也看得到這一行。
- 顏色和材質最多送三個，圖案只送一種，這是 Google 的上限。
- 商品有「顏色」選項時，每個規格送自己的顏色。有「款式」「樣式」這類選項時，說明裡的顏色對不到規格，所以不送，要送就改用「顏色」選項。
- 不要直接在 Google Merchant Center 改商品，改過的欄位之後不會再跟著網站更新。
- 改規則之後執行 `node apps/storefront/scripts/test-product-text.mjs`。

## 給 Google 的商品類型

Google 商品清單的 `product_type` 用商品名稱和副標題判斷，例如「上衣 > 襯衫」「褲子 > 長褲」。看報表或投廣告時，可以只挑其中一類。

- 對照表在 `apps/storefront/src/lib/util/merchant-product-type.ts`，由上往下比，先符合的先用。新增類型就加一列，再執行 `node apps/storefront/scripts/test-merchant-product-type.mjs`。
- 名稱或副標題要寫清楚是什麼，例如「條紋襯衫」。看不出來時不送。
- 同一件商品有套裝也有單件時（例如 Motion Track），單件規格看選項名稱，「黑褲」算長褲。
- 和後台分類（NL-Top 等）、網站選單無關，改分類不會影響這裡。
- 不送 `google_product_category`：Google 會自己判斷，台灣的購物廣告也只能用 `product_type` 分組（[規定](https://support.google.com/merchants/answer/6324436)）。
