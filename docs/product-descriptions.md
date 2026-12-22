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
