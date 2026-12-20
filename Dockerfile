FROM node:22-bookworm-slim AS workspace

ENV COREPACK_HOME=/usr/local/share/corepack

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/* \
    && corepack enable \
    && corepack prepare pnpm@10.13.1 --activate

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/backend/package.json apps/backend/package.json
COPY apps/frontend/package.json apps/frontend/package.json
COPY packages/database/package.json packages/database/package.json
RUN pnpm install --frozen-lockfile --config.enable-pre-post-scripts=false

FROM workspace AS backend
COPY apps/backend/ apps/backend/
COPY packages/database/ packages/database/
RUN pnpm --filter @bksp/inventie-backend build
ENV NODE_ENV=production
USER node
CMD ["pnpm", "--filter", "@bksp/inventie-backend", "start"]

FROM workspace AS frontend
COPY apps/frontend/ apps/frontend/
ARG API_ORIGIN=http://backend:3002
ENV API_ORIGIN=$API_ORIGIN NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @bksp/inventie-frontend build \
    && chown -R node:node apps/frontend/.next
ENV NODE_ENV=production
USER node
CMD ["pnpm", "--filter", "@bksp/inventie-frontend", "start", "--hostname", "0.0.0.0"]
