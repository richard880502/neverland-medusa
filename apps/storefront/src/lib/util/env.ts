/** Configured public origin (no trailing slash), or undefined when unset. */
export const getConfiguredBaseURL = (): string | undefined =>
  process.env.NEXT_PUBLIC_BASE_URL?.trim().replace(/\/+$/, "") || undefined

/**
 * Base URL for metadataBase / canonical URLs. All of site.ts, sitemap, robots
 * and generateMetadata go through this value (via getSiteOrigin) so they agree.
 * check-env-variables.js warns at build time when it is missing or not https.
 */
export const getBaseURL = () => {
  return getConfiguredBaseURL() || "https://localhost:8000"
}
