#!/bin/sh
# Start everything on this machine under https://localhost:8443 with throw-away secrets and data,
# ask every service for something, and take it all down again.
set -eu
cd "$(dirname "$0")"
export DOMAIN=localhost HTTP_PORT=8080 HTTPS_PORT=8443 GOOGLE_CLIENT_ID=
export POSTGRES_PASSWORD=smoke JWT_SECRET=smoke-smoke-smoke-smoke-smoke-smoke
export SERVICE_TOKEN=smoke-token-smoke-token-smoke-token
# Local names, so the smoke build never stands in for images pulled from the registry.
export IMAGES=tank-battle-smoke TAG=local
compose() { docker compose --env-file /dev/null -p tank-battle-smoke "$@"; }
trap 'code=$?; [ $code = 0 ] || compose logs --tail 40; compose down -v >/dev/null 2>&1; exit $code' EXIT
compose up --build --detach --wait --wait-timeout 180

# expect <name> <pattern> <curl args...>: one request through Caddy; on failure say which step,
# the curl error or HTTP status, and the start of the answer (grep -q alone fails silently).
fail() { echo "SMOKE FAILED: $1" >&2; shift; for line in "$@"; do echo "  $line" >&2; done; exit 1; }
expect() {
  name=$1 pattern=$2; shift 2
  out=$(curl -ksS --max-time 20 -w '\n[http %{http_code}]' "$@" 2>&1) || fail "$name" "curl failed: $out"
  printf '%s' "$out" | grep -q -- "$pattern" ||
    fail "$name" "expected: $pattern" "got: $(printf '%s' "$out" | head -c 500)"
  echo "ok: $name"
}
base=https://localhost:8443
# The game server refuses clients of another protocol version, so ask the source which one is current.
version=$(sed -n 's/^export const PROTOCOL_VERSION = \([0-9][0-9]*\);.*/\1/p' ../packages/protocol/src/messages.ts)
[ -n "$version" ] || fail "protocol: PROTOCOL_VERSION not found in packages/protocol/src/messages.ts"
expect "web: index page" '<title>' "$base/"
expect "web: privacy policy" 'mailto:' "$base/privacy.html"
expect "game: /ws/health" '"ok":true' "$base/ws/health"
expect "api: /api/health" '"ok":true' "$base/api/health"
expect "api: guest sign-in (needs the database)" '"rating":1000' -X POST "$base/api/auth/guest"
expect "game: create a room" sessionId -X POST -H 'content-type: application/json' \
  -d "{\"v\":$version,\"name\":\"Smoke\"}" "$base/ws/matchmake/create/battle"
expect "caddy: /api/internal is blocked" '\[http 404\]' -X POST "$base/api/internal/matches"
echo "Everything answers."
