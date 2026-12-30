# 後台訂單列表的「顧客」欄：訪客也顯示姓名

## 一句話

訪客訂單成立後，系統把收件人姓名補進顧客資料，後台訂單列表才會顯示姓名而不是 Email。

## 為什麼需要

後台「顧客」欄是 Medusa 內建的：顧客資料有姓名就顯示姓名，沒有才顯示 Email。會員註冊時填過姓名；訪客結帳只留下 Email，姓名只寫在收件地址，所以以前訪客訂單都顯示 Email。

## 規則

寫在 `apps/backend/src/workflows/customers/lib/guest-customer-name.ts`：

- 只補訪客。會員的姓名是本人填的，不替他改。
- 顧客資料已經有姓或名就不動。同一個 Email 之後再下單、換了收件人，保留第一次的。
- 收件人姓名是空的就不補。

## 程式在哪

| 做什麼 | 檔案 |
|---|---|
| 訂單成立時觸發 | `apps/backend/src/subscribers/order-placed-customer-name.ts` |
| 讀訂單、更新顧客 | `apps/backend/src/workflows/customers/fill-guest-customer-name.ts` |
| 要不要補的判斷 | `apps/backend/src/workflows/customers/lib/guest-customer-name.ts` |

補不成只記一筆警告（只含訂單代號），不影響訂單確認信和其他通知。

## 改不了的

列表固定排成「名 姓」，中文名字看起來是倒的。這是 Medusa 後台內建的排法，要改得動內建後台，升級時容易壞，所以沒有改。
