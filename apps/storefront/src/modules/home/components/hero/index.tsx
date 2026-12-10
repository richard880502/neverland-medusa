import LocalizedClientLink from "@modules/common/components/localized-client-link"

const Hero = () => {
  return (
    <div className="h-[60vh] w-full border-b border-ui-border-base relative bg-ink">
      <div className="absolute inset-0 z-10 flex flex-col justify-center items-center text-center gap-6">
        <div className="bg-white px-8 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="https://staging-media.neverland-shop.com/neverland-products-staging/cropped-Logo-1-01M9ER0Q5HA6GT31Q71TAZTY4Y.jpg"
            alt="Neverland"
            className="h-10 w-auto"
          />
        </div>
        <LocalizedClientLink
          href="/store"
          className="contrast-btn border-white text-white hover:bg-white hover:text-ink uppercase tracking-wide"
        >
          Shop Now
        </LocalizedClientLink>
      </div>
    </div>
  )
}

export default Hero
