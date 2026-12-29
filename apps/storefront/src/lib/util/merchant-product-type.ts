// 名稱裡的字 → 送給 Google 的商品類型。由上往下比，先符合的先用，所以順序有意義：
// 「牛仔外套」要先比到外套，「連帽外套長褲套裝」要先比到套裝，「帽T」要排在帽子前面。
const PRODUCT_TYPES: [RegExp, string][] = [
  [/套裝/, "套裝"],
  [/外套|夾克/, "外套"],
  [/短褲/, "褲子 > 短褲"],
  [/牛仔褲/, "褲子 > 牛仔褲"],
  [/褲/, "褲子 > 長褲"],
  [/襯衫/, "上衣 > 襯衫"],
  [/帽T|大學T|連帽上衣|hoodie|sweatshirt/i, "上衣 > 帽T、大學T"],
  [/長袖|\bLS\b/, "上衣 > 長袖上衣"],
  [/短袖|短T|T恤|球衣|\btee\b/i, "上衣 > 短袖上衣"],
  [/上衣/, "上衣"],
  [/帽|du-rag/i, "配件 > 帽子"],
  [/(托特|馬鞍|牛仔|斜背|側背|肩背|手提|後背|腰)包/, "配件 > 包包"],
  [/戒指/, "配件 > 戒指"],
  [/眼鏡|墨鏡/, "配件 > 眼鏡"],
  [/鑰匙圈|別針|公仔/, "配件 > 小物"],
]

/** Google 購物的 product_type；name 用 product-text.ts 的 productKindText。看不出來時不送，不要猜。 */
export function merchantProductType(name: string): string | undefined {
  return PRODUCT_TYPES.find(([pattern]) => pattern.test(name))?.[1]
}
