// 後台畫面的程式是分檔載入的，連線中斷、Cloudflare 回 522、或部署後舊分頁
// 要載入已不存在的舊檔，都會讓某個檔案載入失敗，整頁變成錯誤畫面；這裡重新
// 整理一次讓它重新載入；同一分頁 30 秒內只重整一次，持續斷線時就照常顯示
// 錯誤，不會無限重整。
export const ADMIN_CHUNK_RECOVERY_SCRIPT = `
window.addEventListener("vite:preloadError", (event) => {
  const message = String(event.payload?.message ?? event.payload)
  if (!/dynamically imported module|Importing a module script failed|JavaScript MIME type|Unable to preload CSS/i.test(message)) {
    return
  }

  try {
    const key = "neverland-admin-chunk-reload-at"
    const now = Date.now()
    const lastReload = Number(window.sessionStorage.getItem(key))
    if (now - lastReload < 30000) return
    window.sessionStorage.setItem(key, String(now))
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
