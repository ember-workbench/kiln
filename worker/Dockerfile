# The auth worker as a Node process (Railway). Build it from the root of the repo:
#   docker build -f worker/Dockerfile -t kiln-worker .
# esbuild bundles the worker into one file, so the image has no node_modules.
FROM node:24.11.1-bookworm-slim AS build
WORKDIR /kiln
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile --filter "@kiln/worker..."
RUN pnpm --filter @kiln/worker bundle

FROM node:24.11.1-bookworm-slim
WORKDIR /kiln
COPY --from=build /kiln/worker/dist/main.mjs ./main.mjs
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
USER node
CMD ["node", "main.mjs"]
