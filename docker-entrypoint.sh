#!/bin/sh
# "server" (default) starts the web app; "migrate" applies database migrations and exits.
set -e
case "$1" in
  server) exec node server.js ;;
  migrate) exec node migrate.mjs ;;
  *) exec "$@" ;;
esac
