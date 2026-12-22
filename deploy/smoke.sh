#!/bin/sh
# Start everything on this machine under https://localhost:8443 with throw-away secrets and data,
# ask every service for something, and take it all down again.
set -eu
cd "$(dirname "$0")"
export DOMAIN=localhost HTTP_PORT=8080 HTTPS_PORT=8443 GOOGLE_CLIENT_ID=
export POSTGRES_PASSWORD=smoke JWT_SECRET=smoke-smoke-smoke-smoke-smoke-smoke
export SERVICE_TOKEN=smoke-token-smoke-token-smoke-token
compose() { docker compose --env-file /dev/null -p tank-battle-smoke "$@"; }
trap 'code=$?; [ $code = 0 ] || compose logs --tail 40; compose down -v >/dev/null 2>&1; exit $code' EXIT
compose up --build --detach --wait --wait-timeout 180

get() { curl -ksS --fail-with-body "https://localhost:8443$1"; }
status() { curl -ks -o /dev/null -w '%{http_code}' -X POST "https://localhost:8443$1"; }
get / | grep -q '<title>'
get /ws/health | grep -q '"ok":true'
get /api/health | grep -q '"ok":true'
curl -ksS -X POST https://localhost:8443/api/auth/guest | grep -q '"rating":1000'
curl -ksS -X POST -H 'content-type: application/json' -d '{"v":1,"name":"Smoke"}' \
  https://localhost:8443/ws/matchmake/create/battle | grep -q sessionId
[ "$(status /api/internal/matches)" = 404 ]
echo "Everything answers."
