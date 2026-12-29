// Run: node apps/storefront/scripts/test-merchant-product-type.mjs
import assert from "node:assert/strict"
import { merchantProductType } from "../src/lib/util/merchant-product-type.ts"
import { productKindText } from "../src/lib/util/product-text.ts"

const t = (expected, title, subtitle = null, options = [], values = []) => {
  const product = { title, subtitle, options: [{ values: values.map((value) => ({ value })) }] }
  assert.equal(merchantProductType(productKindText(product, options)), expected, title)
  console.log("ok  ", [title, ...options].join(" / "), "→", expected ?? "不送")
}

t("上衣 > 襯衫", "Rivet Stripe Shirts 條紋卯釘西裝襯衫", null, ["M"])
t("上衣 > 襯衫", "1332 LS SHIRTS寬短版格紋長袖襯衫")
t("上衣 > 長袖上衣", "Knight LS TEE", "騎士插肩長袖上衣")
t("上衣 > 短袖上衣", "Button Stripe TEE", "條紋鈕扣短袖上衣")
t("上衣 > 短袖上衣", "Star Crush TEE 星上人")
t("上衣 > 短袖上衣", "Earphone Tee 耳機短Tee")
t("上衣 > 短袖上衣", "Jersey", "涼感網眼拼接球衣")
t("上衣 > 帽T、大學T", "Rivet Aging Sweatshirt", "背後鉚釘毛邊大學T")
t("上衣 > 帽T、大學T", "NEVERLANDxBLACK96 Black Cat Logo Hoodies 聯名款")
t("上衣", "Cotton Top", "羅紋上衣")
t("褲子 > 長褲", "Rivet Suit Pants", "打摺微喇叭西裝褲")
t("褲子 > 長褲", "《Shao》雙側摺線設計西裝寬褲")
t("褲子 > 牛仔褲", "《Shao》可可色鉚釘彎月牛仔褲")
t("褲子 > 短褲", "《Shao》鉚釘皺摺西裝短褲")
t("外套", "Stitch Denim Jacket", "不對稱水洗牛仔外套")
t("外套", "Zip Jacket", "連帽外套")
t("配件 > 帽子", "SEED CAP", "水洗鉚釘棒球帽")
t("配件 > 帽子", "Lace X Plaid Du-Rag 兩層罩帽")
t("配件 > 包包", "Star Denim Bag", "毛邊星拼布牛仔包")
t("配件 > 包包", "《Shao》光澤大容量馬鞍包")
t("配件 > 戒指", "Lava Ring", "熔岩造型純銀戒指")
t("配件 > 眼鏡", "《Shao》復古方形造型眼鏡", null, ["銀框茶色鏡片"])
t("配件 > 小物", "OK繃熊 滴膠 鑰匙圈")
t("配件 > 小物", "Blue Catttt Pin", "藍色貓咪別針")

const track = ["Motion Track", "連帽外套長褲運動套裝"]
const styles = ["黑套裝", "黑外套", "黑褲"]
t("套裝", ...track, ["S", "黑套裝"], styles)
t("外套", ...track, ["黑外套", "S"], styles)
t("褲子 > 長褲", ...track, ["黑褲", "S"], styles)

t(undefined, "Mystery Item", "限量商品")
