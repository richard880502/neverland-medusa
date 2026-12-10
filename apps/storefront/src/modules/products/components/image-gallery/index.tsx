"use client"

import { HttpTypes } from "@medusajs/types"
import Image from "next/image"
import { useEffect, useState } from "react"

type ImageGalleryProps = {
  images: HttpTypes.StoreProductImage[]
}

const ImageGallery = ({ images }: ImageGalleryProps) => {
  const [activeIndex, setActiveIndex] = useState(0)

  // 圖片清單變更時回到第一張
  useEffect(() => {
    setActiveIndex(0)
  }, [images])

  if (!images.length) {
    return (
      <div
        data-testid="product-gallery"
        className="aspect-square w-full bg-[#f5f5f5]"
      />
    )
  }

  const activeImage = images[activeIndex] ?? images[0]

  return (
    <div data-testid="product-gallery">
      <div className="relative aspect-square w-full overflow-hidden bg-white">
        {!!activeImage?.url && (
          <>
            <Image
              src={activeImage.url}
              priority
              sizes="(max-width: 1024px) 100vw, 468px"
              alt={`Product image ${activeIndex + 1}`}
              fill
              style={{
                objectFit: "contain",
              }}
            />
            <a
              href={activeImage.url}
              target="_blank"
              rel="noopener"
              aria-label="放大圖片"
              className="absolute top-3 right-3 flex h-8 w-8 items-center justify-center bg-white"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                stroke="#202020"
                strokeWidth="1.4"
                aria-hidden="true"
              >
                <circle cx="7" cy="7" r="4.6" />
                <path d="M10.4 10.4 14.5 14.5" strokeLinecap="round" />
              </svg>
            </a>
          </>
        )}
      </div>

      <div className="mt-[10px] grid grid-cols-4 gap-[10px]">
        {images.map((image, index) => (
          <button
            key={image.id}
            type="button"
            onClick={() => setActiveIndex(index)}
            aria-label={`Product image ${index + 1}`}
            className={`relative aspect-square w-full overflow-hidden border border-[#e6e6e6] bg-white transition-opacity ${
              index === activeIndex
                ? "opacity-100"
                : "opacity-60 hover:opacity-100"
            }`}
          >
            {!!image.url && (
              <Image
                src={image.url}
                alt={`Product image ${index + 1}`}
                fill
                sizes="120px"
                style={{
                  objectFit: "contain",
                }}
              />
            )}
          </button>
        ))}
      </div>
    </div>
  )
}

export default ImageGallery
