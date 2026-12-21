# Studio front end: build once into static files, serve with nginx.
# Build context: the plasmic repo root.
FROM node:24.22.1-alpine AS builder
RUN apk add --no-cache bash git python3 build-base curl make
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=true
RUN corepack enable pnpm
WORKDIR /plasmic
COPY . .
RUN pnpm setup && pnpm build:canvas-packages
ARG PUBLIC_URL
WORKDIR /plasmic/platform/wab
# Canvas styles; dev mode's watch-css does this.
RUN pnpm build-css
# The public source never starts PostHog/Sentry (that code is internal-only),
# but a production build insists the keys exist, so pass placeholders.
RUN POSTHOG_API_KEY=disabled POSTHOG_HOST=http://localhost:9 \
    POSTHOG_REVERSE_PROXY_HOST=http://localhost:9 SENTRY_DSN=disabled \
    SENTRY_ORG_ID=0 SENTRY_PROJECT_ID=0 STRIPE_PUBLISHABLE_KEY=disabled \
    NODE_ENV=production NODE_OPTIONS=--max-old-space-size=16384 \
    PUBLIC_URL=$PUBLIC_URL STATIC_URL=$PUBLIC_URL REACT_APP_PUBLIC_URL=$PUBLIC_URL \
    pnpm rsbuild build

FROM nginx:1.29-alpine
COPY --from=builder /plasmic/platform/wab/build /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
