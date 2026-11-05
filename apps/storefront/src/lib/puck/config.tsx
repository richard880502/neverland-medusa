import type { Config } from "@puckeditor/core"
import { getProductPrice } from "@lib/util/get-product-price"
import { HttpTypes } from "@medusajs/types"
import HeroCarousel, {
  type HeroSlide,
} from "@modules/home/components/hero-carousel"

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
}

async function fetchCategoryProducts(
  categoryHandle: string
): Promise<PuckProduct[]> {
  if (!categoryHandle) {
    return []
  }

  try {
    const regionRes = await fetch(`${BACKEND_URL}/store/regions`, {
      headers: STORE_HEADERS,
    })
    const region = (await regionRes.json()).regions?.[0]
    if (!region) {
      return []
    }

    const categoryRes = await fetch(
      `${BACKEND_URL}/store/product-categories?handle=${encodeURIComponent(
        categoryHandle
      )}&fields=id`,
      { headers: STORE_HEADERS }
    )
    const categoryId = (await categoryRes.json()).product_categories?.[0]?.id
    if (!categoryId) {
      return []
    }

    const productsRes = await fetch(
      `${BACKEND_URL}/store/products?category_id[]=${categoryId}&region_id=${region.id}&limit=12&fields=id,title,handle,thumbnail,*variants.calculated_price`,
      { headers: STORE_HEADERS }
    )
    const products = (await productsRes.json()).products as
      | HttpTypes.StoreProduct[]
      | undefined

    return (products ?? []).map((product) => ({
      id: product.id!,
      title: product.title!,
      handle: product.handle!,
      thumbnail: product.thumbnail ?? null,
      price: getProductPrice({ product }).cheapestPrice?.calculated_price ?? null,
    }))
  } catch {
    // Network error during edit-time preview or a cold backend - not fatal,
    // the rail just renders empty until the next resolve.
    return []
  }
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

export type PuckComponents = {
  Hero: HeroProps
  CategoryRail: CategoryRailProps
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
              "https://i0.wp.com/neverland-shop.com/wp-content/uploads/2026/11/2323-scaled.jpg?fit=2560%2C1440&ssl=1",
            href: "/store",
            showButton: false,
          },
          {
            image:
              "https://i0.wp.com/neverland-shop.com/wp-content/uploads/2026/03/Neverland-Summer-New-Arrival.jpg?fit=2468%2C1389&ssl=1",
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
                  <a href={`/tw/products/${product.handle}`} className="group">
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
                      {product.price && (
                        <span className="text-ink font-bold">
                          {product.price}
                        </span>
                      )}
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          )}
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

export const HOMEPAGE_CATEGORY_HANDLES = [
  "top",
  "bottoms",
  "outerwears",
  "accessory",
  "others",
]

export const DEFAULT_HOME_DATA = {
  content: [
    {
      type: "Hero" as const,
      props: {
        id: "hero-1",
        slides: [
          {
            image:
              "https://i0.wp.com/neverland-shop.com/wp-content/uploads/2026/11/2323-scaled.jpg?fit=2560%2C1440&ssl=1",
            href: "/store",
            showButton: false,
          },
          {
            image:
              "https://i0.wp.com/neverland-shop.com/wp-content/uploads/2026/03/Neverland-Summer-New-Arrival.jpg?fit=2468%2C1389&ssl=1",
            href: "/store",
            showButton: false,
          },
        ],
      },
    },
    ...HOMEPAGE_CATEGORY_HANDLES.map((handle, i) => ({
      type: "CategoryRail" as const,
      props: {
        id: `rail-${i + 1}`,
        heading: handle.toUpperCase(),
        categoryHandle: handle,
      },
    })),
  ],
  root: { props: {} },
}
