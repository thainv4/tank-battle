# syntax=docker/dockerfile:1
# One image per service: build with `--target game`, `api`, `migrate` or `web`.
FROM node:24-slim AS source
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm --version
# What pnpm downloads goes to cache mounts below, so that it does not end up in the images.

# ---- Game server: runs its TypeScript as it is ----
FROM source AS game-deps
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    --mount=type=cache,id=pnpm-metadata,target=/root/.cache/pnpm \
    pnpm install --frozen-lockfile --prod --filter "@tank/server..." --store-dir /pnpm-store

FROM node:24-slim AS game
WORKDIR /app/apps/server
COPY --from=game-deps /app /app
RUN mkdir /records && chown node:node /records
VOLUME /records
USER node
ENV NODE_ENV=production RECORD_DIR=/records
CMD ["node", "src/main.ts"]

# ---- Account service: compiled, because Node cannot run decorators ----
FROM source AS api-build
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    --mount=type=cache,id=pnpm-metadata,target=/root/.cache/pnpm \
    pnpm install --frozen-lockfile --filter tank-battle --filter "@tank/api..." --store-dir /pnpm-store
RUN pnpm --filter @tank/api build

# Brings the database up to date, then ends.
FROM api-build AS migrate
WORKDIR /app/apps/api
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

FROM source AS api-deps
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    --mount=type=cache,id=pnpm-metadata,target=/root/.cache/pnpm \
    pnpm install --frozen-lockfile --prod --ignore-scripts --filter "@tank/api..." --store-dir /pnpm-store

FROM node:24-slim AS api
WORKDIR /app/apps/api
COPY --from=api-deps /app /app
COPY --from=api-build /app/apps/api/dist dist
USER node
ENV NODE_ENV=production
CMD ["node", "dist/src/main.js"]

# ---- The game's page, and the only door to everything else ----
FROM source AS web-build
ARG GOOGLE_CLIENT_ID=
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    --mount=type=cache,id=pnpm-metadata,target=/root/.cache/pnpm \
    pnpm install --frozen-lockfile --filter tank-battle --filter "@tank/client..." --store-dir /pnpm-store
RUN VITE_GOOGLE_CLIENT_ID="$GOOGLE_CLIENT_ID" pnpm --filter @tank/client build

FROM caddy:2-alpine AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=web-build /app/apps/client/dist /srv
