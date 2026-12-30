// 一次性資料修正（2026-12-30，升級 Medusa 2.24.1 → 2.25.7 時用）。
//
// Medusa 2.24.2 起，商品的選項值（尺寸、顏色）依 rank 排序，選項本身（尺寸在顏色前面）
// 也有先後。正式站的舊資料幾乎都沒有 rank，不處理的話升級後 S、M、L 會變成 M、S、L。
// 這支腳本把「升級前客人看到的順序」（下面的 ORDER，2026-12-30 從正式站後台 API 取得）
// 寫成 rank。純英文字母的尺寸一律照 S、M、L、XL 排（原本有兩件是 XL、M、L）。
//
// 怎麼跑（後端容器裡沒有這個檔，從本機送進去；細節見 docs/deploy.md「升級 Medusa 版本」）：
//   docker exec -i <API 容器> sh -c 'cat > rank-option-values.js' < scripts/one-off/rank-option-values.js
//   docker exec <API 容器> npx medusa exec ./rank-option-values.js              # 只列出
//   docker exec -e APPLY=1 <API 容器> npx medusa exec ./rank-option-values.js   # 寫入
// 升級前跑一次（寫選項值的 rank，舊版不看 rank，畫面不變），升級後再跑一次（補選項先後）。
// 可以重複執行；新建立的商品由 Medusa 自己依輸入順序給 rank，不需要這支腳本。
const { updateProductOptionsWorkflow } = require("@medusajs/medusa/core-flows")
const ORDER = {"neverland-bbcall-tee": {"尺寸": ["L", "XL"]}, "neverland-ok繃熊-滴膠-鑰匙圈": {"Default option": ["Default variant"]}, "neverland-1332-logo-fit-ls-tee": {"尺寸": ["S", "M", "L"]}, "neverland-cloud-angel-tee-雲朵天使上衣": {"尺寸": ["L", "XL"]}, "neverland-scar-metal-logo-tee": {"尺寸": ["L", "XL"], "顏色": ["白色"]}, "neverland-lucky-star-tee": {"尺寸": ["L", "XL"]}, "shao丹寧黑色極寬版牛仔褲": {"尺寸": ["S"]}, "shao微喇叭抓皺寬褲": {"尺寸": ["S", "M", "L"]}, "neverland-lego-3m1332-tee": {"尺寸": ["M", "L", "XL"]}, "neverland-department-store-tee": {"尺寸": ["S", "M", "L"]}, "neverland-sign-logo-tee-20": {"尺寸": ["M", "L", "XL"]}, "neverland-star-energy-tee": {"尺寸": ["M", "L"]}, "neverland-1332-ls-shirts寬短版格紋長袖襯衫": {"顏色": ["棗紅"], "尺寸": ["M", "L"]}, "shao可可色鉚釘彎月牛仔褲": {"尺寸": ["S"]}, "shao復古方形造型眼鏡": {"樣式": ["金框透明鏡片", "銀框茶色鏡片"]}, "shao光澤大容量馬鞍包": {"Default option": ["Default variant"]}, "neverland-god-knows-tee": {"尺寸": ["L", "XL"]}, "neverland-hard-to-say-tee": {"尺寸": ["L", "XL"]}, "neverland-star-crush-tee-星上人": {"尺寸": ["M", "L"]}, "neverland-lavaring": {"尺寸": ["9", "10", "11", "12", "13", "14", "15", "16"]}, "neverland25-pay-imaginaire-ls-tee": {"尺寸": ["M", "L"]}, "neverland-family-more-tee": {"尺寸": ["M", "L"]}, "neverland-acceptance-bring-peace-tee": {"尺寸": ["M", "L"]}, "neverland-double-pleats-shirt-胸前雙褶襯衫": {"尺寸": ["M", "L"]}, "neverland-star-denim-bag": {"Default option": ["Default variant"]}, "shao復古水洗彎刀寬鬆牛仔褲": {"尺寸": ["S"]}, "neverland-lace-x-plaid-du-rag-兩層罩帽": {"Default option": ["Default variant"]}, "neverland-3n-1332-logo-tee-20": {"尺寸": ["M", "L", "XL"]}, "neverland-rivet-aging-sweatshirt": {"尺寸": ["S", "M", "L"]}, "neverland-square-denim-jacket": {"尺寸": ["S", "M", "L"]}, "neverlandxblack96-black-cat-logo-hoodies-聯名款": {"尺寸": ["M", "L", "XL"]}, "neverland-plaid-rivet-shirts-鉚釘西裝襯衫": {"尺寸": ["S", "M", "L"]}, "neverland-denim-pant-scarf": {"Default option": ["Default variant"]}, "neverland-star-leather-benine-皮革拼色毛帽": {"顏色": ["紅色", "黑色"]}, "neverland-not-dreaming-ls-tee": {"尺寸": ["S", "M", "L"]}, "neverland-pleated-pants": {"尺寸": ["M", "L", "XL"]}, "neverland-button-stripe-tee": {"尺寸": ["S", "M", "L"]}, "neverland-puzzle-tee": {"尺寸": ["M", "L", "XL"], "顏色": ["黑", "紫"]}, "shao潑墨刷黃彎刀牛仔褲": {"尺寸": ["S", "M", "L"]}, "shao鉚釘皺摺西裝短褲": {"尺寸": ["S", "M", "L"]}, "shao雙側摺線設計西裝寬褲": {"尺寸": ["S", "M", "L"]}, "neverland-tilikum-rabit-toys": {"Default option": ["Default variant"]}, "neverland-twig-tee": {"尺寸": ["L", "XL"]}, "neverland-angel-bear-tee": {"尺寸": ["L", "XL"]}, "neverland-seed-whashed-cap": {"Default option": ["Default variant"]}, "neverland-button-tencel-shirts": {"尺寸": ["S", "M", "L"]}, "neverland-rivet-suit-pants": {"尺寸": ["01", "02", "03"]}, "neverland-seam-denim-bag": {"Default option": ["Default variant"]}, "neverland-rivet-stripe-shirts-條紋卯釘西裝襯衫": {"尺寸": ["S", "M", "L"]}, "neverland-earphone-tee-耳機短tee": {"尺寸": ["S", "M", "L"], "顏色": ["橘", "黑"]}, "neverland-jersey": {"尺寸": ["S", "M", "L"]}, "neverland-apple-tee": {"尺寸": ["M", "L", "XL"], "顏色": ["灰色", "黑色"]}, "neverland-blue-catttt-pin": {"Default option": ["Default variant"], "Size": ["F"]}, "neverland-star-button-ls-tee": {"Size": ["S", "M", "L"], "顏色": ["綠", "棕"]}, "neverland-knight-ls-tee": {"尺寸": ["S", "M", "L"], "顏色": ["海軍藍", "紅"]}, "neverland-nl-short-cut-shirt-短版圓弧格子襯衫": {"尺寸": ["S", "M", "L"], "顏色": ["紫紅", "咖"]}, "neverland-stitch-denim-jacket": {"尺寸": ["S", "M", "L"]}, "neverland-motion-track": {"尺寸": ["S", "M", "L"], "款式": ["紅套裝（上下身不同尺寸請留下備註）", "黑套裝（上下身不同尺寸請留下備註）", "紅外套", "黑外套", "黑褲", "紅褲"]}, "neverland-double-side-tote-bag-雙面水洗丹寧托特包": {"Default option": ["Default variant"]}, "lace-x-linen-du-rag": {"Size": ["F"]}}
module.exports.default = async function rankOptionValues({ container }) {
  const apply = process.env.APPLY === "1"
  const query = container.resolve("query")
  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "handle", "options.id", "options.title", "options.values.value", "options.values.rank"],
  })
  const done = new Set()
  let wrote = 0, same = 0, skipped = 0, unknown = 0
  for (const product of products) {
    // 演練用：HALF=1 只處理一半的商品，用來比較有寫和沒寫的差別
    if (process.env.HALF === "1" && product.handle.length % 2) continue
    for (const option of product.options ?? []) {
      const values = option.values ?? []
      if (values.length < 2 || done.has(option.id)) continue
      done.add(option.id)
      const want = ORDER[product.handle]?.[option.title]
      if (!want) { unknown++; console.log("[rank] 沒有對照，略過", product.handle, option.title); continue }
      const have = values.map((v) => v.value)
      if (have.length !== want.length || have.some((v) => !want.includes(v))) {
        skipped++; console.log("[rank] 選項值和對照不同，略過", product.handle, option.title, JSON.stringify(have)); continue
      }
      const ranks = Object.fromEntries(want.map((value, index) => [value, index]))
      if (values.every((v) => v.rank === ranks[v.value])) { same++; continue }
      console.log(`[rank] ${apply ? "寫入" : "預計"}`, product.handle, option.title, JSON.stringify(want))
      if (apply) {
        await updateProductOptionsWorkflow(container).run({ input: { selector: { id: option.id }, update: { ranks } } })
        wrote++
      }
    }
  }
  // 2.24.2 起才有「商品的選項先後」（例如尺寸在顏色前面）；舊版沒有這個欄位，升級後再跑一次才會處理。
  const [major, minor, patch] = require("@medusajs/medusa/package.json").version.split(".").map(Number)
  let reordered = 0
  if (major > 2 || minor > 24 || (minor === 24 && patch >= 2)) {
    const productService = container.resolve("product")
    for (const product of products) {
      const options = product.options ?? []
      const titles = Object.keys(ORDER[product.handle] ?? {})
      if (options.length < 2 || (process.env.HALF === "1" && product.handle.length % 2)) continue
      // 對照裡沒有的選項（只有一個值的）排在後面，維持原本的相對順序
      const position = (option) => { const i = titles.indexOf(option.title); return i === -1 ? titles.length : i }
      const wanted = [...options].sort((x, y) => position(x) - position(y)).map((option) => option.id)
      if (wanted.every((id, index) => id === options[index].id)) continue
      console.log(`[rank] ${apply ? "寫入" : "預計"} 選項先後`, product.handle, JSON.stringify(titles))
      if (apply) { await productService.updateProducts(product.id, { option_ids: wanted }); reordered++ }
    }
  }
  console.log(`[rank] 完成：寫入 ${wrote}、已經正確 ${same}、值不同略過 ${skipped}、沒有對照 ${unknown}、選項先後 ${reordered}、模式 ${apply ? "寫入" : "只列出"}`)
}
