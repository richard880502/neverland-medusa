import type { Config } from "@puckeditor/core"
import { getProductPrice } from "@lib/util/get-product-price"
import { HttpTypes } from "@medusajs/types"
import HeroCarousel, {
  type HeroSlide,
} from "@modules/home/components/hero-carousel"
import { legacyImageUrl } from "@lib/util/legacy-image-url"

// Plain REST fetch (not the shared `sdk` in @lib/config, which wraps every
// request with a server-only locale header read from cookies()) used from
// `resolveData`, which Puck runs both server-side (rendering the live
// homepage) and client-side (live preview while editing) - it has to work
// in both places, so it can't depend on server-only APIs.
const BACKEND_URL =
  process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000"
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || ""
const STORE_HEADERS = { "x-publishable-api-key": PUBLISHABLE_KEY }

type PuckProduct = {
  id: string
  title: string
  handle: string
  thumbnail: string | null
  price: string | null
  originalPrice: string | null
}

async function fetchRegion() {
  try {
    const res = await fetch(`${BACKEND_URL}/store/regions`, {
      headers: STORE_HEADERS,
    })
    return (await res.json()).regions?.[0] ?? null
  } catch {
    return null
  }
}

async function fetchCategoryIdByHandle(handle: string): Promise<string | null> {
  try {
    const res = await fetch(
      `${BACKEND_URL}/store/product-categories?handle=${encodeURIComponent(
        handle
      )}&fields=id`,
      { headers: STORE_HEADERS }
    )
    return (await res.json()).product_categories?.[0]?.id ?? null
  } catch {
    return null
  }
}

function toPuckProduct(product: HttpTypes.StoreProduct): PuckProduct {
  const cheapest = getProductPrice({ product }).cheapestPrice
  return {
    id: product.id!,
    title: product.title!,
    handle: product.handle!,
    thumbnail: product.thumbnail ?? null,
    price: cheapest?.calculated_price ?? null,
    originalPrice: cheapest?.price_type === "sale" ? cheapest.original_price : null,
  }
}

// Shared by every block below that needs a product grid (CategoryRail,
// NewArrivals, BrandFocus) - all run through `resolveData`, see the module
// comment above, so this has to work the same server-side and client-side.
async function fetchProducts(queryString: string): Promise<PuckProduct[]> {
  try {
    const region = await fetchRegion()
    if (!region) {
      return []
    }

    const res = await fetch(
      `${BACKEND_URL}/store/products?region_id=${region.id}&fields=id,title,handle,thumbnail,*variants.calculated_price&${queryString}`,
      { headers: STORE_HEADERS }
    )
    const products = (await res.json()).products as
      | HttpTypes.StoreProduct[]
      | undefined

    return (products ?? []).map(toPuckProduct)
  } catch {
    // Network error during edit-time preview or a cold backend - not fatal,
    // the block just renders empty until the next resolve.
    return []
  }
}

async function fetchCategoryProducts(
  categoryHandle: string,
  limit = 12
): Promise<PuckProduct[]> {
  if (!categoryHandle) {
    return []
  }

  const categoryId = await fetchCategoryIdByHandle(categoryHandle)
  if (!categoryId) {
    return []
  }

  return fetchProducts(`category_id[]=${categoryId}&limit=${limit}`)
}

async function fetchLatestProducts(limit = 4): Promise<PuckProduct[]> {
  return fetchProducts(`order=-created_at&limit=${limit}`)
}

// Matches the product card used elsewhere on the storefront
// (@modules/products/components/product-preview): title + bold price, with
// the original price struck through when the cheapest variant is on sale.
function ProductCard({ product }: { product: PuckProduct }) {
  return (
    <a href={`/tw/products/${product.handle}`} className="group block">
      {product.thumbnail && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={product.thumbnail}
          alt={product.title}
          className="w-full aspect-[29/34] object-cover bg-ui-bg-subtle"
        />
      )}
      <div className="flex flex-col mt-3 gap-y-0.5">
        <span className="text-ink">{product.title}</span>
        <div className="flex items-center gap-x-2">
          {product.originalPrice && (
            <span className="text-ui-fg-muted line-through text-small-regular">
              {product.originalPrice}
            </span>
          )}
          {product.price && (
            <span className="text-ink font-bold">{product.price}</span>
          )}
        </div>
      </div>
    </a>
  )
}

