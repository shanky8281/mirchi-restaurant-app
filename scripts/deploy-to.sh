#!/usr/bin/env bash
# Sends a packed build (scripts/pack-build.sh) to one running app's /api/deploy and waits until it runs the new build.
# Usage: DEPLOY_SECRET=... scripts/deploy-to.sh <https://app.example.cl> <app.tar.gz> <build-id>
set -uo pipefail
url="${1%/}"; tgz="$2"; build="$3"
ua="Mozilla/5.0 (compatible; CasaAjiDeploy/1.0)"
t=$(($(date +%s) * 1000))
sig=$(printf '%s.%s' "$t" "$(sha256sum "$tgz" | cut -d' ' -f1)" | openssl dgst -sha256 -hmac "$DEPLOY_SECRET" -r | cut -d' ' -f1)
rm -f /tmp/deploy-resp.txt
code=$(curl -sS -o /tmp/deploy-resp.txt -w '%{http_code}' -m 300 -A "$ua" -X POST "$url/api/deploy" \
  -H "Content-Type: application/octet-stream" -H "X-Deploy-Time: $t" -H "X-Deploy-Signature: $sig" \
  -H "X-Deploy-Commit: ${GITHUB_SHA:-local}" -H "X-Deploy-Ref: ${GITHUB_REF_NAME:-local}" --data-binary "@$tgz")
echo "$url → HTTP $code: $(head -c 600 /tmp/deploy-resp.txt 2>/dev/null)"
case "$code" in
  200) ;;
  404) echo "::error::$url: /api/deploy no está activo (falta DEPLOY_SECRET en cPanel o la app aún no tiene esta versión)"; exit 1 ;;
  401) echo "::error::$url: la clave DEPLOY_SECRET de GitHub no coincide con la de cPanel"; exit 1 ;;
  428) echo "::error::$url: hay que hacer Run NPM Install en cPanel y volver a desplegar"; exit 1 ;;
  000) echo "::error::$url: no se pudo conectar (dominio, DNS o certificado SSL; ver el error de curl arriba)"; exit 1 ;;
  403|406) echo "::error::$url: el hosting bloqueó la conexión (pide a cPanelHost permitir POST a /api/deploy)"; exit 1 ;;
  *) echo "::error::$url: falló la actualización"; exit 1 ;;
esac
# New orders are pushed through requests that stay open about 40 s (src/lib/live.ts). Opens several at once, as the
# staff screens do, and checks that they end well and that the app still answers quickly meanwhile. Only informs.
check_hold() {
  local n=10 t sig i d; d=$(mktemp -d)
  t=$(($(date +%s) * 1000))
  sig=$(printf '%s.%s' "$t" "$(printf '' | sha256sum | cut -d' ' -f1)" | openssl dgst -sha256 -hmac "$DEPLOY_SECRET" -r | cut -d' ' -f1)
  for i in $(seq 1 $n); do
    curl -s -o /dev/null -w '%{http_code} %{time_total}\n' -m 90 -A "$ua" -H "X-Deploy-Time: $t" -H "X-Deploy-Signature: $sig" "$url/api/deploy?hold=$i" > "$d/$i" &
  done
  sleep 5
  echo "  con $n conexiones abiertas, otra página responde: $(curl -s -o /dev/null -w '%{http_code} en %{time_total} s' -m 60 -A "$ua" "$url/api/deploy?quick=1")"
  wait
  echo "  conexiones abiertas (código, segundos): $(cat "$d"/* | sort | uniq -c | tr -s ' ' | tr '\n' ';')"
}
# The app restarts itself; wait until it answers with the new build.
for i in $(seq 1 40); do
  sleep 4
  now=$(curl -s -m 20 -A "$ua" "$url/api/deploy?t=$i" | sed -n 's/.*"build":"\([^"]*\)".*/\1/p')
  if [ "$now" = "$build" ]; then echo "✓ $url ya corre $build"; [ -n "${CHECK_HOLD:-}" ] && check_hold; exit 0; fi
done
echo "::error::$url: se instaló, pero después de 2,5 minutos sigue corriendo la versión anterior ($now). En cPanel → Setup Node.js App: Stop App y luego Start App."
exit 1
