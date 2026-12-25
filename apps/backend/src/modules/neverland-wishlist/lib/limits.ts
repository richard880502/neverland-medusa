/**
 * 一位會員最多能收藏幾件商品。
 *
 * 有上限是為了讓「我的最愛」頁一次就能列完、不用分頁，也避免有人用程式
 * 灌資料。前台的說明文字會用到同一個數字（由 API 回傳，不另外寫死）。
 */
export const WISHLIST_MAX_ITEMS = 200

/** 商品被刪除時要清掉所有會員對它的收藏，一次刪這麼多筆，分批刪到沒有為止。 */
export const WISHLIST_DELETE_BATCH_SIZE = 500
