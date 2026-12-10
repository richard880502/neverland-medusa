import type { ComponentType } from "react"
import MedusaProductGrid from "../../components/plasmic/MedusaProductGrid"
import ProductListingGrid from "../../components/plasmic/ProductListingGrid"
import SiteHeader from "../../components/plasmic/SiteHeader"
import {
  AnnouncementBar,
  HeroSection,
  NewArrivalsSection,
  ShopCategoriesCarousel,
  BrandFocusSection,
  FaqAccordion,
  NewsletterSignup,
} from "../../components/plasmic/sections"

// 單一註冊表：Studio 畫布（/plasmic-host）跟正式站的 Loader 都讀這一份，
// 新增或修改可調設定只要改這裡。
//
// 這裡刻意不寫 defaultValue 給「樣式類」設定，改用 defaultValueHint：
// 實際預設值寫在元件程式碼裡，Studio 只顯示提示。這樣既有頁面不用重新
// 發布也會套用新的預設樣式。

/* eslint-disable @typescript-eslint/no-explicit-any */
export type PlasmicRegistration = {
  component: ComponentType<any>
  meta: { name: string; displayName: string; importPath: string; props: Record<string, any> }
}

const SECTIONS = "../../components/plasmic/sections"
const INK = "rgba(0, 0, 0, 0.81)"

const num = (displayName: string, hint: number, description?: string) => ({
  type: "number",
  displayName,
  defaultValueHint: hint,
  description,
})
const color = (displayName: string, hint: string) => ({
  type: "color",
  displayName,
  defaultValueHint: hint,
})
const bool = (displayName: string, hint: boolean) => ({
  type: "boolean",
  displayName,
  defaultValueHint: hint,
})
const text = (displayName: string, hint: string) => ({
  type: "string",
  displayName,
  defaultValueHint: hint,
})
const aspect = (hint: string) => ({
  type: "choice",
  displayName: "圖片比例",
  options: ["4/5", "3/4", "1/1", "29/34", "4/3"],
  defaultValueHint: hint,
})

const sectionStyle = (maxWidthHint = 1340) => ({
  textColor: color("文字顏色", INK),
  background: color("背景顏色", "#ffffff"),
  maxWidth: num("內容最大寬度", maxWidthHint, "單位 px；填 0 代表滿版"),
  paddingY: num("上下留白", 56, "單位 px"),
})

const cardStyle = (d: {
  imageAspect?: string
  titleSize?: number
  priceSize?: number
  boldTitle?: boolean
  boldPrice?: boolean
  showTag?: boolean
}) => ({
  imageAspect: aspect(d.imageAspect ?? "4/5"),
  titleSize: num("品名字級", d.titleSize ?? 15),
  priceSize: num("價格字級", d.priceSize ?? 13),
  boldTitle: bool("品名粗體", d.boldTitle ?? false),
  boldPrice: bool("價格粗體", d.boldPrice ?? false),
  showTag: bool("顯示標籤", d.showTag ?? false),
  tagLabel: text("標籤文字", "Latest"),
})

