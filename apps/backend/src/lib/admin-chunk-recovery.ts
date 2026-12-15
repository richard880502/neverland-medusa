// 後台畫面的程式是分檔載入的，連線中斷、Cloudflare 回 522、或部署後舊分頁
// 要載入已不存在的舊檔，都會讓某個檔案載入失敗，整頁變成錯誤畫面；這裡重新
// 整理一次讓它重新載入；30 秒內只重整一次，而且 5 分鐘內最多兩次；連線很慢
// 時每次失敗都隔 30 秒以上，只看間隔會一直重整、看不到錯誤，所以再加上次數
// 限制，持續斷線時就照常顯示錯誤。
//
// Medusa 2.24 起後台也內建一段同樣用途的程式，但只看間隔 10 秒、沒有次數上限，
// 連線很慢時會一直重整。這段比它早登記，所以先擋下事件，只照這裡的規則走。
export const ADMIN_CHUNK_RECOVERY_SCRIPT = `
window.addEventListener("vite:preloadError", (event) => {
  event.stopImmediatePropagation()

  const message = String(event.payload?.message ?? event.payload)
  if (!/dynamically imported module|Importing a module script failed|JavaScript MIME type|Unable to preload CSS/i.test(message)) {
    return
  }

  try {
    const key = "neverland-admin-chunk-reload-at"
    const now = Date.now()
    const history = JSON.parse(window.sessionStorage.getItem(key) ?? "[]")
    const recent = history.filter((at) => now - at < 300000)
    if (recent.length >= 2) return
    if (recent.length > 0 && now - recent[recent.length - 1] < 30000) return
    window.sessionStorage.setItem(key, JSON.stringify([...recent, now]))
  } catch {
    return
  }

  event.preventDefault()
  window.location.reload()
})
`

export const adminChunkRecoveryPlugin = () => ({
  name: "neverland-admin-chunk-recovery",
  apply: "build" as const,
  transformIndexHtml: () => [
    {
      tag: "script",
      injectTo: "head-prepend" as const,
      children: ADMIN_CHUNK_RECOVERY_SCRIPT,
    },
  ],
})
