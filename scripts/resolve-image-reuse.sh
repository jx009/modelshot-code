#!/usr/bin/env bash
# Resolve immutable input tags to digests. A missing image is a normal cache miss.
set -euo pipefail
: "${IMAGE:?}" "${GITHUB_OUTPUT:?}" "${GITHUB_REF:?}" "${GITHUB_EVENT_NAME:?}"
case "$1" in
  tools|animation-render|speech-review) role="$1" ;;
  *) exit 2 ;;
esac
[[ "$2" =~ ^[0-9a-f]{64}$ ]] || { echo 'Missing image input fingerprint' >&2; exit 1; }
# Limit reuse to one week. Dispatches and release tags run the build path.
tag="$role-input-$(date -u +%G%V)-$2"
if [[ "$GITHUB_REF" != refs/heads/main ]]; then exit 0; fi
echo "cache_tag=$tag" >> "$GITHUB_OUTPUT"
if [[ "$GITHUB_EVENT_NAME" != push ]]; then exit 0; fi
manifest=$(mktemp)
trap 'rm -f "$manifest"' EXIT
if ! docker buildx imagetools inspect --raw "$IMAGE:$tag" > "$manifest"; then
  echo "No reusable $role image"
  exit 0
fi
# Resolve and validate the same raw bytes so a moving tag cannot switch the
# image between verification and publication. Only the digest crosses jobs.
if ! digest=$(python3 - "$manifest" "$role" <<'PY'
import hashlib, json, pathlib, sys
data = pathlib.Path(sys.argv[1]).read_bytes()
manifest = json.loads(data)
if manifest.get("schemaVersion") != 2:
    sys.exit(1)
if sys.argv[2] == "tools":
    platforms = {m.get("platform", {}).get("architecture") for m in manifest.get("manifests", [])
                 if m.get("platform", {}).get("os") == "linux"}
    if platforms != {"amd64", "arm64"}:
        sys.exit(1)
elif not manifest.get("config", {}).get("digest") or not manifest.get("layers"):
    sys.exit(1)
print("sha256:" + hashlib.sha256(data).hexdigest())
PY
); then
  echo "Unexpected $role manifest, rebuilding"
  exit 0
fi
if [[ "$role" == tools ]]; then
  # Only reuse a signed dual-architecture index from this workflow.
  if ! cosign verify --certificate-identity="https://github.com/${GITHUB_WORKFLOW_REF:?}" \
       --certificate-oidc-issuer=https://token.actions.githubusercontent.com "$IMAGE@$digest" >/dev/null 2>&1; then
    echo "Missing verified multi-arch tools image, rebuilding"
    exit 0
  fi
fi
echo "Reusing $role at $digest"
echo "digest=$digest" >> "$GITHUB_OUTPUT"
