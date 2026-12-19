# The Kiln server of your own (Kiln Tracker FR-30). Build it from the root of the repo:
#   docker build -f server/Dockerfile -t kiln-server .
# The GHCR release also packages the portable web app:
#   docker build -f server/Dockerfile --target self-hosted -t kiln-server .
# Or run it with Postgres: docker compose -f server/compose.yaml up
# esbuild bundles the server and each dependency into one file, so the image has no node_modules.
FROM node:24.11.1-bookworm-slim AS source
WORKDIR /kiln
RUN corepack enable
COPY . .

FROM source AS build
RUN pnpm install --frozen-lockfile --filter "@kiln/server..."
RUN pnpm --filter @kiln/server bundle
# The bundle has no node_modules, so the image gets the files of the Benchdog dashboard here.
RUN cp -rL server/node_modules/@benchdog-ts/dashboard/dist /kiln/dashboard

FROM source AS frontend-build
RUN pnpm install --frozen-lockfile --filter "kiln..."
RUN KILN_CSP=header KILN_SERVER=/identity KILN_TRACKER_SERVER=/api pnpm --filter kiln build
RUN node scripts/check-pwa.mjs app/dist --csp-header

FROM node:24.11.1-bookworm-slim AS api
WORKDIR /kiln
COPY --from=build /kiln/server/dist/main.mjs ./main.mjs
COPY --from=build /kiln/dashboard ./dashboard
ENV NODE_ENV=production PORT=3000 KILN_BENCHDOG_DASHBOARD_DIR=/kiln/dashboard
EXPOSE 3000
USER node
CMD ["node", "main.mjs"]

FROM api AS self-hosted
COPY --from=frontend-build /kiln/app/dist ./frontend

# Railway and Docker Compose use the default target, which builds only the API.
FROM api AS server
