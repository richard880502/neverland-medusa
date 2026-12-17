/**
 * 後台改了商品、價格、庫存後，前台最晚多久看得到（秒）。
 *
 * 伺服器端抓的商店資料都要帶這個到期時間。商品頁、分類頁、商店頁這類靜態頁
 * （force-static／ISR）沒有 cookie，抓到的資料沒設到期就會被永久快取：頁面每
 * 60 秒重新產生，但拿到的還是第一次的舊資料，後台新增規格、改價格或庫存都要
 * 重新部署才會出現。這裡統一 60 秒，跟各頁面的 revalidate = 60 一致。
 *
 * 獨立成一個檔案，是因為瀏覽器端也會用到的 lib/plasmic/medusa-fetch.ts 不能
 * 從 lib/data/cookies.ts（用到 next/headers，只能在伺服器跑）引入。
 */
export const STORE_DATA_REVALIDATE_SECONDS = 60
