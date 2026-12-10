"use client"

import { useCallback, useEffect, useState } from "react"
import { usePlasmicQueryData } from "@plasmicapp/query"
import {
  fetchLatestProducts,
  fetchCategoryProducts,
} from "@lib/plasmic/medusa-fetch"
import {
  ArrowButton,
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

export function HeroSection({
  slides,
  height = 560,
  maxWidth = 0,
  autoplaySeconds = 5,
  titleSize = 34,
  titleColor = "#ffffff",
  buttonBackground = "#111111",
  buttonTextColor = "#ffffff",
}: HeroSectionProps) {
  const link = useCountryPrefix()
  const list = slides ?? []
  const count = list.length
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  const goTo = useCallback(
    (next: number) => count && setIndex(((next % count) + count) % count),
    [count]
  )

  useEffect(() => {
    if (paused || count < 2 || !autoplaySeconds) return
    const id = setTimeout(() => goTo(index + 1), autoplaySeconds * 1000)
    return () => clearTimeout(id)
  }, [index, paused, count, autoplaySeconds, goTo])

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
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={legacyImageUrl(slide.image)}
                alt={slide.title ?? ""}
                className="absolute inset-0 w-full h-full object-cover"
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
                      className="px-11 py-4 text-[12px] font-semibold uppercase tracking-[0.16em]"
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
          <div className="absolute left-5 small:left-[70px] bottom-[9%] flex gap-x-3">
            {list.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`第 ${i + 1} 張`}
                onClick={() => goTo(i)}
                className="h-[2px] w-9 transition-colors"
                style={{
                  background: i === index ? "#fff" : "rgba(255,255,255,0.45)",
                }}
              />
            ))}
          </div>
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
    <div className="flex items-center justify-between gap-x-6 mb-8">
      <h2 className="uppercase tracking-[0.02em]" style={headingStyle(headingSize)}>
        {heading}
      </h2>
      <div className="flex items-center gap-x-5 shrink-0">
        {linkLabel && linkHref && (
          <a
            href={link(linkHref)}
            className="text-[13px] font-medium underline underline-offset-4"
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
  headingSize = 22,
  viewAllLabel = "View All",
  viewAllHref,
  bannerImage,
  bannerHref,
  limit,
  columns = 5,
  showTag = true,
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
        <a href={link(bannerHref)} className="block mb-10">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={legacyImageUrl(bannerImage)} alt="" className="w-full block" />
        </a>
      )}
      {!!products?.length && (
        <ProductGrid columns={columns}>
          {products.map((product) => (
            <li key={product.id}>
              <ProductCard
                product={product}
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

// ---- Shop categories (horizontal scrolling carousel) ----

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
  headingSize = 20,
  tiles,
  tileWidth = 236,
  imageAspect = "4/5",
  ...section
}: ShopCategoriesCarouselProps) {
  const link = useCountryPrefix()
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null)
  const scrollBy = (dir: 1 | -1) =>
    scrollEl?.scrollBy({ left: dir * (tileWidth + 20) * 2, behavior: "smooth" })

  return (
    <Section {...section}>
      <SectionHeader heading={title} headingSize={headingSize}>
        <div className="flex gap-x-2">
          <ArrowButton dir="left" onClick={() => scrollBy(-1)} />
          <ArrowButton dir="right" onClick={() => scrollBy(1)} />
        </div>
      </SectionHeader>
      <div
        ref={setScrollEl}
        className="flex gap-5 overflow-x-auto scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {(tiles ?? []).map((tile, i) => (
          <a
            key={i}
            href={link(tile.href)}
            className="group relative block shrink-0 overflow-hidden"
            style={{ width: tileWidth, aspectRatio: imageAspect.replace("/", " / ") }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={legacyImageUrl(tile.image)}
              alt={tile.label}
              loading="lazy"
              className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
            />
            <span className="absolute right-0 bottom-0 bg-white pl-5 pr-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] flex items-center gap-x-3">
              {tile.label}
              <span>›</span>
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
  }

export function BrandFocusSection({
  heading,
  headingSize = 30,
  viewAllLabel = "SHOP NOW",
  viewAllHref,
  categoryHandle,
  bannerImage,
  bannerHref,
  bannerButtonLabel = "SHOP NOW →",
  limit,
  imageAspect = "1/1",
  titleSize = 14,
  priceSize = 14,
  boldTitle = true,
  textColor,
  background,
  maxWidth,
  paddingY,
  ...card
}: BrandFocusSectionProps) {
  const link = useCountryPrefix()
  const { data: products } = usePlasmicQueryData(
    `brand-focus-${categoryHandle}-${limit}`,
    () => fetchCategoryProducts(categoryHandle, limit)
  )

  return (
    <Section {...{ textColor, background, maxWidth, paddingY }}>
      <SectionHeader
        heading={heading}
        headingSize={headingSize}
        linkLabel={viewAllLabel}
        linkHref={viewAllHref}
      />
      <div className="grid grid-cols-1 small:grid-cols-[1.22fr_1fr] gap-8 items-start">
        {bannerImage && (
          <a
            href={link(bannerHref)}
            className="group relative block overflow-hidden small:sticky small:top-24"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={legacyImageUrl(bannerImage)}
              alt=""
              loading="lazy"
              className="block w-full aspect-[4/5] small:aspect-[1/1.1] object-cover transition-transform duration-700 ease-out group-hover:scale-[1.02]"
            />
            {bannerButtonLabel && (
              <span className="absolute right-5 bottom-5 bg-white border border-black px-4 py-2 text-[13px] font-bold tracking-[0.06em]">
                {bannerButtonLabel}
              </span>
            )}
          </a>
        )}
        <ul className="grid grid-cols-2 gap-x-5 gap-y-10">
          {products?.map((product) => (
            <li key={product.id}>
              <ProductCard
                product={product}
                imageAspect={imageAspect}
                titleSize={titleSize}
                priceSize={priceSize}
                boldTitle={boldTitle}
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
