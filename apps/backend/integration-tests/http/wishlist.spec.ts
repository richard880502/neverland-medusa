import { ProductStatus } from "@medusajs/framework/utils"
import {
  createProductsWorkflow,
  deleteCustomersWorkflow,
  deleteProductsWorkflow,
  updateProductsWorkflow,
} from "@medusajs/medusa/core-flows"

import { NEVERLAND_WISHLIST } from "../../src/modules/neverland-wishlist"
import { WISHLIST_MAX_ITEMS } from "../../src/modules/neverland-wishlist/lib/limits"
import type NeverlandWishlistModuleService from "../../src/modules/neverland-wishlist/service"
import {
  createAdmin,
  httpSuite,
  registerCustomer,
  seedStore,
  waitFor,
  type Headers,
  type StoreFixture,
} from "../helpers/store"

const WISHLIST_URL = "/store/customers/me/wishlist"

type Member = { customerId: string; headers: Headers }

httpSuite(({ api, getContainer }) => {
  let fixture: StoreFixture
  let admin: { userId: string; headers: Headers }
  let memberA: Member
  let memberB: Member

  beforeAll(async () => {
    fixture = await seedStore(getContainer())
    admin = await createAdmin(api, getContainer())
    memberA = await registerCustomer(api, fixture, "wish-a@example.com")
    memberB = await registerCustomer(api, fixture, "wish-b@example.com")
  })

  const wishlistService = () =>
    getContainer().resolve<NeverlandWishlistModuleService>(NEVERLAND_WISHLIST)

  const request = (
    method: "GET" | "POST" | "DELETE",
    url: string,
    headers: Headers,
    data?: unknown
  ) => api.request({ method, url, headers, data, validateStatus: () => true })

  const readIds = async (member: Member): Promise<string[]> =>
    (await api.get(WISHLIST_URL, { headers: member.headers })).data.product_ids

  const add = (member: Member, productId: unknown) =>
    request("POST", WISHLIST_URL, member.headers, { product_id: productId })

  const remove = (member: Member, productId: string) =>
    request("DELETE", `${WISHLIST_URL}/${productId}`, member.headers)

  const setStatus = (productIds: string[], status: ProductStatus) =>
    updateProductsWorkflow(getContainer()).run({
      input: { selector: { id: productIds }, update: { status } },
    })

  // 「我的最愛」頁是用這支前台 API 抓商品的，抓不到的就不會顯示
  const storeCanSee = async (
    member: Member,
    productId: string
  ): Promise<boolean> => {
    const response = await api.get(`/store/products?id[]=${productId}`, {
      headers: member.headers,
    })
    return response.data.products.length === 1
  }

  const createPublishedProducts = async (
    count: number,
    prefix: string
  ): Promise<string[]> => {
    const { result } = await createProductsWorkflow(getContainer()).run({
      input: {
        products: Array.from({ length: count }, (_, i) => ({
          title: `${prefix} ${i}`,
          handle: `${prefix}-${i}`,
          status: ProductStatus.PUBLISHED,
          options: [{ title: "尺寸", values: ["F"] }],
        })),
      },
    })
    return result.map((product) => product.id)
  }

  it("沒登入不能讀、不能加、不能移除", async () => {
    const guest = fixture.storeHeaders

    expect((await request("GET", WISHLIST_URL, guest)).status).toBe(401)
    expect(
      (
        await request("POST", WISHLIST_URL, guest, {
          product_id: fixture.productId,
        })
      ).status
    ).toBe(401)
    expect(
      (await request("DELETE", `${WISHLIST_URL}/${fixture.productId}`, guest))
        .status
    ).toBe(401)
  })

  it("收藏、重複收藏、移除、重複移除", async () => {
    const first = await add(memberA, fixture.productId)
    expect(first.status).toBe(200)
    expect(first.data).toEqual({
      result: "added",
      product_ids: [fixture.productId],
      limit: WISHLIST_MAX_ITEMS,
    })

    // 連按兩次不會變成兩筆
    const second = await add(memberA, fixture.productId)
    expect(second.data.result).toBe("exists")
    expect(second.data.product_ids).toEqual([fixture.productId])
    expect(await readIds(memberA)).toEqual([fixture.productId])

    const removed = await remove(memberA, fixture.productId)
    expect(removed.status).toBe(200)
    expect(removed.data.product_ids).toEqual([])

    // 本來就不在最愛裡也算成功
    expect((await remove(memberA, fixture.productId)).status).toBe(200)
    expect(await readIds(memberA)).toEqual([])
  })

  it("每位會員只看得到、只動得到自己的最愛", async () => {
    await add(memberA, fixture.productId)

    expect(await readIds(memberB)).toEqual([])

    await remove(memberB, fixture.productId)
    expect(await readIds(memberA)).toEqual([fixture.productId])

    await remove(memberA, fixture.productId)
  })

  it("只能收藏上架中的商品", async () => {
    const {
      result: [draft],
    } = await createProductsWorkflow(getContainer()).run({
      input: {
        products: [
          {
            title: "還沒上架的商品",
            handle: "wishlist-draft",
            status: ProductStatus.DRAFT,
            options: [{ title: "尺寸", values: ["M"] }],
            variants: [
              {
                title: "M",
                options: { 尺寸: "M" },
                prices: [{ currency_code: "twd", amount: 500 }],
              },
            ],
          },
        ],
      },
    })

    expect((await add(memberA, draft.id)).status).toBe(404)
    expect((await add(memberA, "prod_does_not_exist")).status).toBe(404)
    expect((await add(memberA, "")).status).toBe(400)
    expect((await add(memberA, 123)).status).toBe(400)
    expect((await add(memberA, "x".repeat(101))).status).toBe(400)
    expect(await readIds(memberA)).toEqual([])
  })

  it("超過 15 件也全部列得出來，最新收藏的排最前面", async () => {
    // 直接寫進資料表：測試環境只有一件真的商品
    for (let i = 0; i < 20; i++) {
      await wishlistService().addProduct(memberA.customerId, `prod_fake_${i}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 20))
    await add(memberA, fixture.productId)

    const ids = await readIds(memberA)
    expect(ids).toHaveLength(21)
    expect(ids[0]).toBe(fixture.productId)
    expect(new Set(ids).size).toBe(21)

    await wishlistService().removeAllForCustomer(memberA.customerId)
    expect(await readIds(memberA)).toEqual([])
  })

  it("收藏後商品下架：紀錄留著但前台抓不到，重新上架就回來", async () => {
    await add(memberA, fixture.productId)
    expect(await storeCanSee(memberA, fixture.productId)).toBe(true)

    await setStatus([fixture.productId], ProductStatus.DRAFT)
    expect(await readIds(memberA)).toEqual([fixture.productId])
    expect(await storeCanSee(memberA, fixture.productId)).toBe(false)
    // 下架後不能再新加入，但原本收藏的人還是可以自己拿掉
    expect((await add(memberB, fixture.productId)).status).toBe(404)

    await setStatus([fixture.productId], ProductStatus.PUBLISHED)
    expect(await readIds(memberA)).toEqual([fixture.productId])
    expect(await storeCanSee(memberA, fixture.productId)).toBe(true)

    await remove(memberA, fixture.productId)
  })

  it("收藏滿了回 limit_reached；有下架的就先清掉騰出名額", async () => {
    const savedIds = await createPublishedProducts(WISHLIST_MAX_ITEMS, "full")
    await wishlistService().createWishlistItems(
      savedIds.map((productId) => ({
        customer_id: memberB.customerId,
        product_id: productId,
      }))
    )

    // 收藏的都還在架上：滿了就是滿了
    const full = await add(memberB, fixture.productId)
    expect(full.status).toBe(200)
    expect(full.data.result).toBe("limit_reached")
    expect(full.data.product_ids).toHaveLength(WISHLIST_MAX_ITEMS)
    expect(full.data.product_ids).not.toContain(fixture.productId)

    // 其中三件下架了：清掉它們，新的這件就放得進去
    const hidden = savedIds.slice(0, 3)
    await setStatus(hidden, ProductStatus.DRAFT)

    const retried = await add(memberB, fixture.productId)
    expect(retried.data.result).toBe("added")
    expect(retried.data.product_ids).toHaveLength(WISHLIST_MAX_ITEMS - 3 + 1)
    expect(retried.data.product_ids).toContain(fixture.productId)
    for (const productId of hidden) {
      expect(retried.data.product_ids).not.toContain(productId)
    }

    await wishlistService().removeAllForCustomer(memberB.customerId)
  })

  it("商品被刪除後，所有會員對它的收藏一起刪掉", async () => {
    const [productId] = await createPublishedProducts(1, "to-delete")
    await add(memberA, productId)
    await add(memberB, productId)
    await add(memberA, fixture.productId)
    expect(await wishlistService().countByProduct(productId)).toBe(2)

    await deleteProductsWorkflow(getContainer()).run({
      input: { ids: [productId] },
    })

    const remaining = await waitFor(
      () => wishlistService().countByProduct(productId),
      (count) => count === 0
    )
    expect(remaining).toBe(0)
    // 別的商品不受影響
    expect(await readIds(memberA)).toEqual([fixture.productId])

    await remove(memberA, fixture.productId)
  })

  it("後台看得到每件商品有幾位會員收藏", async () => {
    const countUrl = `/admin/products/${fixture.productId}/wishlist-count`
    const readCount = async (): Promise<number> =>
      (await api.get(countUrl, { headers: admin.headers })).data.count

    expect(await readCount()).toBe(0)

    await add(memberA, fixture.productId)
    await add(memberB, fixture.productId)
    expect(await readCount()).toBe(2)

    await remove(memberB, fixture.productId)
    expect(await readCount()).toBe(1)

    await remove(memberA, fixture.productId)
  })

  it("會員帳號刪除後，他的最愛紀錄一起刪掉", async () => {
    const leaving = await registerCustomer(
      api,
      fixture,
      "wish-leaving@example.com"
    )
    await add(leaving, fixture.productId)
    expect(await wishlistService().countByProduct(fixture.productId)).toBe(1)

    await deleteCustomersWorkflow(getContainer()).run({
      input: { ids: [leaving.customerId] },
    })

    const remaining = await waitFor(
      () => wishlistService().countByProduct(fixture.productId),
      (count) => count === 0
    )
    expect(remaining).toBe(0)
  })
})
