# The API and the website for any host that runs containers (NFR-MNT-003):
#
#   docker build --file docker/Dockerfile --target api --tag studio-api .
#   docker build --file docker/Dockerfile --target web --tag studio-web \
#     --build-arg API_ORIGIN=http://the-api:4000 .
#
# Settings are given when it starts, as in docs/migration-to-paid.md. No secret goes in here.
FROM node:24-alpine AS build
WORKDIR /studio
RUN npm install --global pnpm@12.30.1
COPY . .
RUN pnpm install --frozen-lockfile
# Where the website finds the API. Next.js writes it into the build.
ARG API_ORIGIN=http://localhost:4000
ENV API_ORIGIN=$API_ORIGIN TURBO_TELEMETRY_DISABLED=1 NEXT_TELEMETRY_DISABLED=1
RUN pnpm exec turbo run build --filter=@studio/api --filter=@studio/web
RUN rm -rf apps/web/.next/cache && pnpm --filter @studio/web deploy --prod --legacy /out/web

# Only what the API needs to run. Its own packages stay where they are, because Node runs
# TypeScript everywhere but in node_modules.
FROM build AS api-files
RUN rm -rf node_modules */node_modules */*/node_modules apps/web packages/ui packages/config e2e \
  && pnpm install --prod --frozen-lockfile --filter '@studio/api...'

FROM node:24-alpine AS run
ENV NODE_ENV=production
USER node

FROM run AS web
WORKDIR /web
COPY --from=build --chown=node /out/web .
COPY --from=build --chown=node /studio/apps/web/.next .next
COPY --from=build --chown=node /studio/apps/web/public public
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start"]

FROM run AS api
WORKDIR /studio/apps/api
COPY --from=api-files --chown=node /studio /studio
EXPOSE 4000
HEALTHCHECK --start-period=20s CMD wget -qO- http://localhost:4000/healthz || exit 1
CMD ["node", "dist/main.js"]
