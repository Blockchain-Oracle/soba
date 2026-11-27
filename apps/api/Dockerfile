# Build context: repository root.  docker build -f apps/api/Dockerfile .
FROM node:24-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/brand/package.json packages/brand/
COPY packages/core/package.json packages/core/
COPY packages/glass-format/package.json packages/glass-format/
RUN pnpm install --frozen-lockfile --filter @soba/api...

FROM deps AS runner
COPY tsconfig.base.json ./
COPY packages ./packages
COPY apps/api ./apps/api
ENV NODE_ENV=production PORT=8787
EXPOSE 8787
USER node
WORKDIR /repo/apps/api
CMD ["node", "--import", "tsx", "src/index.ts"]
