#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
p1="$root/workspaces/pessoa-1"
p2="$root/workspaces/pessoa-2"
p3="$root/workspaces/pessoa-3"
out="$root/integration/artifacts"

if [[ -n "${WSL_DISTRO_NAME:-}" || -n "${WSL_INTEROP:-}" ]]; then
  node_path="$(command -v node || true)"
  npm_path="$(command -v npm || true)"
  if [[ -z "$node_path" || -z "$npm_path" || "$node_path" == /mnt/[a-zA-Z]/* ||
        "$npm_path" == /mnt/[a-zA-Z]/* || "$(node -p 'process.platform')" != linux ]]; then
    echo "Ative o Node 22 e o npm instalados no Ubuntu antes de compilar. Veja integration/README.md." >&2
    exit 1
  fi
  export npm_config_cache="${LOGISTICA_NPM_CACHE:-"$HOME/.cache/sistema-logistica/npm"}"
  export npm_config_script_shell=/bin/sh
fi

"${MAVEN:-mvn}" --batch-mode -f "$p2/backend/pom.xml" -Pintegration clean package -DskipTests
for frontend in "$p1/frontend" "$p2/frontend" "$p3/frontend"; do
  npm --prefix "$frontend" ci
done
npm --prefix "$p1/frontend" run build -- --mode integration --base /pedidos/
P2_FRONTEND_BASE=/frota/ npm --prefix "$p2/frontend" run build -- --mode integration
npm --prefix "$p3/frontend" run build:integration -- --base /entregas/

mkdir -p "$out/web"
install -m 644 "$p2/backend/target/pessoa2-backend-0.0.1-SNAPSHOT-integration.jar" "$out/app.jar"
install -m 644 "$root/integration/nginx.conf" "$out/nginx.conf"
install -m 644 "$root/integration/index.html" "$out/web/index.html"
install -m 644 "$root/workspaces/ui/fluxo.css" "$out/web/fluxo.css"
for app in pedidos frota entregas; do
  rm -rf "$out/web/$app"
done
cp -R "$p1/frontend/dist" "$out/web/pedidos"
cp -R "$p2/frontend/dist" "$out/web/frota"
cp -R "$p3/frontend/dist-integration" "$out/web/entregas"
