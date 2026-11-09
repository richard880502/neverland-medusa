import { initPlasmicLoader } from "@plasmicapp/loader-nextjs/react-server-conditional"
import MedusaProductGrid from "../../components/plasmic/MedusaProductGrid"
import ProductListingGrid from "../../components/plasmic/ProductListingGrid"
import {
  AnnouncementBar,
  HeroSection,
  NewArrivalsSection,
  ShopCategoriesCarousel,
  BrandFocusSection,
  FaqAccordion,
  NewsletterSignup,
} from "../../components/plasmic/sections"

export const PLASMIC = initPlasmicLoader({
  projects: [
    {
      id: "3naPFvPPYNpLvCxWeDiKMB",
      token:
        "XOpRYt9rnTOavbR26BONPk9aA6Kyy5tw7EuIP5Lse17x8vtROWbmyqdGaKWcyUCvimSkmHQnrlQ3Wgk4cw",
    },
  ],
  preview: false,
})

PLASMIC.registerComponent(MedusaProductGrid, {
  name: "MedusaProductGrid",
  props: {
    categoryHandle: "string",
    limit: "number",
  },
})

PLASMIC.registerComponent(ProductListingGrid, {
  name: "ProductListingGrid",
  props: {
    categoryHandle: "string",
    limit: "number",
    heading: "string",
  },
})

PLASMIC.registerComponent(AnnouncementBar, {
  name: "AnnouncementBar",
  props: { text: "string" },
})

PLASMIC.registerComponent(HeroSection, {
  name: "HeroSection",
  props: { slides: "object" },
})

PLASMIC.registerComponent(NewArrivalsSection, {
  name: "NewArrivalsSection",
  props: {
    heading: "string",
    viewAllHref: "string",
    bannerImage: "string",
    bannerHref: "string",
    limit: "number",
  },
})

PLASMIC.registerComponent(ShopCategoriesCarousel, {
  name: "ShopCategoriesCarousel",
  props: { title: "string", tiles: "object" },
})

PLASMIC.registerComponent(BrandFocusSection, {
  name: "BrandFocusSection",
  props: {
    heading: "string",
    viewAllHref: "string",
    categoryHandle: "string",
    bannerImage: "string",
    bannerHref: "string",
    limit: "number",
  },
})

PLASMIC.registerComponent(FaqAccordion, {
  name: "FaqAccordion",
  props: { title: "string", items: "object" },
})

PLASMIC.registerComponent(NewsletterSignup, {
  name: "NewsletterSignup",
  props: { heading: "string", subtext: "string" },
})
