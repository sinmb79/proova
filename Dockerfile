FROM node:20-alpine AS base
RUN corepack enable && corepack prepare pnpm@9 --activate
WORKDIR /app

# Install dependencies
FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* ./
COPY packages/core/package.json packages/core/
COPY packages/api/package.json packages/api/
RUN pnpm install --frozen-lockfile || pnpm install

# Build
FROM deps AS build
COPY tsconfig.base.json ./
COPY prisma ./prisma
COPY packages/core ./packages/core
COPY packages/api ./packages/api
RUN pnpm db:generate
RUN pnpm build

# API target
FROM base AS api
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/core/dist ./packages/core/dist
COPY --from=build /app/packages/core/package.json ./packages/core/
COPY --from=build /app/packages/api/dist ./packages/api/dist
COPY --from=build /app/packages/api/package.json ./packages/api/
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/package.json ./
EXPOSE 3000
CMD ["node", "packages/api/dist/server.js"]

# Worker target — includes python3 for ReproducibilityChecker sandbox
FROM base AS worker
RUN apk add --no-cache python3 py3-pip py3-numpy
# NOTE: Lean4 binary not in Alpine repos. For MATH/Lean4 verification,
# mount or install elan/lean4 separately. The CounterexampleSearcher
# works without Lean4.
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/core/dist ./packages/core/dist
COPY --from=build /app/packages/core/package.json ./packages/core/
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/package.json ./
CMD ["node", "packages/core/dist/workers/verificationWorker.js"]
