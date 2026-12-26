# The PWA of the local Q/A stack (compose.local.yaml): a production build, because only a
# production build has the head with the server URLs (`pwaHead` of app/vite-pwa.mjs).
FROM node:24.11.1-bookworm-slim AS build
WORKDIR /kiln
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile --filter "kiln..."
ARG KILN_SERVER
ARG KILN_TRACKER_SERVER
ARG KILN_BASE=/
ENV KILN_SERVER=$KILN_SERVER KILN_TRACKER_SERVER=$KILN_TRACKER_SERVER KILN_BASE=$KILN_BASE
RUN pnpm --filter "kiln..." run build
RUN node scripts/check-pwa.mjs app/dist

FROM nginx:1.29-alpine
COPY qa-local/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /kiln/app/dist /usr/share/nginx/html