export type HeroProps = {
  slides: HeroSlide[]
}

export type CategoryRailProps = {
  heading: string
  categoryHandle: string
  products?: PuckProduct[]
}

export type HeadingProps = {
  text: string
  align: "left" | "center" | "right"
}

export type SpacerProps = {
  height: number
}

export type NewArrivalsProps = {
  heading: string
  viewAllHref: string
  bannerImage: string
  bannerHref: string
  limit: number
  products?: PuckProduct[]
}

export type CategoryTile = {
  image: string
  href: string
  label: string
}

export type ShopCategoriesProps = {
  title: string
  tiles: CategoryTile[]
}

export type BrandFocusProps = {
  heading: string
  viewAllHref: string
  categoryHandle: string
  bannerImage: string
  bannerHref: string
  limit: number
  products?: PuckProduct[]
}

export type PuckComponents = {
  Hero: HeroProps
  CategoryRail: CategoryRailProps
  NewArrivals: NewArrivalsProps
  ShopCategories: ShopCategoriesProps
  BrandFocus: BrandFocusProps
  Heading: HeadingProps
  Spacer: SpacerProps
}

export const puckConfig: Config<{
  components: PuckComponents
}> = {
  components: {
    Hero: {
      label: "Hero carousel",
      fields: {
        slides: {
          type: "array",
          label: "Slides",
          min: 1,
          getItemSummary: (item) => item.image || "(no image)",
          defaultItemProps: {
            image: "",
            href: "/store",
            showButton: false,
          },
          arrayFields: {
            image: { type: "text", label: "Image URL" },
            href: { type: "text", label: "Link" },
            showButton: {
              type: "radio",
              label: "Show \"Shop Now\" button",
              options: [
                { label: "Yes", value: true },
                { label: "No", value: false },
              ],
            },
          },
        },
      },
      defaultProps: {
        // Mirrors neverland-shop.com's real homepage slider as of 2026-11-05
        // (measured directly against the live site - see HeroCarousel).
        // showButton is false here because this particular slide image
        // already has its own "Shop Now" graphic baked in (and the whole
        // slide is a link regardless) - turn it on for a slide whose image
        // doesn't include its own call-to-action text.
        slides: [
          {
            image:
              "https://staging-media.neverland-shop.com/neverland-products-staging/2323-scaled-01M9ER0XVDDVWY35ZZV2MEA1H3.jpg",
            href: "/store",
            showButton: false,
          },
          {
            image:
              "https://staging-media.neverland-shop.com/neverland-products-staging/Neverland-Summer-New-Arrival-01M9ER0NV5SQZTYP6AQK8Y06MM.jpg",
            href: "/store",
            showButton: false,
          },
        ],
      },
      render: ({ slides }) => <HeroCarousel slides={slides} />,
    },
    CategoryRail: {
      label: "Product category row",
      fields: {
        heading: { type: "text", label: "Heading" },
        categoryHandle: {
          type: "text",
          label: "Category handle (e.g. top, bottoms, outerwears)",
        },
      },
      defaultProps: {
        heading: "TOP",
        categoryHandle: "top",
      },
      // Fetches real product/price data before render, so `render` itself
      // stays a plain, dependency-free function that works identically in
      // the editor's live preview and on the server-rendered homepage - see
      // the module comment above fetchCategoryProducts.
      resolveData: async (data) => ({
        props: {
          ...data.props,
          products: await fetchCategoryProducts(data.props.categoryHandle),
        },
      }),
      render: ({ heading, categoryHandle, products }) => (
        <div className="content-container py-12 small:py-24">
          <div className="flex justify-between mb-8">
            <span className="txt-xlarge">{heading}</span>
            {categoryHandle && (
              <a
                href={`/tw/categories/${categoryHandle}`}
                className="underline text-ui-fg-interactive"
              >
                查看全部
              </a>
            )}
          </div>
          {!products?.length ? (
            <p className="text-ui-fg-subtle text-small-regular">
              {categoryHandle
                ? "此分類目前沒有商品。"
                : "請先設定分類 handle。"}
            </p>
          ) : (
            <ul className="grid grid-cols-2 small:grid-cols-3 gap-x-6 gap-y-24 small:gap-y-36">
              {products.map((product) => (
                <li key={product.id}>
                  <ProductCard product={product} />
                </li>
              ))}
            </ul>
          )}
        </div>
      ),
    },
    NewArrivals: {
      label: "New arrivals (banner + latest products)",
      fields: {
        heading: { type: "text", label: "Heading" },
        viewAllHref: { type: "text", label: '"View all" link' },
        bannerImage: { type: "text", label: "Banner image URL" },
        bannerHref: { type: "text", label: "Banner link" },
        limit: { type: "number", label: "Number of products" },
      },
      defaultProps: {
        // Mirrors neverland-shop.com's real "NEW ARRIVALS" section as of
        // 2026-11-05 (measured directly against the live site - a custom
        // "nl-view-all" link next to an Elementor heading, a boxed 1200px
        // banner, then a 4-up grid of the store's most recently added
        // products).
        heading: "NEW ARRIVALS",
        viewAllHref: "/store",
        bannerImage:
          "https://staging-media.neverland-shop.com/neverland-products-staging/1212-scaled-01M9ER0GXA9NM9KGZ8B1YY0GK8.jpg",
        bannerHref: "/store",
        limit: 4,
      },
      resolveData: async (data) => ({
        props: {
          ...data.props,
          products: await fetchLatestProducts(data.props.limit || 4),
        },
      }),
      render: ({ heading, viewAllHref, bannerImage, bannerHref, products }) => (
        <div className="py-12 small:py-16">
          <div className="content-container flex items-baseline justify-between mb-6">
            <span className="txt-xlarge text-ink">{heading}</span>
            <a
              href={viewAllHref}
              className="underline text-ink text-small-regular underline-offset-4"
            >
              查看全部
            </a>
          </div>
          {bannerImage && (
            <div className="max-w-[1200px] mx-auto mb-8">
              <a href={bannerHref}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={legacyImageUrl(bannerImage)} alt="" className="w-full block" />
              </a>
            </div>
          )}
          {!!products?.length && (
            <div className="content-container">
              <ul className="grid grid-cols-2 small:grid-cols-4 gap-x-6 gap-y-10">
                {products.map((product) => (
                  <li key={product.id}>
                    <ProductCard product={product} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ),
    },
    ShopCategories: {
      label: "Shop categories grid",
      fields: {
        title: { type: "text", label: "Title" },
        tiles: {
          type: "array",
          label: "Category tiles",
          min: 1,
          max: 4,
          getItemSummary: (item) => item.label || "(no label)",
          defaultItemProps: { image: "", href: "/store", label: "" },
          arrayFields: {
            image: { type: "text", label: "Image URL" },
            href: { type: "text", label: "Link" },
            label: { type: "text", label: "Label" },
          },
        },
      },
      defaultProps: {
        // Mirrors neverland-shop.com's real "SHOP CATEGORIES" section as of
        // 2026-11-05 (measured directly against the live site - a custom
        // "nl-categories" block, not an Elementor widget: 4 image tiles in a
        // 4-column grid, each linking to that category).
        title: "SHOP CATEGORIES",
        tiles: [
          {
            image:
              "https://staging-media.neverland-shop.com/neverland-products-staging/Short-Cut-Shirt15-scaled-01M9DBWFMG3W5XFNT4YNV5EKHK.jpg",
            href: "/categories/top",
            label: "TOPS",
          },
          {
            image:
              "https://staging-media.neverland-shop.com/neverland-products-staging/Neverland-Rivet-Suit-Pants6-scaled-01M9ER0TVTPNDGNWMFT571WZ01.jpg",
            href: "/categories/bottoms",
            label: "BOTTOMS",
          },
          {
            image:
              "https://staging-media.neverland-shop.com/neverland-products-staging/Square-Denim-Jacket08-01M9ER0JDPBEHVA1M7WCDNTSB2.jpg",
            href: "/categories/outerwears",
            label: "OUTERWEAR",
          },
          {
            image:
              "https://staging-media.neverland-shop.com/neverland-products-staging/Neverland-SEED-CAP5-scaled-01M9ER0RKAJB620PF3Y3ZW2B4S.jpg",
            href: "/categories/accessory",
            label: "ACCESSORIES",
          },
        ],
      },
      render: ({ title, tiles }) => (
        <div
          className="max-w-[1040px] w-[calc(100%-40px)] mx-auto mb-[90px]"
          style={{ fontFamily: "Arial, sans-serif" }}
        >
          <h2
            className="mb-6 font-bold text-[21px] leading-[1.3] text-[#181818]"
            style={{ letterSpacing: "0.02em" }}
          >
            {title}
          </h2>
          <div className="grid grid-cols-2 small:grid-cols-4 gap-[22px]">
            {tiles.map((tile, i) => (
              <a
                key={i}
                href={tile.href}
                className="group block text-[#191919] no-underline"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={legacyImageUrl(tile.image)}
                  alt=""
                  className="w-full aspect-[4/5] object-cover block transition-opacity duration-[250ms] group-hover:opacity-[0.82]"
                />
                <span
                  className="block pt-[13px] font-semibold text-[13px]"
                  style={{ letterSpacing: "0.04em" }}
                >
                  {tile.label}
                </span>
              </a>
            ))}
          </div>
        </div>
      ),
    },
    BrandFocus: {
      label: "Brand focus (banner + category products)",
      fields: {
        heading: { type: "text", label: "Heading" },
        viewAllHref: { type: "text", label: '"View all" link' },
        categoryHandle: {
          type: "text",
          label: "Category handle (e.g. neverland)",
        },
        bannerImage: { type: "text", label: "Banner image URL" },
        bannerHref: { type: "text", label: "Banner link" },
        limit: { type: "number", label: "Number of products" },
      },
      defaultProps: {
        // Mirrors neverland-shop.com's real "BRAND FOCUS" section as of
        // 2026-11-05 (measured directly against the live site - another
        // custom "nl-focus" block: a tall banner image beside a 2x2 grid of
        // products from the "neverland" category).
        heading: "BRAND FOCUS",
        viewAllHref: "/categories/neverland",
        categoryHandle: "neverland",
        bannerImage:
          "https://staging-media.neverland-shop.com/neverland-products-staging/Neverland-Apple-tee-9-01M9ER0W5Z3WCXTKBSB61A65CV.jpg",
        bannerHref: "/products/neverland-apple-tee",
        limit: 4,
      },
      resolveData: async (data) => ({
        props: {
          ...data.props,
          products: await fetchCategoryProducts(
            data.props.categoryHandle,
            data.props.limit || 4
          ),
        },
      }),
      render: ({
        heading,
        viewAllHref,
        bannerImage,
        bannerHref,
        products,
      }) => (
        <div
          className="max-w-[1040px] w-[calc(100%-40px)] mx-auto my-[60px] small:my-[100px]"
          style={{ fontFamily: "Arial, sans-serif" }}
        >
          <div className="flex items-baseline justify-between gap-5 mb-6">
            <h2
              className="font-bold text-[21px] leading-[1.3] text-[#181818]"
              style={{ letterSpacing: "0.02em" }}
            >
              {heading}
            </h2>
            <a
              href={viewAllHref}
              className="text-[#222] text-[13px] underline underline-offset-4"
            >
              查看全部
            </a>
          </div>
          <div className="grid grid-cols-1 small:grid-cols-[1.12fr_1fr] gap-7 items-start">
            {bannerImage && (
              <a
                href={bannerHref}
                className="group block relative overflow-hidden"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={legacyImageUrl(bannerImage)}
                  alt=""
                  className="block w-full aspect-[4/5] object-cover transition-opacity duration-[250ms] group-hover:opacity-[0.84]"
                />
              </a>
            )}
            <div className="grid grid-cols-2 gap-x-5 gap-y-7">
              {products?.map((product) => (
                <a
                  key={product.id}
                  href={`/tw/products/${product.handle}`}
                  className="group block text-[#202020] text-[13px]"
                >
                  {product.thumbnail && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.thumbnail}
                      alt=""
                      className="w-full aspect-square object-cover block transition-opacity duration-[250ms] group-hover:opacity-[0.84]"
                    />
                  )}
                  <span className="block min-h-[40px] mt-2.5 mb-1">
                    {product.title}
                  </span>
                  <span className="block font-bold">{product.price}</span>
                </a>
              ))}
            </div>
          </div>
        </div>
      ),
    },
    Heading: {
      label: "Heading",
      fields: {
        text: { type: "text", label: "Text" },
        align: {
          type: "select",
          label: "Alignment",
          options: [
            { label: "Left", value: "left" },
            { label: "Center", value: "center" },
            { label: "Right", value: "right" },
          ],
        },
      },
      defaultProps: {
        text: "Section heading",
        align: "left",
      },
      render: ({ text, align }) => (
        <div className={`content-container py-6 text-${align}`}>
          <span className="txt-xlarge">{text}</span>
        </div>
      ),
    },
    Spacer: {
      label: "Spacer",
      fields: {
        height: { type: "number", label: "Height (px)" },
      },
      defaultProps: {
        height: 40,
      },
      render: ({ height }) => <div style={{ height }} />,
    },
  },
}

export const DEFAULT_HOME_DATA = {
  content: [
    {
      type: "Hero" as const,
      props: {
        id: "hero-1",
        slides: [
          {
            image:
              "https://staging-media.neverland-shop.com/neverland-products-staging/2323-scaled-01M9ER0XVDDVWY35ZZV2MEA1H3.jpg",
            href: "/store",
            showButton: false,
          },
          {
            image:
              "https://staging-media.neverland-shop.com/neverland-products-staging/Neverland-Summer-New-Arrival-01M9ER0NV5SQZTYP6AQK8Y06MM.jpg",
            href: "/store",
            showButton: false,
          },
        ],
      },
    },
    {
      type: "NewArrivals" as const,
      props: {
        id: "new-arrivals-1",
        heading: "NEW ARRIVALS",
        viewAllHref: "/store",
        bannerImage:
          "https://staging-media.neverland-shop.com/neverland-products-staging/1212-scaled-01M9ER0GXA9NM9KGZ8B1YY0GK8.jpg",
        bannerHref: "/store",
        limit: 4,
      },
    },
    {
      type: "ShopCategories" as const,
      props: {
        id: "shop-categories-1",
        title: "SHOP CATEGORIES",
        tiles: [
          {
            image:
              "https://staging-media.neverland-shop.com/neverland-products-staging/Short-Cut-Shirt15-scaled-01M9DBWFMG3W5XFNT4YNV5EKHK.jpg",
            href: "/categories/top",
            label: "TOPS",
          },
          {
            image:
              "https://staging-media.neverland-shop.com/neverland-products-staging/Neverland-Rivet-Suit-Pants6-scaled-01M9ER0TVTPNDGNWMFT571WZ01.jpg",
            href: "/categories/bottoms",
            label: "BOTTOMS",
          },
          {
            image:
              "https://staging-media.neverland-shop.com/neverland-products-staging/Square-Denim-Jacket08-01M9ER0JDPBEHVA1M7WCDNTSB2.jpg",
            href: "/categories/outerwears",
            label: "OUTERWEAR",
          },
          {
            image:
              "https://staging-media.neverland-shop.com/neverland-products-staging/Neverland-SEED-CAP5-scaled-01M9ER0RKAJB620PF3Y3ZW2B4S.jpg",
            href: "/categories/accessory",
            label: "ACCESSORIES",
          },
        ],
      },
    },
    {
      type: "BrandFocus" as const,
      props: {
        id: "brand-focus-1",
        heading: "BRAND FOCUS",
        viewAllHref: "/categories/neverland",
        categoryHandle: "neverland",
        bannerImage:
          "https://staging-media.neverland-shop.com/neverland-products-staging/Neverland-Apple-tee-9-01M9ER0W5Z3WCXTKBSB61A65CV.jpg",
        bannerHref: "/products/neverland-apple-tee",
        limit: 4,
      },
    },
  ],
  root: { props: {} },
}
