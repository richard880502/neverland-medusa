// Run: node apps/storefront/scripts/test-product-text.mjs
import assert from "node:assert/strict"
import {
  productAttribute,
  productSearchText,
  productSearchTitle,
  productShoppingTitle,
} from "../src/lib/util/product-text.ts"

const t = (name, actual, expected) => {
  assert.equal(actual, expected, name)
  console.log("ok  ", name)
}

const html = (description_html, more = {}) => ({
  title: "Apple Tee",
  metadata: { description_html },
  ...more,
})
const text = (...args) => productSearchText(html(...args))
const attr = (line, kind) => productAttribute(html(`<p>${line}</p>`), kind)

t(
  "搜尋標題接上副標題",
  productSearchTitle({ title: "《NEVERLAND 》Pleated Pants ", subtitle: " 打摺鉚釘寬版長褲 " }),
  "《NEVERLAND 》Pleated Pants 打摺鉚釘寬版長褲"
)
t("沒有副標題時只用商品名稱", productSearchTitle({ title: "Apple Tee", subtitle: null }), "Apple Tee")
t("副標題只有空白時不加", productSearchTitle({ title: "Apple Tee", subtitle: "  " }), "Apple Tee")
t(
  "名稱已經有同樣的中文就不重複",
  productSearchTitle({ title: "Cloud Angel Tee 雲朵天使上衣", subtitle: "雲朵天使上衣" }),
  "Cloud Angel Tee 雲朵天使上衣"
)

const shopping = (title, subtitle, options = [], brand = "Neverland") =>
  productShoppingTitle({ title, subtitle }, brand, options)
t(
  "購物標題：品牌、名稱、副標題、規格",
  shopping("《NEVERLAND 》Pleated Pants", "打摺鉚釘寬版長褲", ["M"]),
  "Neverland Pleated Pants 打摺鉚釘寬版長褲 - M"
)
t("購物標題：兩個選項", shopping("《NEVERLAND 》Apple Tee", "蘋果短袖上衣", ["黑色", "M"]), "Neverland Apple Tee 蘋果短袖上衣 - 黑色 / M")
t("購物標題：單一規格不加選項", shopping("《NEVERLAND 》SEED CAP", "水洗鉚釘棒球帽"), "Neverland SEED CAP 水洗鉚釘棒球帽")
t("購物標題：Shao 用自己的品牌", shopping("《Shao》西裝寬褲", null, ["M"], "Shao"), "Shao 西裝寬褲 - M")
t("購物標題：沒有品牌標記就不加品牌", shopping("NEVERLANDxBLACK96 Hoodies 聯名款", null, ["L"]), "NEVERLANDxBLACK96 Hoodies 聯名款 - L")
t(
  "購物標題：給客人的備註不送",
  shopping("《NEVERLAND 》Motion Track", null, ["S", "紅套裝（上下身不同尺寸請留下備註）"]),
  "Neverland Motion Track - S / 紅套裝"
)
const track = (options) =>
  productShoppingTitle(
    {
      title: "《NEVERLAND 》Motion Track",
      subtitle: "連帽外套長褲運動套裝",
      options: [{ values: [{ value: "S" }] }, { values: [{ value: "黑套裝" }, { value: "黑褲" }] }],
    },
    "Neverland",
    options
  )
t("購物標題：套裝規格接套裝副標題", track(["S", "黑套裝"]), "Neverland Motion Track 連帽外套長褲運動套裝 - S / 黑套裝")
t("購物標題：單件規格不叫套裝", track(["黑褲", "S"]), "Neverland Motion Track - 黑褲 / S")
t(
  "購物標題：只賣整套的商品每個尺寸都叫套裝",
  productShoppingTitle(
    { title: "Suit", subtitle: "西裝套裝", options: [{ values: [{ value: "M" }, { value: "L" }] }] },
    "Neverland",
    ["M"]
  ),
  "Suit 西裝套裝 - M"
)
t("購物標題：其他括號保留", shopping("Tee", null, ["黑（短版）"]), "Tee - 黑（短版）")
t("購物標題：多餘空白收成一個", shopping("《NEVERLAND 》 NL Shirt  -  短版襯衫", null, ["S"]), "Neverland NL Shirt - 短版襯衫 - S")
t("購物標題：最多 150 字", Array.from(shopping("長".repeat(200), null)).length, 150)

