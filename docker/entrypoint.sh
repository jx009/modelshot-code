#!/bin/sh
set -eu

case "${1:-web}" in
  web) shift; exec node node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port "${PORT:-3000}" "$@" ;;
  worker) shift; exec node src/workers/main.mjs "$@" ;;
  migrate) shift; exec node node_modules/prisma/build/index.js migrate deploy "$@" ;;
  ops) shift; exec node scripts/ops.mjs "$@" ;;
  *) exec "$@" ;;
esac
