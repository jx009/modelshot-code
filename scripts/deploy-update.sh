#!/bin/sh
# Update a healthy installation. Never source the deployment env as shell code.
set +x
set -eu
cd "$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
compose() { docker compose --env-file .env.production -f compose.prod.yaml --profile office-import --profile video "$@"; }
fail() { echo "$*" >&2; exit 1; }
started=$(date +%s)
phase=$started
timing() {
  now=$(date +%s)
  printf '%s: %ss (total %ss)\n' "$1" "$((now - phase))" "$((now - started))"
  phase=$now
}

pull=yes
tools=no
for option in "$@"; do
  case "$option" in
    --local) pull=no ;;
    --tools) tools=yes ;;
    *) echo 'Usage: sh scripts/deploy-update.sh [--local] [--tools]' >&2; exit 2 ;;
  esac
done

# Interpolate with Compose so quotes, shell overrides and empty values agree
# with the actual deployment. Only keep the image names and remote/local flag.
environment=$(compose config --environment)
images=$(printf '%s\n' "$environment" | awk '
  /^(MODELSHOT_IMAGE|MODELSHOT_TOOLS_IMAGE|CREATION_EXPORT_IMAGE|ANIMATION_RENDER_IMAGE)=./ {print}
  /^ANIMATION_RENDER_URL=./ && !/^ANIMATION_RENDER_URL=http:\/\/animation-render:8094\/?$/ {print "remote=yes"}
  /^ANIMATION_RENDER_KEY=/ && length($0) >= length("ANIMATION_RENDER_KEY=") + 32 {print "render_key=yes"}
')
unset environment
image() { printf '%s\n' "$images" | sed -n "s/^$1=//p"; }
app_image=$(image MODELSHOT_IMAGE)
export_image=$(image CREATION_EXPORT_IMAGE)
render_image=$(image ANIMATION_RENDER_IMAGE)
if [ -n "$(image remote)" ]; then render_image=; fi
app_image=${app_image:-modelshot:prod}
running=$(compose ps --status running --format '{{.Service}}={{.Health}}')
for service in postgres redis storage; do
  printf '%s\n' "$running" | grep -qx "$service=healthy" ||
    fail "Existing $service must be healthy. Check compose ps before updating."
done

# All application processes and migrate share the web image.
set -- worker creation-worker creation-language
if [ -n "$export_image" ] || printf '%s\n' "$running" | grep -q '^creation-export='; then
  set -- "$@" creation-export
fi
if [ -n "$render_image" ]; then
  [ -n "$(image render_key)" ] || fail 'Local renderer requires a key of at least 32 characters.'
  [ -s docker/animation-render/seccomp.json ] || fail 'Missing renderer seccomp.json'
  set -- "$@" animation-render
fi
if [ "$tools" = yes ]; then set -- "$@" tools; fi
echo "Update targets: $* web"
timing 'Preflight'
if [ "$pull" = yes ]; then
  # Only pull one copy of the shared image. Fetch all optional images before
  # changing the database or replacing any live container.
  compose pull web
  for target in "$@"; do
    case "$target" in
      creation-export) if [ -n "$export_image" ] && [ "$export_image" != "$app_image" ]; then compose pull "$target"; fi ;;
      animation-render|tools) compose pull "$target" ;;
    esac
  done
fi
# --local must fail early on a missing image as well.
deployment_id() {
  metadata=$(docker image inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$1") || return 1
  printf '%s\n' "$metadata" | sed -n 's/^NEXT_DEPLOYMENT_ID=//p'
}
app_id=$(deployment_id "$app_image")
if [ -n "$export_image" ] && [ "$export_image" != "$app_image" ]; then
  export_id=$(deployment_id "$export_image")
  [ -n "$app_id" ] && [ "$app_id" = "$export_id" ] ||
    fail 'Web and export are different releases. Wait for the full CI release or pin matching tags.'
fi
if [ -n "$render_image" ]; then
  docker image inspect --format '{{.Id}}' "$render_image" >/dev/null
fi
if [ "$tools" = yes ]; then
  tools_image=$(image MODELSHOT_TOOLS_IMAGE)
  docker image inspect --format '{{.Id}}' "${tools_image:-modelshot-tools:prod}" >/dev/null
fi
timing 'Images'
echo 'Applying pending migrations'
compose run --rm --no-deps --pull never migrate
timing 'Migrations'
# Keep the existing web container serving while long-running workers drain.
# Apply only backward-compatible database migrations during a rolling update.
echo 'Updating changed workers and selected services'
compose up -d --no-deps --no-build --pull never --wait "$@"
timing 'Workers and selected services'
compose up -d --no-deps --no-build --pull never --wait web
timing 'Web'
compose ps
