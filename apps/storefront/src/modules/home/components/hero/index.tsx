import LocalizedClientLink from "@modules/common/components/localized-client-link"

const Hero = () => {
  return (
    <div className="h-[60vh] w-full border-b border-ui-border-base relative bg-ink">
      <div className="absolute inset-0 z-10 flex flex-col justify-center items-center text-center gap-6">
        <div className="bg-white px-8 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="https://i0.wp.com/neverland-shop.com/wp-content/uploads/2026/03/cropped-Logo-1.jpg?fit=1154%2C415&ssl=1"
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
