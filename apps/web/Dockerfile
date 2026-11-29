# Build context: repository root.  docker build -f apps/web/Dockerfile .
FROM node:24-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY apps/glasses/package.json apps/glasses/
COPY packages/brand/package.json packages/brand/
COPY packages/core/package.json packages/core/
COPY packages/glass-format/package.json packages/glass-format/
RUN pnpm install --frozen-lockfile --filter @soba/web... --filter @soba/glasses...

FROM deps AS build
COPY tsconfig.base.json ./
COPY packages ./packages
COPY apps/web ./apps/web
COPY apps/glasses ./apps/glasses
# NEXT_PUBLIC_* values are baked in at build time; pass them as Coolify build args.
ARG NEXT_PUBLIC_API_ORIGIN
ARG NEXT_PUBLIC_SITE_ORIGIN
ARG NEXT_PUBLIC_REOWN_PROJECT_ID
ENV NEXT_PUBLIC_API_ORIGIN=$NEXT_PUBLIC_API_ORIGIN \
    NEXT_PUBLIC_SITE_ORIGIN=$NEXT_PUBLIC_SITE_ORIGIN \
    NEXT_PUBLIC_REOWN_PROJECT_ID=$NEXT_PUBLIC_REOWN_PROJECT_ID
RUN test -n "$NEXT_PUBLIC_SITE_ORIGIN" && test -n "$NEXT_PUBLIC_API_ORIGIN"
# The glasses plugin, the same build as the .ehpk, served at /plugin/index.html so anyone can open
# the real lens in the Even Hub simulator with one command (it pairs or tries over its own socket).
RUN VITE_API_ORIGIN=$NEXT_PUBLIC_API_ORIGIN VITE_WEB_ORIGIN=$NEXT_PUBLIC_SITE_ORIGIN \
    pnpm --filter @soba/glasses exec vite build --base /plugin/ --outDir ../web/public/plugin --emptyOutDir
RUN pnpm --filter @soba/web build

FROM node:24-alpine AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3210
WORKDIR /app
# Standalone output does not include static assets or public/; copy them in.
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3210
CMD ["node", "apps/web/server.js"]
