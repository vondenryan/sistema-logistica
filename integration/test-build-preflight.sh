#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT
export TEST_REAL_NODE="$(command -v node)"
export TEST_MAVEN_MARKER="$scratch/maven-called"

cat > "$scratch/node" <<'EOF'
#!/usr/bin/env bash
case "$1:$2" in
  '-p:process.versions.node') echo "$TEST_NODE_VERSION" ;;
  -e:*) exec "$TEST_REAL_NODE" -e "Object.defineProperty(process.versions, 'node', {value: process.env.TEST_NODE_VERSION}); $2" ;;
  *) exec "$TEST_REAL_NODE" "$@" ;;
esac
EOF
cat > "$scratch/mvn" <<'EOF'
#!/usr/bin/env bash
touch "$TEST_MAVEN_MARKER"
exit 42
EOF
chmod +x "$scratch/node" "$scratch/mvn"

run_build() {
  WSL_DISTRO_NAME=Ubuntu TEST_NODE_VERSION="$1" PATH="$scratch:$PATH" MAVEN="$scratch/mvn" \
    bash "$root/integration/build.sh"
}

for old in 18.20.8 22.22.1 24.14.0; do
  status=0
  output="$(run_build "$old" 2>&1)" || status=$?
  [[ "$status" == 1 && "$output" == *"Node $old incompatível"* && ! -e "$TEST_MAVEN_MARKER" ]] ||
    { echo "O preflight deveria rejeitar Node $old antes do Maven. Saída: $output" >&2; exit 1; }
done

for supported in 22.22.2 24.15.0 26.0.0; do
  rm -f -- "$TEST_MAVEN_MARKER"
  status=0
  run_build "$supported" || status=$?
  [[ "$status" == 42 && -e "$TEST_MAVEN_MARKER" ]] ||
    { echo "O preflight deveria permitir Node $supported." >&2; exit 1; }
done
echo "Preflight do build no WSL passou."
