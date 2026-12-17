import { Metadata } from "next"

import { getSiteOrigin } from "@lib/util/site"

/** Absolute URL of a page, used as its canonical URL. */
export const getPageUrl = async (
  countryCode: string,
  path = ""
): Promise<string> =>
  `${await getSiteOrigin()}/${countryCode.toLowerCase()}${path}`

/**
 * For pages with a fixed title; the canonical leaves out query strings
 * (sorting, filters, page number) and trailing slashes, so Google treats
 * those URLs as one page.
 */
export const createPageMetadata =
  (path: string, metadata: Metadata) =>
  async ({ params }: { params: Promise<{ countryCode: string }> }) => {
    const { countryCode } = await params

    return {
      ...metadata,
      alternates: { canonical: await getPageUrl(countryCode, path) },
    }
  }
