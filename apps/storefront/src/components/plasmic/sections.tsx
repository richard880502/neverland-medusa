"use client"

import { useState } from "react"
import { usePlasmicQueryData } from "@plasmicapp/query"
import HeroCarousel, {
  type HeroSlide,
} from "@modules/home/components/hero-carousel"
import {
  fetchLatestProducts,
  fetchCategoryProducts,
} from "@lib/plasmic/medusa-fetch"

// ---- Announcement bar ----

export type AnnouncementBarProps = {
  text: string
}

export function AnnouncementBar({ text }: AnnouncementBarProps) {
  return (
    <div className="bg-black text-white text-[12px] tracking-wide py-2 overflow-hidden whitespace-nowrap">
      <div
        className="inline-block"
        style={{ animation: "nl-marquee 18s linear infinite" }}
      >
        {Array.from({ length: 6 }).map((_, i) => (
          <span key={i} className="mx-8">
            {text}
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

export type HeroSectionProps = {
  slides: HeroSlide[]
}

export function HeroSection({ slides }: HeroSectionProps) {
  return <HeroCarousel slides={slides ?? []} />
}

// ---- New arrivals ----

export type NewArrivalsSectionProps = {
  heading: string
  viewAllHref: string
  bannerImage: string
  bannerHref: string
  limit: number
}

export function NewArrivalsSection({
  heading,
  viewAllHref,
  bannerImage,
  bannerHref,
  limit,
}: NewArrivalsSectionProps) {
  const { data: products } = usePlasmicQueryData(
    `new-arrivals-${limit}`,
    () => fetchLatestProducts(limit)
  )

  return (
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
            <img src={bannerImage} alt="" className="w-full block" />
          </a>
        </div>
      )}
      {!!products?.length && (
        <div className="content-container">
          <ul className="grid grid-cols-2 small:grid-cols-4 gap-x-6 gap-y-10">
            {products.map((product) => (
              <li key={product.id}>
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
                    <span className="flex items-center gap-x-1 text-[11px] tracking-wide text-ui-fg-muted uppercase">
                      <span className="text-[8px]">▪</span> Latest
                    </span>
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
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

// ---- Shop categories (horizontal scrolling carousel, per zipperww.com) ----

export type CategoryTile = {
  image: string
  href: string
  label: string
}

export type ShopCategoriesCarouselProps = {
  title: string
  tiles: CategoryTile[]
}

export function ShopCategoriesCarousel({
  title,
  tiles,
}: ShopCategoriesCarouselProps) {
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null)

  const scrollBy = (dx: number) => scrollEl?.scrollBy({ left: dx, behavior: "smooth" })

  return (
    <div
      className="max-w-[1200px] w-[calc(100%-40px)] mx-auto mb-[90px]"
      style={{ fontFamily: "Arial, sans-serif" }}
    >
      <div className="flex items-baseline justify-between mb-6">
        <h2
          className="font-bold text-[21px] leading-[1.3] text-[#181818]"
          style={{ letterSpacing: "0.02em" }}
        >
          {title}
        </h2>
        <div className="flex gap-2">
          <button
            type="button"
            aria-label="Scroll left"
            onClick={() => scrollBy(-320)}
            className="w-8 h-8 rounded-full border border-[#ddd] flex items-center justify-center"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Scroll right"
            onClick={() => scrollBy(320)}
            className="w-8 h-8 rounded-full border border-[#ddd] flex items-center justify-center"
          >
            ›
          </button>
        </div>
      </div>
      <div
        ref={setScrollEl}
        className="flex gap-[22px] overflow-x-auto scroll-smooth [scrollbar-width:none]"
      >
        {(tiles ?? []).map((tile, i) => (
          <a
            key={i}
            href={tile.href}
            className="group block text-[#191919] no-underline shrink-0 w-[220px]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={tile.image}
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
  )
}

// ---- Brand focus ----

export type BrandFocusSectionProps = {
  heading: string
  viewAllHref: string
  categoryHandle: string
  bannerImage: string
  bannerHref: string
  limit: number
}

export function BrandFocusSection({
  heading,
  viewAllHref,
  categoryHandle,
  bannerImage,
  bannerHref,
  limit,
}: BrandFocusSectionProps) {
  const { data: products } = usePlasmicQueryData(
    `brand-focus-${categoryHandle}-${limit}`,
    () => fetchCategoryProducts(categoryHandle, limit)
  )

  return (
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
          <a href={bannerHref} className="group block relative overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={bannerImage}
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
              <span className="block min-h-[40px] mt-2.5 mb-1">{product.title}</span>
              <span className="block font-bold">{product.price}</span>
            </a>
          ))}
        </div>
      </div>
    </div>
  )
}

// ---- FAQ accordion ----

export type FaqItem = {
  question: string
  answer: string
}

export type FaqAccordionProps = {
  title: string
  items: FaqItem[]
}

export function FaqAccordion({ title, items }: FaqAccordionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)

  return (
    <div className="max-w-[700px] w-[calc(100%-40px)] mx-auto my-[60px]">
      <h2 className="font-bold text-[24px] mb-6">{title}</h2>
      <div className="border-t border-[#e5e5e5]">
        {(items ?? []).map((item, i) => (
          <div key={i} className="border-b border-[#e5e5e5]">
            <button
              type="button"
              onClick={() => setOpenIndex(openIndex === i ? null : i)}
              className="w-full flex items-center justify-between py-4 text-left font-medium"
            >
              {item.question}
              <span>{openIndex === i ? "−" : "+"}</span>
            </button>
            {openIndex === i && (
              <p className="pb-4 text-[#555] text-[14px]">{item.answer}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

// ---- Newsletter signup ----

export type NewsletterSignupProps = {
  heading: string
  subtext: string
}

export function NewsletterSignup({ heading, subtext }: NewsletterSignupProps) {
  return (
    <div className="max-w-[1040px] w-[calc(100%-40px)] mx-auto my-[60px] flex flex-col small:flex-row items-start small:items-center justify-between gap-4">
      <div>
        <h3 className="font-bold text-[20px] mb-1">{heading}</h3>
        <p className="text-[#555] text-[14px]">{subtext}</p>
      </div>
      <form className="flex w-full small:w-auto border border-[#ccc] rounded-full overflow-hidden">
        <input
          type="email"
          placeholder="Email address"
          className="flex-1 small:w-[280px] px-4 py-2 outline-none text-[14px]"
        />
        <button
          type="submit"
          className="px-5 bg-black text-white text-[14px]"
        >
          →
        </button>
      </form>
    </div>
  )
}
