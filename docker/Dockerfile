# The API and the website for any host that runs containers (NFR-MNT-003):
#
#   docker build --file docker/Dockerfile --target api --tag studio-api .
#   docker build --file docker/Dockerfile --target web --tag studio-web \
#     --build-arg API_ORIGIN=http://the-api:4000 .
#
# Settings are given when it starts, as in docs/migration-to-paid.md. No secret goes in here.
# Both run without an administrator's rights, and with a disk that cannot be written to.
# `scripts/studio.sh start` starts everything at once.
FROM node:24-alpine AS build
WORKDIR /studio
RUN npm install --global pnpm@12.30.1
COPY . .
RUN pnpm install --frozen-lockfile
# Where the website finds the API. Next.js writes it into the build.
ARG API_ORIGIN=http://localhost:4000
ENV API_ORIGIN=$API_ORIGIN FOR_CONTAINER=1 TURBO_TELEMETRY_DISABLED=1 NEXT_TELEMETRY_DISABLED=1
RUN pnpm exec turbo run build --filter=@studio/api --filter=@studio/web

# Only what the API needs to run. Its own packages stay where they are, because Node runs
# TypeScript everywhere but in node_modules.
FROM build AS api-files
RUN rm -rf node_modules */node_modules */*/node_modules apps/web packages/ui packages/config e2e \
  && pnpm install --prod --frozen-lockfile --filter '@studio/api...'

FROM node:24-alpine AS run
# The newest repairs of the system, and no npm or yarn: neither is needed to run, and both bring
# packages of their own that would need updates.
RUN apk upgrade --no-cache \
  && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx \
    /usr/local/bin/corepack /opt/yarn* /usr/local/bin/yarn* \
  && mkdir /shared && chown node /shared
ENV NODE_ENV=production
USER node

FROM run AS web
WORKDIR /studio
COPY --from=build /studio/apps/web/.next/standalone .
COPY --from=build /studio/apps/web/.next/static apps/web/.next/static
COPY --from=build /studio/apps/web/public apps/web/public
ENV PORT=3000 HOSTNAME=0.0.0.0
EXPOSE 3000
HEALTHCHECK --start-period=20s CMD wget -qO /dev/null http://127.0.0.1:3000/no-connection.html || exit 1
CMD ["node", "apps/web/server.js"]

FROM run AS api
WORKDIR /studio/apps/api
COPY --from=api-files /studio /studio
EXPOSE 4000
HEALTHCHECK --start-period=20s CMD wget -qO /dev/null http://127.0.0.1:4000/healthz || exit 1
CMD ["node", "dist/main.js"]
