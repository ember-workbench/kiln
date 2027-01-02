#!/usr/bin/env bash
set -eo pipefail

export KILN_BASE=/kiln/app/
export KILN_TRACKER_SERVER=https://kiln-api.ember-workbench.dev
export KILN_OTLP_ENDPOINT=https://otel.ember-workbench.dev

pnpm build
node scripts/check-guide.mjs docs-app/dist
node scripts/check-pwa.mjs app/dist
pnpm site
