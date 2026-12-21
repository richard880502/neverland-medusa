"use client"

import { HttpTypes } from "@medusajs/types"
import ResponsiveImage from "@modules/common/components/responsive-image"
import { useEffect, useState } from "react"

import ImageLightbox from "./image-lightbox"
import ZoomableImage from "./zoomable-image"

type ImageGalleryProps = {
  images: HttpTypes.StoreProductImage[]
}

const ImageGallery = ({ images }: ImageGalleryProps) => {
  const [activeIndex, setActiveIndex] = useState(0)
  const [lightboxOpen, setLightboxOpen] = useState(false)

  useEffect(() => {
    // 圖片清單變更時回到第一張
    setActiveIndex(0)
    setLightboxOpen(false)
  }, [images])

  if (!images.length) {
    return <div data-testid="product-gallery" className="aspect-[4/5] w-full bg-[#f5f5f5]" />
  }

  const activeImage = images[activeIndex] ?? images[0]
  const openLightbox = () => setLightboxOpen(true)
  const lightboxImages = images.map((image) => ({ id: image.id, url: image.url ?? "" }))

  return (
    <div data-testid="product-gallery">
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-white">
        {!!activeImage?.url && (
          <>
            <ZoomableImage
              key={activeImage.url}
              url={activeImage.url}
              alt={`Product image ${activeIndex + 1}`}
              onOpen={openLightbox}
            />
            <button
              type="button"
              onClick={openLightbox}
              aria-label="放大圖片"
              className="absolute top-3 right-3 z-[1] flex h-8 w-8 items-center justify-center bg-white"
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
                <circle
                  cx="7"
                  cy="7"
                  r="4.6"
                />
                <path
                  d="M10.4 10.4 14.5 14.5"
                  strokeLinecap="round"
                />
              </svg>
            </button>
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
            className={`relative aspect-[4/5] w-full overflow-hidden border border-[#e6e6e6] bg-white transition-opacity ${
              index === activeIndex
                ? "opacity-100"
                : "opacity-60 hover:opacity-100"
            }`}
          >
            {!!image.url && (
              <ResponsiveImage
                src={image.url}
                alt={`Product image ${index + 1}`}
                sizes="120px"
                className="absolute inset-0 h-full w-full object-contain"
              />
            )}
          </button>
        ))}
      </div>

      {lightboxOpen && (
        <ImageLightbox
          images={lightboxImages}
          index={activeIndex}
          onIndexChange={setActiveIndex}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  )
}

export default ImageGallery