t("用編輯器的內容，不用 Description", text("<p>星形刺繡</p>", { description: "舊說明" }), "星形刺繡")
t("編輯器只有圖片時用 Description", text('<p><img src="a.jpg"></p>', { description: "純文字說明" }), "純文字說明")
t(
  "不用短說明",
  productSearchText({ title: " Apple Tee ", metadata: { short_description_html: "滿2000免運" } }),
  "Apple Tee"
)
t("完全沒有說明時用商品名稱", productSearchText({ title: " Apple Tee " }), "Apple Tee")
t("洗滌建議之後不送", text("<p>星形刺繡</p><p>♦洗滌建議♦</p><p>冷水手洗</p>"), "星形刺繡")
t("提醒事項之後不送", text("星形刺繡\n♦提醒事項♦\n螢幕會有色差"), "星形刺繡")
t(
  "預購、現貨、免運、價格整行不送",
  text("『預購 2 - 3週』\n星形刺繡\n『現貨商品』\n滿2000免運\nPrice:1380\n寬鬆版型"),
  "星形刺繡 寬鬆版型"
)
t("只是重複商品名稱的那一行不送", text("<p>《Apple Tee》</p><p>星形刺繡</p>"), "星形刺繡")
t("HTML 符號還原", text("<p>黑&nbsp;&amp;&nbsp;灰 &#x2665;</p>"), "黑 & 灰 ♥")
t("表格的格子之間有空白", text("<table><tr><td>S</td><td>57</td></tr><tr><td>M</td><td>60</td></tr></table>"), "S 57 M 60")
t("script 內容不送", text("<script>alert(1)</script><p>星形刺繡</p>"), "星形刺繡")
t("太長時截斷", productSearchText(html("<p>一二三四五六</p>"), 4), "一二三…")
t("剛好放得下時不截斷", productSearchText(html("<p>一二三四</p>"), 4), "一二三四")

const line = "顏色：黑、灰｜圖案：胸前刺繡 Logo｜材質：100% 棉"
t("一行寫三種：顏色", attr(line, "color"), "黑/灰")
t("一行寫三種：圖案", attr(line, "pattern"), "胸前刺繡 Logo")
t("一行寫三種：材質", attr(line, "material"), "棉")
t("材質去掉百分比", attr("面料：棉70% 聚酯纖維30%", "material"), "棉/聚酯纖維")
t("全形百分比", attr("面料：100％Tencel", "material"), "Tencel")
t("英文標籤，同一行還有尺寸", attr("Size：M/L/XL Color : Black/Purple", "color"), "Black/Purple")
t("後面接著別的標籤", attr("Color:Black Size：F", "color"), "Black")
t("行首有符號", attr("-材質：棉", "material"), "棉")
t("最多三種材質", attr("材質：萊賽爾纖維、棉、聚酯纖維、彈性纖維", "material"), "萊賽爾纖維/棉/聚酯纖維")
t("重複的值只留一個", attr("顏色：黑、黑、灰", "color"), "黑/灰")
t("圖案不拆開", attr("圖案：格紋、素面", "pattern"), "格紋、素面")
t("沒寫就沒有", attr("星形刺繡", "color"), undefined)
t("標籤後面是空的", attr("材質：｜圖案：格紋", "material"), undefined)
t("句子裡提到顏色不算", attr("深灰顏色很好搭", "color"), undefined)
t("提醒事項之後的不算", productAttribute(html("<p>♦提醒事項♦</p><p>顏色：以實品為準</p>"), "color"), undefined)
