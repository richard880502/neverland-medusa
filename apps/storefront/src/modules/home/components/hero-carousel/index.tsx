"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import ChevronDown from "@modules/common/icons/chevron-down"
import { legacyImageUrl } from "@lib/util/legacy-image-url"

export type HeroSlide = {
  image: string
  href: string
  showButton: boolean
}

// Reproduces neverland-shop.com's real homepage slider as closely as
// possible (measured directly against the live site, 2026-11-05): an
// Elementor "Slides" widget on top of Swiper, autoplay every 4s with a 1s
// slide transition, pausing on hover/interaction, looping infinitely. The
// 1200x480 box and the "Shop Now" button's white/#211411/no-radius/
// capitalize styling are copied from that widget's computed styles.
const AUTOPLAY_MS = 4000
const TRANSITION_MS = 1000

const HeroCarousel = ({ slides }: { slides: HeroSlide[] }) => {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const count = slides.length

  const goTo = useCallback(
    (next: number) => {
      if (!count) return
      setIndex(((next % count) + count) % count)
    },
    [count]
  )

  const resumeAfterInteraction = () => {
    setPaused(true)
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    timeoutRef.current = setTimeout(() => setPaused(false), AUTOPLAY_MS)
  }

  useEffect(() => {
    if (paused || count < 2) return
    const id = setTimeout(() => goTo(index + 1), AUTOPLAY_MS)
    return () => clearTimeout(id)
  }, [index, paused, count, goTo])

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
    }
  }, [])

  if (!count) {
    return null
  }

  return (
    <div
      className="relative w-full max-w-[1200px] mx-auto h-[184px] small:h-[480px] overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div
        className="flex h-full"
        style={{
          width: `${count * 100}%`,
          transform: `translateX(-${(index * 100) / count}%)`,
          transition: `transform ${TRANSITION_MS}ms ease`,
        }}
      >
        {slides.map((slide, i) => (
          <a
            key={i}
            href={slide.href}
            className="relative h-full flex items-center justify-center"
            style={{ width: `${100 / count}%` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={legacyImageUrl(slide.image)}
              alt=""
              className="absolute inset-0 w-full h-full object-cover"
            />
            {slide.showButton && (
              <span className="relative bg-white text-[#211411] text-[13px] capitalize px-4 py-1.5">
                Shop Now
              </span>
            )}
          </a>
        ))}
      </div>

      {count > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous slide"
            onClick={() => {
              goTo(index - 1)
              resumeAfterInteraction()
            }}
            className="absolute left-[10px] top-1/2 -translate-y-1/2 text-[rgba(237,237,237,0.9)]"
          >
            <ChevronDown size={25} className="rotate-90" />
          </button>
          <button
            type="button"
            aria-label="Next slide"
            onClick={() => {
              goTo(index + 1)
              resumeAfterInteraction()
            }}
            className="absolute right-[10px] top-1/2 -translate-y-1/2 text-[rgba(237,237,237,0.9)]"
          >
            <ChevronDown size={25} className="-rotate-90" />
          </button>
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-2">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Go to slide ${i + 1}`}
                onClick={() => {
                  goTo(i)
                  resumeAfterInteraction()
                }}
                className={`h-[3px] transition-all ${
                  i === index ? "w-6 bg-white" : "w-3 bg-white/50"
                }`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export default HeroCarousel
