"use client"

import { PlasmicCanvasHost, registerComponent } from "@plasmicapp/host"
import MedusaProductGrid from "../../components/plasmic/MedusaProductGrid"
import ProductListingGrid from "../../components/plasmic/ProductListingGrid"
import {
  AnnouncementBar,
  HeroSection,
  NewArrivalsSection,
  ShopCategoriesCarousel,
  BrandFocusSection,
  FaqAccordion,
  NewsletterSignup,
} from "../../components/plasmic/sections"

registerComponent(MedusaProductGrid, {
  name: "MedusaProductGrid",
  displayName: "Medusa Product Grid",
  importPath: "../../components/plasmic/MedusaProductGrid",
  props: {
    categoryHandle: {
      type: "string",
      defaultValue: "neverland",
      description: "Medusa product category handle to pull products from",
    },
    limit: {
      type: "number",
      defaultValue: 12,
    },
  },
})

registerComponent(ProductListingGrid, {
  name: "ProductListingGrid",
  displayName: "Product Listing Grid",
  importPath: "../../components/plasmic/ProductListingGrid",
  props: {
    categoryHandle: {
      type: "string",
      defaultValue: "",
      description:
        "留空的話正式頁面會自動從網址的分類 handle 抓；只有在 Studio 畫布預覽時才需要手動填",
    },
    limit: { type: "number", defaultValue: 12 },
    heading: { type: "string", defaultValue: "" },
  },
})

registerComponent(AnnouncementBar, {
  name: "AnnouncementBar",
  displayName: "Announcement Bar",
  importPath: "../../components/plasmic/sections",
  props: {
    text: {
      type: "string",
      defaultValue: "全球免運 · 新品陸續上架 · NEVERLAND",
    },
  },
})

registerComponent(HeroSection, {
  name: "HeroSection",
  displayName: "Hero Carousel",
  importPath: "../../components/plasmic/sections",
  props: {
    slides: {
      type: "array",
      defaultValue: [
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
      itemType: {
        type: "object",
        fields: {
          image: { type: "string" },
          href: { type: "string" },
          showButton: { type: "boolean" },
        },
      },
    },
  },
})

registerComponent(NewArrivalsSection, {
  name: "NewArrivalsSection",
  displayName: "New Arrivals",
  importPath: "../../components/plasmic/sections",
  props: {
    heading: { type: "string", defaultValue: "NEW ARRIVALS" },
    viewAllHref: { type: "string", defaultValue: "/store" },
    bannerImage: {
      type: "string",
      defaultValue:
        "https://i0.wp.com/neverland-shop.com/wp-content/uploads/2024/08/1212-scaled.jpg?fit=2560%2C1440&ssl=1",
    },
    bannerHref: { type: "string", defaultValue: "/store" },
    limit: { type: "number", defaultValue: 4 },
  },
})

registerComponent(ShopCategoriesCarousel, {
  name: "ShopCategoriesCarousel",
  displayName: "Shop Categories (carousel)",
  importPath: "../../components/plasmic/sections",
  props: {
    title: { type: "string", defaultValue: "SHOP CATEGORIES" },
    tiles: {
      type: "array",
      defaultValue: [
        {
          image:
            "https://neverland-shop.com/wp-content/uploads/2026/10/Short-Cut-Shirt15-scaled.jpg",
          href: "/categories/top",
          label: "TOPS",
        },
        {
          image:
            "https://neverland-shop.com/wp-content/uploads/2026/05/Neverland-Rivet-Suit-Pants6-scaled.jpg",
          href: "/categories/bottoms",
          label: "BOTTOMS",
        },
        {
          image:
            "https://neverland-shop.com/wp-content/uploads/2025/11/Square-Denim-Jacket08.jpg",
          href: "/categories/outerwears",
          label: "OUTERWEAR",
        },
        {
          image:
            "https://neverland-shop.com/wp-content/uploads/2026/04/Neverland-SEED-CAP5-scaled.jpg",
          href: "/categories/accessory",
          label: "ACCESSORIES",
        },
      ],
      itemType: {
        type: "object",
        fields: {
          image: { type: "string" },
          href: { type: "string" },
          label: { type: "string" },
        },
      },
    },
  },
})

registerComponent(BrandFocusSection, {
  name: "BrandFocusSection",
  displayName: "Brand Focus",
  importPath: "../../components/plasmic/sections",
  props: {
    heading: { type: "string", defaultValue: "BRAND FOCUS" },
    viewAllHref: { type: "string", defaultValue: "/categories/neverland" },
    categoryHandle: { type: "string", defaultValue: "neverland" },
    bannerImage: {
      type: "string",
      defaultValue:
        "https://neverland-shop.com/wp-content/uploads/2026/07/Neverland-Apple-tee-9.jpg",
    },
    bannerHref: { type: "string", defaultValue: "/products/neverland-apple-tee" },
    limit: { type: "number", defaultValue: 4 },
  },
})

registerComponent(FaqAccordion, {
  name: "FaqAccordion",
  displayName: "FAQ Accordion",
  importPath: "../../components/plasmic/sections",
  props: {
    title: { type: "string", defaultValue: "常見問題" },
    items: {
      type: "array",
      defaultValue: [
        { question: "如何查詢訂單？", answer: "登入會員中心即可查看所有訂單狀態與物流進度。" },
        { question: "可以退換貨嗎？", answer: "商品到貨 7 天內可申請退換貨，詳見退貨政策頁面。" },
        { question: "運送需要多久？", answer: "台灣本島約 2-4 個工作天送達。" },
      ],
      itemType: {
        type: "object",
        fields: {
          question: { type: "string" },
          answer: { type: "string" },
        },
      },
    },
  },
})

registerComponent(NewsletterSignup, {
  name: "NewsletterSignup",
  displayName: "Newsletter Signup",
  importPath: "../../components/plasmic/sections",
  props: {
    heading: { type: "string", defaultValue: "加入會員電子報" },
    subtext: { type: "string", defaultValue: "搶先獲得新品上架與獨家優惠資訊" },
  },
})

export default function PlasmicHost() {
  return <PlasmicCanvasHost />
}