export const PLASMIC_REGISTRY: PlasmicRegistration[] = [
  {
    component: SiteHeader,
    meta: {
      name: "SiteHeader",
      displayName: "Site Header",
      importPath: "../../components/plasmic/SiteHeader",
      props: {
        showAnnouncement: bool("顯示公告列", true),
        announcementText: {
          type: "string",
          displayName: "公告文字",
          defaultValue: "購買 NEVERLAND 商品送吊飾",
        },
        announcementBackground: color("公告列背景", "#000000"),
        announcementTextColor: color("公告列文字顏色", "#ffffff"),
        announcementFontSize: num("公告列字級", 14),
        announcementSpeedSeconds: num("公告跑馬燈秒數", 30, "跑完一輪的秒數，越大越慢"),
        navLinks: {
          type: "array",
          displayName: "選單連結",
          defaultValue: [
            { label: "全部商品", href: "/store" },
            { label: "上衣", href: "/categories/top" },
            { label: "下身", href: "/categories/bottoms" },
            { label: "外套", href: "/categories/outerwears" },
            { label: "配件", href: "/categories/accessory" },
          ],
          itemType: {
            type: "object",
            nameFunc: (item: any) => item?.label,
            fields: { label: { type: "string" }, href: { type: "string" } },
          },
        },
        navFontSize: num("選單字級", 16),
        logoImage: {
          type: "string",
          displayName: "Logo 圖片網址",
          defaultValue:
            "https://staging-media.neverland-shop.com/neverland-products-staging/cropped-Logo-1-01M9ER0Q5HA6GT31Q71TAZTY4Y.jpg",
        },
        logoHeight: num("Logo 高度", 30),
        background: color("頁首背景", "#ffffff"),
        textColor: color("頁首文字顏色", INK),
        showBorder: bool("顯示底線", false),
      },
    },
  },
  {
    component: ProductListingGrid,
    meta: {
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
        limit: { type: "number", displayName: "每頁件數", defaultValue: 20 },
        heading: {
          type: "string",
          defaultValue: "",
          description: "只用在 /store；分類頁會自動顯示分類名稱",
        },
        headingSize: num("標題字級", 48),
        columns: num("桌機欄數", 5),
        gap: num("欄間距", 16),
        textColor: color("文字顏色", INK),
        showCount: bool("顯示件數", true),
        showSort: bool("顯示排序", true),
        ...cardStyle({}),
      },
    },
  },
  {
    component: MedusaProductGrid,
    meta: {
      name: "MedusaProductGrid",
      displayName: "Medusa Product Grid",
      importPath: "../../components/plasmic/MedusaProductGrid",
      props: {
        categoryHandle: {
          type: "string",
          defaultValue: "neverland",
          description: "Medusa product category handle to pull products from",
        },
        limit: { type: "number", defaultValue: 12 },
      },
    },
  },
  {
    component: AnnouncementBar,
    meta: {
      name: "AnnouncementBar",
      displayName: "Announcement Bar",
      importPath: SECTIONS,
      props: {
        text: {
          type: "string",
          defaultValue: "全球免運 · 新品陸續上架 · NEVERLAND",
        },
        background: color("背景顏色", "#000000"),
        textColor: color("文字顏色", "#ffffff"),
        fontSize: num("字級", 14),
        speedSeconds: num("跑馬燈秒數", 30, "跑完一輪的秒數，越大越慢"),
      },
    },
  },
  {
    component: HeroSection,
    meta: {
      name: "HeroSection",
      displayName: "Hero Carousel",
      importPath: SECTIONS,
      props: {
        slides: {
          type: "array",
          defaultValue: [
            {
              image:
                "https://staging-media.neverland-shop.com/neverland-products-staging/2323-scaled-01M9ER0XVDDVWY35ZZV2MEA1H3.jpg",
              href: "/store",
              title: "",
              buttonLabel: "Shop Now",
            },
          ],
          itemType: {
            type: "object",
            fields: {
              image: { type: "string" },
              href: { type: "string" },
              title: { type: "string" },
              buttonLabel: { type: "string" },
              showButton: { type: "boolean" },
            },
          },
        },
        height: num("桌機高度", 560, "單位 px；手機會依寬度自動縮小"),
        maxWidth: num("最大寬度", 0, "單位 px；0 代表滿版"),
        autoplaySeconds: num("自動輪播秒數", 5, "填 0 關閉自動輪播"),
        titleSize: num("標題字級", 34),
        titleColor: color("標題顏色", "#ffffff"),
        buttonBackground: color("按鈕背景", "#111111"),
        buttonTextColor: color("按鈕文字顏色", "#ffffff"),
      },
    },
  },
  {
    component: NewArrivalsSection,
    meta: {
      name: "NewArrivalsSection",
      displayName: "New Arrivals",
      importPath: SECTIONS,
      props: {
        heading: { type: "string", defaultValue: "NEW" },
        headingSize: num("標題字級", 22),
        viewAllLabel: text("查看全部文字", "View All"),
        viewAllHref: { type: "string", defaultValue: "/store" },
        bannerImage: { type: "string", defaultValue: "" },
        bannerHref: { type: "string", defaultValue: "/store" },
        limit: { type: "number", defaultValue: 5 },
        columns: num("桌機欄數", 5),
        ...cardStyle({ showTag: true, boldPrice: true }),
        ...sectionStyle(),
      },
    },
  },
  {
    component: ShopCategoriesCarousel,
    meta: {
      name: "ShopCategoriesCarousel",
      displayName: "Shop Categories (carousel)",
      importPath: SECTIONS,
      props: {
        title: { type: "string", defaultValue: "SHOP CATEGORIES" },
        headingSize: num("標題字級", 20),
        tiles: {
          type: "array",
          defaultValue: [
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
          itemType: {
            type: "object",
            nameFunc: (item: any) => item?.label,
            fields: {
              image: { type: "string" },
              href: { type: "string" },
              label: { type: "string" },
            },
          },
        },
        tileWidth: num("卡片寬度", 236),
        imageAspect: aspect("4/5"),
        ...sectionStyle(),
      },
    },
  },
  {
    component: BrandFocusSection,
    meta: {
      name: "BrandFocusSection",
      displayName: "Brand Focus",
      importPath: SECTIONS,
      props: {
        heading: { type: "string", defaultValue: "BRAND FOCUS : NEVERLAND" },
        headingSize: num("標題字級", 30),
        viewAllLabel: text("右上連結文字", "SHOP NOW"),
        viewAllHref: { type: "string", defaultValue: "/categories/neverland" },
        categoryHandle: { type: "string", defaultValue: "neverland" },
        bannerImage: {
          type: "string",
          defaultValue:
            "https://staging-media.neverland-shop.com/neverland-products-staging/Neverland-Apple-tee-9-01M9ER0W5Z3WCXTKBSB61A65CV.jpg",
        },
        bannerHref: { type: "string", defaultValue: "/products/neverland-apple-tee" },
        bannerButtonLabel: text("大圖按鈕文字", "SHOP NOW →"),
        limit: { type: "number", defaultValue: 4 },
        ...cardStyle({ imageAspect: "1/1", titleSize: 14, priceSize: 14, boldTitle: true }),
        ...sectionStyle(),
      },
    },
  },
  {
    component: FaqAccordion,
    meta: {
      name: "FaqAccordion",
      displayName: "FAQ Accordion",
      importPath: SECTIONS,
      props: {
        title: { type: "string", defaultValue: "常見問題" },
        headingSize: num("標題字級", 30),
        questionSize: num("問題字級", 15),
        items: {
          type: "array",
          defaultValue: [
            { question: "如何查詢訂單？", answer: "登入會員中心即可查看所有訂單狀態與物流進度。" },
            { question: "可以退換貨嗎？", answer: "商品到貨 7 天內可申請退換貨，詳見退貨政策頁面。" },
            { question: "運送需要多久？", answer: "台灣本島約 2-4 個工作天送達。" },
          ],
          itemType: {
            type: "object",
            nameFunc: (item: any) => item?.question,
            fields: { question: { type: "string" }, answer: { type: "string" } },
          },
        },
        ...sectionStyle(0),
      },
    },
  },
  {
    component: NewsletterSignup,
    meta: {
      name: "NewsletterSignup",
      displayName: "Newsletter Signup",
      importPath: SECTIONS,
      props: {
        heading: { type: "string", defaultValue: "加入會員電子報" },
        headingSize: num("標題字級", 22),
        subtext: { type: "string", defaultValue: "搶先獲得新品上架與獨家優惠資訊" },
        placeholder: text("輸入框提示文字", "Email address"),
        ...sectionStyle(0),
      },
    },
  },
]
