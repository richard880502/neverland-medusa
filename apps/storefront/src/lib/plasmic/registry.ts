import type { ComponentType } from "react"
import MedusaProductGrid from "../../components/plasmic/MedusaProductGrid"
import ProductListingGrid from "../../components/plasmic/ProductListingGrid"
import SiteHeader, { DEFAULT_MENU } from "../../components/plasmic/SiteHeader"
import FloatingActions from "../../components/plasmic/FloatingActions"
import {
  ProductBuyBoxBlock,
  ProductGalleryBlock,
  ProductIntroBlock,
  ProductMetaBlock,
  ProductPageData,
  ProductTabsBlock,
  ProductTitlePriceBlock,
} from "../../components/plasmic/product/ProductBlocks"
import RelatedProductsBlock from "../../components/plasmic/product/RelatedProductsBlock"
import ProductPageLayout from "../../components/plasmic/product/ProductPageLayout"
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
const PRODUCT_BLOCKS = "../../components/plasmic/product/ProductBlocks"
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

const sectionStyle = (maxWidthHint = 1120) => ({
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

const MENU_ITEM = (depth: number): any => ({
  type: "object",
  nameFunc: (item: any) => item?.label,
  fields: {
    label: { type: "string" },
    sublabel: { type: "string" },
    href: { type: "string" },
    ...(depth > 1
      ? { children: { type: "array", itemType: MENU_ITEM(depth - 1) } }
      : {}),
  },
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
        announcementBackground: color("公告列背景", "#4e3c2f"),
        announcementTextColor: color("公告列文字顏色", "#ffffff"),
        announcementFontSize: num("公告列字級", 12),
        menu: {
          type: "array",
          displayName: "選單（含下拉）",
          defaultValue: DEFAULT_MENU,
          itemType: MENU_ITEM(3),
        },
        navLinks: {
          type: "array",
          displayName: "舊版選單連結（選單清空時才用）",
          itemType: {
            type: "object",
            nameFunc: (item: any) => item?.label,
            fields: { label: { type: "string" }, href: { type: "string" } },
          },
        },
        navFontSize: num("選單字級", 13),
        logoImage: {
          type: "string",
          displayName: "Logo 圖片網址",
          defaultValue:
            "https://staging-media.neverland-shop.com/neverland-products-staging/neverland-logo-white-01M9EX6CEW37KK5WX8RK2Z98T8.png",
        },
        logoHeight: num("Logo 高度", 65),
        background: {
          type: "color",
          displayName: "頁首背景",
          description: "留空＝正式站的深色漸層",
        },
        textColor: color("頁首文字顏色", "#ffffff"),
        showBorder: bool("顯示底線", false),
        innerBackground: color("其他頁頁首背景", "#ffffff"),
        innerTextColor: color("其他頁頁首文字顏色", "#303030"),
        innerLogoImage: text(
          "其他頁 Logo 圖片網址",
          "https://staging-media.neverland-shop.com/neverland-products-staging/cropped-Logo-1-01M9ER0Q5HA6GT31Q71TAZTY4Y.jpg"
        ),
        innerScrolledLogoHeight: num("其他頁往下捲時 Logo 高度", 28),
        iconOrder: {
          type: "choice",
          displayName: "右側項目順序（桌機）",
          description:
            "ACCOUNT、購物車、搜尋的排列順序。ACCOUNT 的文字沿用選單裡網址是 /account 的項目；手機版不受影響",
          options: [
            { value: "account-cart-search", label: "ACCOUNT → 購物車 → 搜尋" },
            { value: "account-search-cart", label: "ACCOUNT → 搜尋 → 購物車" },
            { value: "cart-account-search", label: "購物車 → ACCOUNT → 搜尋" },
            { value: "cart-search-account", label: "購物車 → 搜尋 → ACCOUNT" },
            { value: "search-account-cart", label: "搜尋 → ACCOUNT → 購物車" },
            { value: "search-cart-account", label: "搜尋 → 購物車 → ACCOUNT" },
          ],
          defaultValue: "account-cart-search",
        },
      },
    },
  },
  {
    // 放進 Plasmic 的頁首（Header）元件，全站每一頁右下角都會出現。
    component: FloatingActions,
    meta: {
      name: "FloatingActions",
      displayName: "浮動按鈕",
      importPath: "../../components/plasmic/FloatingActions",
      props: {
        instagramUrl: {
          type: "string",
          displayName: "Instagram 網址",
          description: "有填才顯示 Instagram 按鈕",
        },
        lineUrl: {
          type: "string",
          displayName: "LINE 網址",
          description: "有填才顯示 LINE 按鈕，例如 https://lin.ee/xxxx",
        },
        showCart: bool("顯示購物車", true),
        showBackToTop: bool("顯示回到頂端", true),
        allowCollapse: bool("可讓訪客收起（✕）", true),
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
              fit: "cover",
            },
            {
              image:
                "https://staging-media.neverland-shop.com/neverland-products-staging/motion-track-banner-2200-01M9EW99CSS2W84BMHDTW6DR3C.jpg",
              href: "/store",
              fit: "contain",
              background: "#ffffff",
            },
          ],
          itemType: {
            type: "object",
            fields: {
              image: {
                type: "imageUrl",
                displayName: "照片（橫式）",
                description: "首頁 banner 用，建議 2000×1125、1 MB 以內（上傳後不會自動壓縮）",
              },
              portraitImage: {
                type: "imageUrl",
                displayName: "登入頁直式照片（選填）",
                description:
                  "不填就把橫式照片裁成直式；字靠近左右兩邊會被裁掉時再填，建議 1200×1400、1 MB 以內",
              },
              href: { type: "string" },
              title: { type: "string" },
              buttonLabel: { type: "string" },
              showButton: { type: "boolean" },
              fit: {
                type: "choice",
                options: ["cover", "contain"],
                defaultValueHint: "cover",
              },
              background: { type: "color", defaultValueHint: "#ffffff" },
            },
          },
        },
        height: num("桌機高度", 480, "單位 px；手機會依寬度自動縮小"),
        maxWidth: num("最大寬度", 1200, "單位 px；0 代表滿版"),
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
        heading: { type: "string", defaultValue: "NEW ARRIVALS" },
        headingSize: num("標題字級", 20),
        viewAllLabel: text("查看全部文字", "View All"),
        viewAllHref: { type: "string", defaultValue: "/store" },
        bannerImage: { type: "string", defaultValue: "" },
        bannerHref: { type: "string", defaultValue: "/store" },
        limit: { type: "number", defaultValue: 4 },
        columns: num("桌機欄數", 4),
        ...cardStyle({ imageAspect: "1/1", titleSize: 13, priceSize: 13, boldPrice: true }),
        ...sectionStyle(),
      },
    },
  },
  {
    component: ShopCategoriesCarousel,
    meta: {
      name: "ShopCategoriesCarousel",
      displayName: "Shop Categories",
      importPath: SECTIONS,
      props: {
        title: { type: "string", defaultValue: "SHOP CATEGORIES" },
        headingSize: num("標題字級", 21),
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
        tileWidth: num("卡片寬度（已不使用）", 236),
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
        heading: { type: "string", defaultValue: "BRAND FOCUS" },
        headingSize: num("標題字級", 21),
        viewAllLabel: text("右上連結文字", "View All"),
        viewAllHref: { type: "string", defaultValue: "/categories/neverland" },
        categoryHandle: { type: "string", defaultValue: "neverland" },
        source: {
          type: "choice",
          displayName: "商品來源",
          options: ["latest", "category"],
          defaultValueHint: "latest",
          description:
            "latest＝最新商品跳過前幾件（正式站做法）；category＝下面的分類",
        },
        offset: num(
          "跳過前幾件",
          4,
          "商品來源為 latest 時，跳過最新的前幾件（首頁 NEW ARRIVALS 已經顯示的）"
        ),
        bannerImage: {
          type: "string",
          defaultValue:
            "https://staging-media.neverland-shop.com/neverland-products-staging/Neverland-Apple-tee-9-01M9ER0W5Z3WCXTKBSB61A65CV.jpg",
        },
        bannerHref: { type: "string", defaultValue: "/products/neverland-apple-tee" },
        bannerButtonLabel: text("大圖按鈕文字", ""),
        limit: { type: "number", defaultValue: 4 },
        ...cardStyle({ imageAspect: "1/1", titleSize: 13, priceSize: 13, boldPrice: true }),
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
  /* ---------- 商品頁積木：放在 Plasmic 元件「ProductPage」裡 ---------- */
  {
    component: ProductPageData,
    meta: {
      name: "ProductPageData",
      displayName: "商品資料（商品頁外框）",
      importPath: PRODUCT_BLOCKS,
      props: {
        previewHandle: {
          type: "string",
          displayName: "預覽商品 handle",
          defaultValue: "neverland-motion-track",
          description:
            "只影響 Studio 畫布要預覽哪個商品（商品網址最後一段）；正式網站會自動換成顧客正在看的商品",
        },
        children: { type: "slot" },
      },
    },
  },
  {
    component: ProductPageLayout,
    meta: {
      name: "ProductPageLayout",
      displayName: "商品頁版面（左圖右文）",
      importPath: "../../components/plasmic/product/ProductPageLayout",
      props: {
        gallery: { type: "slot", displayName: "左欄（圖片）" },
        summary: { type: "slot", displayName: "右欄（標題、規格…）" },
        below: { type: "slot", displayName: "下方（描述、相關商品）" },
        maxWidth: num("內容最大寬度", 1040),
        galleryWidth: num("左欄寬度（桌機）", 468),
        summaryWidth: num("右欄寬度（桌機）", 416),
        paddingTop: num("上方留白", 50),
        paddingBottom: num("下方留白", 80),
        belowGap: num("下方區塊間距", 60),
      },
    },
  },
  {
    component: ProductGalleryBlock,
    meta: {
      name: "ProductGalleryBlock",
      displayName: "商品圖片",
      importPath: PRODUCT_BLOCKS,
      props: {},
    },
  },
  {
    component: ProductTitlePriceBlock,
    meta: {
      name: "ProductTitlePriceBlock",
      displayName: "商品標題＋價格＋短說明",
      importPath: PRODUCT_BLOCKS,
      props: {
        titleSize: num("標題字級", 20),
        titleColor: color("標題顏色", "#333333"),
        priceSize: num("價格字級", 18),
        priceColor: color("價格顏色", "#242424"),
        showShortDescription: bool("顯示短說明", true),
      },
    },
  },
  {
    component: ProductBuyBoxBlock,
    meta: {
      name: "ProductBuyBoxBlock",
      displayName: "規格按鈕＋加入購物車",
      importPath: PRODUCT_BLOCKS,
      props: {},
    },
  },
  {
    component: ProductMetaBlock,
    meta: {
      name: "ProductMetaBlock",
      displayName: "貨號＋分類",
      importPath: PRODUCT_BLOCKS,
      props: {},
    },
  },
  {
    component: ProductIntroBlock,
    meta: {
      name: "ProductIntroBlock",
      displayName: "商品介紹文字",
      importPath: PRODUCT_BLOCKS,
      props: {},
    },
  },
  {
    component: ProductTabsBlock,
    meta: {
      name: "ProductTabsBlock",
      displayName: "描述／額外資訊分頁",
      importPath: PRODUCT_BLOCKS,
      props: {},
    },
  },
  {
    component: RelatedProductsBlock,
    meta: {
      name: "RelatedProductsBlock",
      displayName: "相關商品",
      importPath: "../../components/plasmic/product/RelatedProductsBlock",
      props: {
        heading: { type: "string", displayName: "標題", defaultValueHint: "相關商品" },
        headingSize: num("標題字級", 19),
        limit: num("顯示幾個", 4),
        columns: num("桌機欄數", 4),
        gap: num("欄間距", 30),
        ...cardStyle({}),
      },
    },
  },
]
