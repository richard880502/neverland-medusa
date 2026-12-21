// 前台讀哪一個 Plasmic、信任哪一個 Studio，只在這裡改。說明見 docs/plasmic-components.md。

/** 自架的 Plasmic：Studio 和 Loader API 都在這個網域 */
export const PLASMIC_HOST = "https://plasmic.neverland-shop.com"

/**
 * 前台讀的 Plasmic 專案（自架 Studio 裡的「neverland」）。
 * token 是公開的 Loader 讀取權杖，會出現在瀏覽器裡，不是密鑰。
 */
export const PLASMIC_PROJECT = {
  id: "bKmXyLEXnnQnqvZgGS9h3F",
  token: "e0f4VwCAubXBPrcqYpCa1F0SNWqPeGXGyOG1iaeor1EDn6FaWYNTwjy74SJZPk0UREgxk7WAEyGsHYRwG904g",
}

/** /plasmic-host 只讓這些 Studio 載入畫布；Plasmic 雲端的 Studio 不再信任 */
export const PLASMIC_STUDIO_ORIGINS = [PLASMIC_HOST]

/** 自架 Studio 的靜態檔（畫布用的 studio.js）所在網址 */
export const PLASMIC_STUDIO_STATIC_BASE_URL = `${PLASMIC_HOST}/static`
