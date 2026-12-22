// 會員各子頁（訂單、個人資料…）在 @login 這一格沒有對應的頁面，由這個檔案頂替。
// 只借用登入頁的畫面，不要連 metadata 一起匯出：Next.js 會讓排在後面的 @login
// 蓋掉 @dashboard 的標題，結果每一頁的分頁標題都變成「我的帳號」。
//
// 頂替時 Next.js 不會給 searchParams，所以自己補一個空的。
import Login from "./page"

export default function LoginFallback() {
  return <Login searchParams={Promise.resolve({})} />
}
