"use client"

import { createContext } from "react"
import type { HeroSlide } from "./sections"
import { useCountryPrefix } from "./shared"
import { useCarousel } from "./use-carousel"
import { legacyImageUrl } from "@lib/util/legacy-image-url"

/**
 * 登入頁左邊的照片：跟首頁 banner 用同一份輪播資料，填滿外層給的直式空間。
 *
 * HeroSection 在 HeroPanelContext 底下會改畫這個元件，所以管理員在 Plasmic
 * 換一次 banner，首頁和登入頁就一起更新。
 */
export const HeroPanelContext = createContext(false)

export function HeroPanel({
  slides,
  autoplaySeconds = 5,
}: {
  slides: HeroSlide[]
  autoplaySeconds?: number
}) {
  const link = useCountryPrefix()
  const list = slides ?? []
  const { index, goTo, setPaused } = useCarousel(list.length, autoplaySeconds)

  if (list.length === 0) return null

  return (
    <div
      data-hero-panel
      className="absolute inset-0 overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {list.map((slide, i) => (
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
          {/* 桌機的照片框是直的、手機是橫的，所以直式照片只給桌機用 */}
          <picture>
            {slide.portraitImage && (
              <source
                media="(min-width: 1024px)"
                srcSet={legacyImageUrl(slide.portraitImage)}
              />
            )}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={legacyImageUrl(slide.image)}
              alt={slide.title ?? ""}
              loading={i === 0 ? "eager" : "lazy"}
              className="absolute inset-0 h-full w-full object-cover"
            />
          </picture>
          {slide.title && (
            <span className="absolute bottom-8 left-8 right-8 text-[22px] font-semibold text-white [text-shadow:0_1px_12px_rgba(0,0,0,0.45)]">
              {slide.title}
            </span>
          )}
        </a>
      ))}

      {list.length > 1 && (
        <div className="absolute inset-x-0 bottom-3 flex justify-center gap-2">
          {list.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`第 ${i + 1} 張`}
              onClick={() => goTo(i)}
              className="h-[6px] w-[6px] rounded-full bg-white"
              style={{ opacity: i === index ? 1 : 0.4 }}
            />
          ))}
        </div>
      )}
    </div>
  )
}
