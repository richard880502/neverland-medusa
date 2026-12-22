# Plasmic 版面元件（給版面管理者）

前台的頁首和首頁區塊都是 Plasmic 的「程式元件」：在 Plasmic Studio 點選元件後，右側欄位可以調整。
所有元件和欄位都登記在 `apps/storefront/src/lib/plasmic/registry.ts`，Studio 畫布和正式站讀的是同一份。

改完要在 Plasmic 按「Publish」，前台約 60 秒內更新（見 `docs/storefront-caching.md`）。

## Studio 在哪

- 用自架的 Plasmic：https://plasmic.neverland-shop.com ，用 Google 登入（帳號要先加進白名單），專案叫「neverland」。
- 前台讀哪個網址、哪個專案、信任哪個 Studio，都在 `apps/storefront/src/lib/plasmic/plasmic-config.ts`。
- 第一次打開專案時 Studio 會問要不要信任 `https://neverland-shop.com`，按確認才會載入畫布。
- Plasmic 雲端（studio.plasmic.app）的舊專案只留作備份，改了不會出現在網站上；正式站的 `/plasmic-host` 也不再讓雲端 Studio 載入。
- 自架的架構、容器、備份、從雲端搬過來的方法：見 [plasmic-selfhost.md](./plasmic-selfhost.md)。

## 頁首（Header 元件 → Site Header）

| 想改的東西 | 欄位 |
|---|---|
| 最上面的公告列 | 「顯示公告列」「公告文字」「公告列背景」「公告列文字顏色」「公告列字級」 |
| 選單項目、順序、下拉 | 「選單（含下拉）」：拖曳調整順序，可改文字、網址、子選單 |
| 桌機右側 ACCOUNT／購物車／搜尋的順序 | 「右側項目順序（桌機）」 |
| Logo、背景、文字顏色 | 「Logo 圖片網址」「頁首背景」「頁首文字顏色」，其他頁另有一組 |

規則：

- 選單裡網址是 `/account` 的項目在桌機會被移到右側，和購物車、搜尋一起依「右側項目順序」排列；
  文字沿用選單裡的設定。從選單刪掉它，ACCOUNT 就不顯示。
- 手機版的選單照「選單（含下拉）」的順序。
- 搜尋圖示（桌機和手機都顯示）和手機選單裡的「搜尋」會在原頁面打開浮動搜尋視窗，不換頁；
  行為見 `docs/storefront-search.md`。

## 首頁 banner 和登入頁照片（HomeBanner 元件 → Hero Carousel）

首頁最上面的輪播和登入頁左邊的照片讀**同一份**資料，換一次、按一次 Publish，兩邊一起更新。

在 Studio 打開「HomeBanner」元件（或在首頁雙擊 banner 進去），點 Hero Carousel，右側的 `slides` 每一筆是一張：

| 欄位 | 用途 |
|---|---|
| 照片（橫式） | 首頁 banner，可以直接上傳或貼網址，建議 2000×1125 |
| 登入頁直式照片（選填） | 不填就把橫式照片從中間裁成直式。字或人物靠左右兩邊會被裁掉時再填，建議 1200×1400 |
| href | 點照片要去的頁面，兩邊共用 |

- 元件名稱要維持 `HomeBanner`，登入頁是用這個名字去抓的（`auth-photo/index.tsx`）。抓不到時登入頁會改用一張固定的照片。
- 登入、註冊、忘記密碼、重設密碼、Email 驗證五頁共用這張照片和外框（`auth-shell.tsx`）；表單欄位的樣式集中在
  `auth-field/index.tsx`，給客人看的錯誤訊息和密碼長度集中在 `lib/util/auth-error.ts`。
- 上傳：點照片欄位，把檔案拖進去、貼上圖片，或貼網址都可以。Studio **不會幫忙壓縮**，上傳前先壓到 500 KB 左右（JPG 或 WebP），首頁才不會變慢。
- 上傳的圖片存在自架 Plasmic 的 S3，備份方式見 [plasmic-selfhost.md](./plasmic-selfhost.md)。
- 改壞了要退回：Publish 視窗的 View history 可以還原舊版本，還原後再 Publish 一次。

## 浮動按鈕（FloatingActions）

全站右下角的 Instagram、LINE、購物車、回到頂端按鈕。

- **開關**：把「浮動按鈕」元件放進 Header 元件，每一頁都會出現；從 Header 刪掉就全部消失。
  元件用 portal 畫在頁面最上層，所以在畫布裡要從左側圖層（Outline）點選。
- **Instagram 網址／LINE 網址**：有填才顯示該按鈕，留空就不顯示。
- **顯示購物車**：右上角是購物車件數，點了進購物車頁。
- **顯示回到頂端**：往下捲超過 400px 才出現。
- **可讓訪客收起（✕）**：訪客收起後，同一個分頁瀏覽期間都維持收起，按「＋」可再展開。
- 商品頁的手機版底部有固定的「加入購物車」列，浮動按鈕會自動往上移。

按鈕大小、出現距離等數字集中在 `apps/storefront/src/components/plasmic/FloatingActions.tsx` 開頭。
