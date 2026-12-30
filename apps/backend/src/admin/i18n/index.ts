import zhTW from "./json/zhTW.json"

/**
 * 補上 Medusa Dashboard 官方繁體中文語系檔缺漏的字串。這個 resources 物件會
 * 跟官方語系檔做 deep merge，所以只放官方沒有的 key，不重複官方已有的翻譯。
 *
 * 對照 2.25.7：官方缺 26 條，全部是單數形式的 `_one`（角色權限 9 條、事件重試
 * 16 條、工作流程 1 條），全部補在這裡。升級 Medusa 時重新比對 en.json 與
 * zhTW.json，官方補上的就從這裡刪掉。
 */
export default {
  zhTW: {
    translation: zhTW,
  },
}
