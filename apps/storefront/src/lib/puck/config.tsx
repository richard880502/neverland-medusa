"use client"

import { useEffect, useState } from "react"
import type { Config } from "@puckeditor/core"

// Client-safe Store API fetch for use inside Puck blocks, which render in
// the browser. The shared `sdk` in @lib/config can't be used here: it wraps
// every request with a server-only locale header read from cookies().
const BACKEND_URL =
  process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000"
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || ""

type PuckProduct = {
  id: string
  title: string
  handle: string
  thumbnail: string | null
}

function useCategoryProducts(categoryHandle: string) {
  const [products, setProducts] = useState<PuckProduct[]>([])

  useEffect(() => {
    if (!categoryHandle) {
      setProducts([])
      return
    }
    const controller = new AbortController()
    ;(async () => {
      try {
        const categoryRes = await fetch(
          `${BACKEND_URL}/store/product-categories?handle=${encodeURIComponent(
            categoryHandle
          )}&fields=id`,
          {
            headers: { "x-publishable-api-key": PUBLISHABLE_KEY },
            signal: controller.signal,
          }
        )
        const categoryData = await categoryRes.json()
        const categoryId = categoryData.product_categories?.[0]?.id
        if (!categoryId) {
          setProducts([])
          return
        }
        const productsRes = await fetch(
          `${BACKEND_URL}/store/products?category_id[]=${categoryId}&limit=4&fields=id,title,handle,thumbnail`,
          {
            headers: { "x-publishable-api-key": PUBLISHABLE_KEY },
            signal: controller.signal,
          }
        )
        const productsData = await productsRes.json()
        setProducts(productsData.products || [])
      } catch {
        // Aborted or network error during edit-time preview - not fatal.
      }
    })()
    return () => controller.abort()
  }, [categoryHandle])

  return products
}

type HeroProps = {
  title: string
  subtitle: string
  buttonLabel: string
  buttonHref: string
}

type CategoryRailProps = {
  heading: string
  categoryHandle: string
}

type HeadingProps = {
  text: string
  align: "left" | "center" | "right"
}

type SpacerProps = {
  height: number
}

export const puckConfig: Config<{
  components: {
    Hero: HeroProps
    CategoryRail: CategoryRailProps
    Heading: HeadingProps
    Spacer: SpacerProps
  }
}> = {
  components: {
    Hero: {
      label: "Hero",
      fields: {
        title: { type: "text", label: "Title" },
        subtitle: { type: "text", label: "Subtitle" },
        buttonLabel: { type: "text", label: "Button label" },
        buttonHref: { type: "text", label: "Button link" },
      },
      defaultProps: {
        title: "NEVERLAND",
        subtitle: "",
        buttonLabel: "Shop Now",
        buttonHref: "/store",
      },
      render: ({ title, subtitle, buttonLabel, buttonHref }) => (
        <div className="h-[60vh] w-full flex flex-col items-center justify-center gap-6 bg-ink text-center">
          <div className="bg-white px-8 py-4">
            <span className="text-2xl-semi tracking-widest">{title}</span>
          </div>
          {subtitle && <p className="text-white">{subtitle}</p>}
          <a
            href={buttonHref}
            className="contrast-btn border-white text-white hover:bg-white hover:text-ink uppercase tracking-wide"
          >
            {buttonLabel}
          </a>
        </div>
      ),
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
      render: ({ heading, categoryHandle }) => {
        // eslint-disable-next-line react-hooks/rules-of-hooks
        const products = useCategoryProducts(categoryHandle)
        return (
          <div className="content-container py-12">
            <div className="flex justify-between mb-8">
              <span className="txt-xlarge">{heading}</span>
            </div>
            {products.length === 0 ? (
              <p className="text-ui-fg-subtle text-small-regular">
                {categoryHandle
                  ? "No products found for this category handle."
                  : "Set a category handle to preview products."}
              </p>
            ) : (
              <ul className="grid grid-cols-2 small:grid-cols-4 gap-x-6 gap-y-8">
                {products.map((product) => (
                  <li key={product.id}>
                    {product.thumbnail && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={product.thumbnail}
                        alt={product.title}
                        className="w-full aspect-square object-cover"
                      />
                    )}
                    <p className="text-small-regular mt-2">{product.title}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      },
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

export const PUCK_STORAGE_KEY = "neverland-storefront-puck-home"
