/** 商品說明的圖片連結：常用 IG 帳號，工具列面板上直接點一下就能填入 */
export const DESCRIPTION_LINK_PRESETS = [
  {
    label: "@neverland.studio_",
    url: "https://www.instagram.com/neverland.studio_/",
  },
  {
    label: "@shao.taipei",
    url: "https://www.instagram.com/shao.taipei/",
  },
] as const

const IG_HANDLE_PATTERN = /^@[A-Za-z0-9._]+$/
const DOMAIN_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i

/**
 * 把 staff 隨手輸入的網址轉成可以存進商品說明的完整網址。
 * 回傳 null 代表格式不可信（例如 javascript:alert(1)、含空格的字串），
 * 呼叫端應該擋下來並提示使用者。
 */
export function normalizeLinkUrl(input: string): string | null {
  const value = input.trim()
  if (!value) {
    return null
  }

  // 「@ig帳號」直接補成 IG 個人頁面網址
  if (IG_HANDLE_PATTERN.test(value)) {
    return `https://www.instagram.com/${value.slice(1)}/`
  }

  // 已經是完整網址就原樣使用
  if (/^https?:\/\//i.test(value)) {
    return value
  }

  // 只寫網域（例如 instagram.com/abc）就補上 https://
  if (DOMAIN_PATTERN.test(value)) {
    return `https://${value}`
  }

  return null
}
