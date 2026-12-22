"use client"

import { useContext, useEffect, useState } from "react"
import { usePlasmicQueryData } from "@plasmicapp/query"
import {
  fetchLatestProducts,
  fetchCategoryProducts,
} from "@lib/plasmic/medusa-fetch"
import {
  CardStyleProps,
  FULL_BLEED,
  ProductCard,
  ProductGrid,
  Section,
  SectionStyleProps,
  headingStyle,
  inter,
  useCountryPrefix,
} from "./shared"
import { legacyImageUrl } from "@lib/util/legacy-image-url"
import { HeroPanel, HeroPanelContext } from "./HeroPanel"
import { useCarousel } from "./use-carousel"

// ---- Announcement bar ----

export type AnnouncementBarProps = {
  text: string
  background?: string
  textColor?: string
  fontSize?: number
  /** 跑完一輪的秒數，越大越慢 */
  speedSeconds?: number
}

export function AnnouncementBar({
  text,
  background = "#000000",
  textColor = "#ffffff",
  fontSize = 14,
  speedSeconds = 30,
}: AnnouncementBarProps) {
  const items = Array.from({ length: 8 })
  return (
    <div
      className={`${inter.className} overflow-hidden whitespace-nowrap py-[7px] font-medium`}
      style={{ ...FULL_BLEED, background, color: textColor, fontSize }}
    >
      <div
        className="inline-flex"
        style={{ animation: `nl-marquee ${speedSeconds}s linear infinite` }}
      >
        {[0, 1].map((half) => (
          <span key={half} className="inline-flex" aria-hidden={half === 1}>
            {items.map((_, i) => (
              <span key={i} className="inline-flex items-center">
                <span className="px-[50px]">{text}</span>
                <span className="text-[10px] opacity-80">✦</span>
              </span>
            ))}
          </span>
        ))}
      </div>
      <style>{`
        @keyframes nl-marquee {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
      `}</style>
    </div>
  )
}

// ---- Hero ----

export type HeroSlide = {
  image: string
  href: string
  title?: string
  buttonLabel?: string
  /** 舊欄位：沒填 buttonLabel 時用它決定要不要顯示「Shop Now」 */
  showButton?: boolean
  /** 圖的填滿方式，contain 時會露出 background */
  fit?: "cover" | "contain"
  /** contain 時圖片後方的底色 */
  background?: string
  /** 登入頁用的直式照片；沒填就把 image 裁成直式 */
  portraitImage?: string
}

export type HeroSectionProps = {
  slides: HeroSlide[]
  /** 桌機高度（px），手機會自動依寬度縮小 */
  height?: number
  /** 0 代表滿版 */
  maxWidth?: number
  autoplaySeconds?: number
  titleSize?: number
  titleColor?: string
  buttonBackground?: string
  buttonTextColor?: string
}

