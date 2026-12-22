ARG NODE_IMAGE=node:22.23.2-bookworm-slim
ARG NEXT_DEPLOYMENT_ID
FROM ${NODE_IMAGE} AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_ANIMATION_FRAME_BUDGET
ENV NEXT_PUBLIC_ANIMATION_FRAME_BUDGET=$NEXT_PUBLIC_ANIMATION_FRAME_BUDGET
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

FROM base AS build
# Baked into static pages, so they are build-time only. Defaults: https://letaidraw.cn, no ICP number.
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_ICP_NUMBER
ENV NEXT_PUBLIC_ICP_NUMBER=$NEXT_PUBLIC_ICP_NUMBER
COPY package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/root/.npm NODE_OPTIONS=--use-env-proxy npm ci --no-audit --no-fund
COPY . .
ARG NEXT_DEPLOYMENT_ID
ENV NEXT_DEPLOYMENT_ID=$NEXT_DEPLOYMENT_ID
ARG NEXT_STATIC_ASSET_NAMESPACE
ENV NEXT_STATIC_ASSET_NAMESPACE=$NEXT_STATIC_ASSET_NAMESPACE
# Building never needs a live database or deployment credentials.
RUN --mount=type=cache,target=/app/.next/cache,sharing=locked \
    npm run build && NODE_OPTIONS=--use-env-proxy npm prune --omit=dev --no-audit --no-fund

FROM base AS runtime
ENV NODE_ENV=production PORT=3000 C2PA_ENABLED=0
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json /app/next.config.js /app/prisma.config.ts ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/demo-assets ./demo-assets
COPY --from=build --chown=node:node /app/src ./src
COPY --from=build --chown=node:node /app/messages ./messages
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/scripts/ops.mjs /app/scripts/make-admin.js /app/scripts/seed-demo-assets.mjs /app/scripts/demo-assets-lib.mjs /app/scripts/demo-assets.manifest.json /app/scripts/generate-demo-models.mjs ./scripts/
COPY --from=build --chown=node:node /app/docker/create-bucket.mjs ./docker/create-bucket.mjs
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/modelshot
COPY --from=build --chown=node:node /app/.next ./.next
ARG NEXT_DEPLOYMENT_ID
ENV NEXT_DEPLOYMENT_ID=$NEXT_DEPLOYMENT_ID
ARG NEXT_STATIC_ASSET_NAMESPACE
ENV NEXT_STATIC_ASSET_NAMESPACE=$NEXT_STATIC_ASSET_NAMESPACE
USER node
EXPOSE 3000
ENTRYPOINT ["modelshot"]
CMD ["web"]
