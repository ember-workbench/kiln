# Build the existing PWA once; browser URLs resolve from the installation's origin.
FROM node:24.11.1-bookworm-slim AS build
WORKDIR /kiln
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig*.json ./
COPY packages ./packages
COPY app ./app
COPY frontend ./frontend
COPY scripts/check-pwa.mjs ./scripts/check-pwa.mjs
RUN pnpm install --frozen-lockfile --filter "kiln..."
RUN KILN_CSP=header KILN_SERVER=/identity KILN_TRACKER_SERVER=/api pnpm --filter kiln build
RUN node scripts/check-pwa.mjs app/dist --csp-header

FROM nginx/nginx-unprivileged:stable-alpine@sha256:46616058d7d2fc49ef4c690a474cff668ad5a97e161e1e76b71d66a764c24330
COPY --from=build /kiln/app/dist /usr/share/nginx/html
COPY frontend/nginx.conf /etc/nginx/nginx.conf
COPY --from=build /kiln/frontend/default.conf.template /etc/nginx/templates/default.conf.template
ENV NGINX_ENVSUBST_OUTPUT_DIR=/tmp NGINX_ENVSUBST_FILTER=^KILN_
EXPOSE 3000