/** 首頁畫成橫幅輪播；在登入頁（HeroPanelContext）改畫成直式照片 */
export function HeroSection(props: HeroSectionProps) {
  const asPanel = useContext(HeroPanelContext)

  return asPanel ? (
    <HeroPanel slides={props.slides} autoplaySeconds={props.autoplaySeconds} />
  ) : (
    <HeroCarousel {...props} />
  )
}
function HeroCarousel({
  slides,
  height = 480,
  maxWidth = 1200,
  autoplaySeconds = 5,
  titleSize = 34,
  titleColor = "#ffffff",
  buttonBackground = "#111111",
  buttonTextColor = "#ffffff",
}: HeroSectionProps) {
  const link = useCountryPrefix()
  const list = slides ?? []
  const count = list.length
  const { index, goTo, setPaused } = useCarousel(count, autoplaySeconds)

  if (!count) return null

  return (
    <div className={inter.className} style={FULL_BLEED}>
      <div
        className="relative overflow-hidden mx-auto"
        style={{
          maxWidth: maxWidth || undefined,
          height: `clamp(240px, 46vw, ${height}px)`,
        }}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        {list.map((slide, i) => {
          const label = slide.buttonLabel || (slide.showButton ? "Shop Now" : "")
          return (
            <a
              key={i}
              href={link(slide.href)}
              aria-hidden={i !== index}
              tabIndex={i === index ? 0 : -1}
              className="absolute inset-0 block transition-opacity duration-700"
              style={{
                opacity: i === index ? 1 : 0,
                pointerEvents: i === index ? "auto" : "none",
                background: slide.background ?? "#ffffff",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={legacyImageUrl(slide.image)}
                alt={slide.title ?? ""}
                className="absolute inset-0 w-full h-full"
                style={{ objectFit: slide.fit ?? "cover" }}
              />
              {(slide.title || label) && (
                <div className="absolute left-5 small:left-[70px] bottom-[18%] flex flex-col items-start gap-y-5">
                  {slide.title && (
                    <span
                      className="font-bold uppercase tracking-[0.06em]"
                      style={{
                        color: titleColor,
                        fontSize: `clamp(22px, 4vw, ${titleSize}px)`,
                        textShadow: "0 1px 12px rgba(0,0,0,0.25)",
                      }}
                    >
                      {slide.title}
                    </span>
                  )}
                  {label && (
                    <span
                      className="rounded-rounded px-11 py-4 text-[12px] font-semibold uppercase tracking-[0.16em]"
                      style={{
                        background: buttonBackground,
                        color: buttonTextColor,
                      }}
                    >
                      {label}
                    </span>
                  )}
                </div>
              )}
            </a>
          )
        })}

        {count > 1 && (
          <>
            {/* 左右箭頭 */}
            <button
              type="button"
              aria-label="上一張"
              onClick={() => goTo(index - 1)}
              className="absolute top-1/2 left-[10px] w-[25px] h-[25px] flex items-center justify-center"
              style={{
                transform: "translateY(-50%)",
                background: "none",
                border: "none",
                padding: 0,
                color: "rgba(237,237,237,0.9)",
              }}
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 22 22"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M13.5 3 6.5 11l7 8"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              type="button"
              aria-label="下一張"
              onClick={() => goTo(index + 1)}
              className="absolute top-1/2 right-[10px] w-[25px] h-[25px] flex items-center justify-center"
              style={{
                transform: "translateY(-50%)",
                background: "none",
                border: "none",
                padding: 0,
                color: "rgba(237,237,237,0.9)",
              }}
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 22 22"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M8.5 3 15.5 11l-7 8"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            {/* 底部置中的圓點 */}
            <div className="absolute left-0 right-0 bottom-3 flex justify-center gap-2">
              {list.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`第 ${i + 1} 張`}
                  onClick={() => goTo(i)}
                  className="w-[6px] h-[6px] rounded-full"
                  style={{
                    background: "#ffffff",
                    opacity: i === index ? 1 : 0.4,
                    border: "none",
                    padding: 0,
                  }}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ---- Shared section header ----

function SectionHeader({
  heading,
  headingSize,
  linkLabel,
  linkHref,
  children,
}: {
  heading: string
  headingSize?: number
  linkLabel?: string
  linkHref?: string
  children?: React.ReactNode
}) {
  const link = useCountryPrefix()
  return (
    <div className="flex items-center justify-between gap-x-6 mb-6">
      <h2
        className="uppercase tracking-[0.02em]"
        style={{ ...headingStyle(headingSize), color: "#181818" }}
      >
        {heading}
      </h2>
      <div className="flex items-center gap-x-5 shrink-0">
        {linkLabel && linkHref && (
          <a
            href={link(linkHref)}
            className="text-[13px] font-normal underline underline-offset-4"
            style={{ color: "#222" }}
          >
            {linkLabel}
          </a>
        )}
        {children}
      </div>
    </div>
  )
}

// ---- New arrivals ----

export type NewArrivalsSectionProps = SectionStyleProps &
  CardStyleProps & {
    heading: string
    headingSize?: number
    viewAllLabel?: string
    viewAllHref: string
    bannerImage: string
    bannerHref: string
    limit: number
    columns?: number
  }

export function NewArrivalsSection({
  heading,
  headingSize = 20,
  viewAllLabel = "View All",
  viewAllHref,
  bannerImage,
  bannerHref,
  limit,
  columns = 4,
  imageAspect = "1/1",
  titleSize = 13,
  priceSize = 13,
  showTag = false,
  boldPrice = true,
  textColor,
  background,
  maxWidth,
  paddingY,
  ...card
}: NewArrivalsSectionProps) {
  const link = useCountryPrefix()
  const { data: products } = usePlasmicQueryData(
    `new-arrivals-${limit}`,
    () => fetchLatestProducts(limit)
  )

  return (
    <Section {...{ textColor, background, maxWidth, paddingY }}>
      <SectionHeader
        heading={heading}
        headingSize={headingSize}
        linkLabel={viewAllLabel}
        linkHref={viewAllHref}
      />
      {bannerImage && (
        <a href={link(bannerHref)} className="block mb-14">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={legacyImageUrl(bannerImage)} alt="" className="w-full block" />
        </a>
      )}
      {!!products?.length && (
        <ProductGrid columns={columns} gap={24}>
          {products.map((product) => (
            <li key={product.id}>
              <ProductCard
                product={product}
                imageAspect={imageAspect}
                titleSize={titleSize}
                priceSize={priceSize}
                showTag={showTag}
                boldPrice={boldPrice}
                {...card}
              />
            </li>
          ))}
        </ProductGrid>
      )}
    </Section>
  )
}

// ---- Shop categories (static grid) ----

export type CategoryTile = {
  image: string
  href: string
  label: string
}

export type ShopCategoriesCarouselProps = SectionStyleProps & {
  title: string
  headingSize?: number
  tiles: CategoryTile[]
  /** 每張卡片的寬度（px） */
  tileWidth?: number
  imageAspect?: string
}

export function ShopCategoriesCarousel({
  title,
  headingSize = 21,
  tiles,
  imageAspect = "4/5",
  ...section
}: ShopCategoriesCarouselProps) {
  const link = useCountryPrefix()

  return (
    <Section {...section}>
      <SectionHeader heading={title} headingSize={headingSize} />
      <div className="grid grid-cols-2 small:grid-cols-4 gap-x-[14px] gap-y-7 small:gap-[22px]">
        {(tiles ?? []).map((tile, i) => (
          <a
            key={i}
            href={link(tile.href)}
            className="group block"
            style={{ color: "#191919" }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={legacyImageUrl(tile.image)}
              alt=""
              loading="lazy"
              className="w-full block object-cover transition-opacity duration-[250ms] group-hover:opacity-[0.82]"
              style={{ aspectRatio: imageAspect.replace("/", " / ") }}
            />
            <span className="block pt-[13px] text-[13px] font-semibold tracking-[0.04em] uppercase">
              {tile.label}
            </span>
          </a>
        ))}
      </div>
    </Section>
  )
}

// ---- Brand focus ----

export type BrandFocusSectionProps = SectionStyleProps &
  CardStyleProps & {
    heading: string
    headingSize?: number
    viewAllLabel?: string
    viewAllHref: string
    categoryHandle: string
    bannerImage: string
    bannerHref: string
    bannerButtonLabel?: string
    limit: number
    /** 商品來源：最新上架或指定分類 */
    source?: "latest" | "category"
    /** source 為 latest 時跳過的筆數 */
    offset?: number
  }

export function BrandFocusSection({
  heading,
  headingSize = 21,
  viewAllLabel = "View All",
  viewAllHref,
  categoryHandle,
  bannerImage,
  bannerHref,
  bannerButtonLabel = "",
  limit,
  source = "latest",
  offset = 4,
  imageAspect = "1/1",
  titleSize = 13,
  priceSize = 13,
  boldTitle = false,
  boldPrice = true,
  textColor,
  background,
  maxWidth,
  paddingY,
  ...card
}: BrandFocusSectionProps) {
  const link = useCountryPrefix()
  const { data: products } = usePlasmicQueryData(
    source === "latest"
      ? `brand-focus-latest-${offset}-${limit}`
      : `brand-focus-${categoryHandle}-${limit}`,
    () =>
      source === "latest"
        ? fetchLatestProducts(limit, offset)
        : fetchCategoryProducts(categoryHandle, limit)
  )

  return (
    <Section {...{ textColor, background, maxWidth, paddingY }}>
      <SectionHeader
        heading={heading}
        headingSize={headingSize}
        linkLabel={viewAllLabel}
        linkHref={viewAllHref}
      />
      <div className="grid grid-cols-1 small:grid-cols-[1.12fr_1fr] gap-6 small:gap-7 items-start">
        {bannerImage && (
          <a href={link(bannerHref)} className="group block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={legacyImageUrl(bannerImage)}
              alt=""
              loading="lazy"
              className="block w-full aspect-[4/5] object-cover transition-opacity duration-[250ms] group-hover:opacity-[0.84]"
            />
            {bannerButtonLabel && (
              <span className="absolute right-5 bottom-5 bg-white border border-black px-4 py-2 text-[13px] font-bold tracking-[0.06em]">
                {bannerButtonLabel}
              </span>
            )}
          </a>
        )}
        <ul className="grid grid-cols-2 gap-x-[14px] gap-y-6 small:gap-x-5 small:gap-y-7">
          {products?.map((product) => (
            <li key={product.id}>
              <ProductCard
                product={product}
                imageAspect={imageAspect}
                titleSize={titleSize}
                priceSize={priceSize}
                boldTitle={boldTitle}
                boldPrice={boldPrice}
                {...card}
              />
            </li>
          ))}
        </ul>
      </div>
    </Section>
  )
}

// ---- FAQ accordion ----

export type FaqItem = {
  question: string
  answer: string
}

export type FaqAccordionProps = SectionStyleProps & {
  title: string
  headingSize?: number
  items: FaqItem[]
  questionSize?: number
}

export function FaqAccordion({
  title,
  headingSize = 30,
  items,
  questionSize = 15,
  maxWidth = 0,
  ...section
}: FaqAccordionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)

  return (
    <Section maxWidth={maxWidth} {...section}>
      <h2 className="mb-8" style={headingStyle(headingSize)}>
        {title}
      </h2>
      <div className="border-t border-black/10">
        {(items ?? []).map((item, i) => (
          <div key={i} className="border-b border-black/10">
            <button
              type="button"
              aria-expanded={openIndex === i}
              onClick={() => setOpenIndex(openIndex === i ? null : i)}
              className="w-full flex items-center justify-between gap-x-6 py-[14px] text-left"
              style={{ fontSize: questionSize }}
            >
              {item.question}
              <span
                className="text-[12px] transition-transform duration-200"
                style={{ transform: openIndex === i ? "rotate(180deg)" : "none" }}
              >
                ⌄
              </span>
            </button>
            {openIndex === i && (
              <p className="pb-5 max-w-[720px] text-[14px] leading-[1.7] opacity-70">
                {item.answer}
              </p>
            )}
          </div>
        ))}
      </div>
    </Section>
  )
}

// ---- Newsletter signup ----

export type NewsletterSignupProps = SectionStyleProps & {
  heading: string
  headingSize?: number
  subtext: string
  placeholder?: string
}

export function NewsletterSignup({
  heading,
  headingSize = 22,
  subtext,
  placeholder = "Email address",
  maxWidth = 0,
  ...section
}: NewsletterSignupProps) {
  return (
    <Section maxWidth={maxWidth} {...section}>
      <div className="flex flex-col small:flex-row items-start small:items-center justify-between gap-6">
        <div>
          <h3 style={headingStyle(headingSize)}>{heading}</h3>
          <p className="mt-2 text-[14px] opacity-70">{subtext}</p>
        </div>
        <form
          className="flex w-full small:w-[380px] border-b border-current"
          onSubmit={(e) => e.preventDefault()}
        >
          <input
            type="email"
            placeholder={placeholder}
            className="flex-1 bg-transparent py-3 outline-none text-[14px] placeholder:opacity-50"
          />
          <button type="submit" aria-label="訂閱" className="px-2 text-[18px]">
            →
          </button>
        </form>
      </div>
    </Section>
  )
}
