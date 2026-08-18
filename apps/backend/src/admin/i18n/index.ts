import zhTW from "./json/zhTW.json" with { type: "json" }

/**
 * 補上 Medusa Dashboard 官方繁體中文語系檔（@medusajs/dashboard 2.18.0）
 * 缺漏的字串。這個 resources 物件會跟官方語系檔做 deep merge（見
 * @medusajs/dashboard/dist/app.js 的 `deepMerge(resources, plugin.i18nModule?.resources)`），
 * 所以這裡只需要放缺漏的 key，不會蓋掉官方已經有的翻譯。
 *
 * 已實測過完整比對官方 en.json／zhTW.json：v2.18.0 的 zhTW.json 整體缺
 * 305 個 key（約 12.7%），分散在權限／角色／個人資料／商品選項／價格清單／
 * 訂單／方案／版面／促銷／登入／一般介面／商品等區塊——這是 Medusa 官方
 * 語系檔本身的缺口，不是這個專案的設定問題。這次先補店務人員實際會常用到
 * 的六塊（促銷、訂單、版面/導覽、登入、商品、商品選項，共 92 個 key）；
 * 權限、角色、個人資料、使用者管理這類低頻畫面暫緩，之後有需要再補。
 */
export default {
  zhTW: {
    translation: zhTW,
  },
}