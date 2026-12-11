# syntax=docker/dockerfile:1
# ImmXrsive platform: one image for any host. Build once, then give every setting at run time:
#   docker build -t immxrsive-platform .
#   docker run --env-file .env -p 3000:3000 immxrsive-platform            # the web app
#   docker run --env-file .env immxrsive-platform migrate                   # apply database migrations
# No secret is read during the build. See docs/hosting.md for every setting.

ARG NODE_VERSION=22

# Node 22 LTS (22.13 or newer: pdfjs-dist requires it).

# 1. Dependencies (with dev tools, needed to build)
FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# 2. Build the standalone server and the migration runner
FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build \
 && npx esbuild scripts/migrate.ts --bundle --platform=node --format=esm --target=node22 \
      --outfile=dist/migrate.mjs --log-level=warning \
      "--banner:js=import { createRequire } from 'module'; const require = createRequire(import.meta.url);"

# 3. Runtime: only the standalone server, static files, migrations and the runner
FROM node:${NODE_VERSION}-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/drizzle ./drizzle
COPY --from=build --chown=node:node /app/dist/migrate.mjs ./migrate.mjs
COPY --chown=node:node docker-entrypoint.sh ./docker-entrypoint.sh
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["server"]
