# syntax=docker/dockerfile:1.7

FROM node:22-bookworm-slim AS base

WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

FROM base AS deps

ENV NODE_ENV=development
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm \
  npm ci --prefer-offline --fetch-retries=10 --fetch-retry-factor=2 \
    --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=180000 \
    --fetch-timeout=600000 --maxsockets=5

FROM deps AS build

COPY prisma ./prisma
COPY prisma.config.ts ./
COPY tsconfig*.json ./
COPY src ./src
RUN DATABASE_URL="postgresql://postgres:postgres@localhost:5432/pmeat_build?schema=public" npm run build

FROM deps AS prod-deps

RUN npm prune --omit=dev && npm cache clean --force

FROM base AS runtime

COPY package*.json ./
COPY --from=prod-deps /app/node_modules ./node_modules

COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts ./prisma.config.ts
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma

EXPOSE 3000

CMD ["npm", "start"]
