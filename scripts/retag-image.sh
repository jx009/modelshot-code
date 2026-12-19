#!/usr/bin/env bash
# Keep SHA tags available even when no build is needed.
set -euo pipefail
: "${IMAGE:?}" "${GITHUB_STEP_SUMMARY:?}"
role=${1:?}
digest=${2:?}
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || exit 2
case "$role" in
  tools) : "${TAGS:?}" ;;
  export|animation-render|speech-review)
    TAGS="$IMAGE:$role-sha-${GITHUB_SHA:?}"
    if [[ "${GITHUB_REF:?}" == refs/heads/main ]]; then
      TAGS+=$'\n'"$IMAGE:$role-latest"
    fi ;;
  *) exit 2 ;;
esac
args=()
while IFS= read -r tag; do
  [[ -z "$tag" ]] && continue
  [[ "$tag" == "$IMAGE:$role-"* ]] || exit 2
  args+=(--tag "$tag")
done <<< "$TAGS"
(( ${#args[@]} )) || exit 2
bash scripts/retry-registry.sh docker buildx imagetools create --prefer-index=false "${args[@]}" "$IMAGE@$digest"
echo "Published $role at $digest ($((${#args[@]} / 2)) tags)" >> "$GITHUB_STEP_SUMMARY"
