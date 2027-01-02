#!/usr/bin/env bash
# Starts the local Q/A stack of Kiln, the Benchdog dashboard and Lumberyard (compose.local.yaml),
# signed in with the real GitHub Apps on the Ember-Workbench org. See "Local Q/A" in AGENTS.md.
#
#   https://kiln.test                 Kiln PWA
#   https://kiln-api.test/benchdog/   Benchdog dashboard
#   https://lumberyard.test           Lumberyard
#
#   bash scripts/qa-local.sh                  # do it all
#   bash scripts/qa-local.sh --index <url>    # when KB_INDEX of Railway is a path, not a URL
#   bash scripts/qa-local.sh --lumberyard <dir>  # the Lumberyard checkout (default ../lumberyard)
#
# Settings: GH_USER, the gh account with access to the org (`gh auth token --user`), and
# DOCKER_HOST, when the Docker context of the shell is not the one to use.
#   bash scripts/qa-local.sh --check          # change nothing: show the state
#   bash scripts/qa-local.sh --down           # stop the stack (add --wipe to delete the data)
#   bash scripts/qa-local.sh --cleanup        # after the Q/A: stop the stack and remove the
#                                                # .test callback URLs from the production Apps
#
# The GitHub steps run in a cmux browser pane (scripts/qa-local-github.mjs). When GitHub asks
# for a sign-in, 2FA or the password, the script waits for you in that pane.
#
# Safe to run again: each step checks its own state first.
set -euo pipefail
export GH_PAGER=cat PAGER=cat

KILN=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
LUMBERYARD=$(cd "$KILN/.." && pwd)/lumberyard
ORG=Ember-Workbench
NAMES=(kiln.test kiln-api.test kiln-auth.test lumberyard.test)

CHECK=false DOWN=false WIPE=false CLEANUP=false INDEX=()
value() { [ $# -ge 2 ] && [ -n "$2" ] || { echo "qa-kiln-local: $1 needs a value" >&2; exit 2; }; }
while [ $# -gt 0 ]; do
  case "$1" in
    --check) CHECK=true ;;
    --down) DOWN=true ;;
    --wipe) WIPE=true ;;
    --cleanup) CLEANUP=true DOWN=true ;;
    --index) value "$@"; INDEX=(--index "$2"); shift ;;
    --lumberyard) value "$@"; LUMBERYARD=$(cd "$2" && pwd); shift ;;
    *) echo "qa-kiln-local: unknown option $1" >&2; exit 2 ;;
  esac
  shift
done

step() { printf '\n=== %s\n' "$*"; }
die() { echo "qa-kiln-local: $*" >&2; exit 1; }
node24() { volta run --node 24.11.1 node "$@"; }
compose() { docker compose --env-file "$KILN/.env.local" -f "$KILN/compose.local.yaml" "$@"; }

if $DOWN; then
  # Compose needs .env.local for the variables of the file. With no file, no stack runs.
  if [ -f "$KILN/.env.local" ]; then
    step "Stop the stack"
    if $WIPE; then compose down -v; else compose down; fi
  else
    echo "No .env.local: no stack to stop"
  fi
  if $CLEANUP; then
    step "Remove the .test callback URLs from the GitHub Apps"
    (cd "$KILN" && node24 scripts/qa-local-github.mjs --remove)
  fi
  exit 0
fi

step "1. Tools and checkouts"
for tool in docker volta mkcert railway gh cmux; do
  command -v "$tool" >/dev/null || die "install $tool"
done
docker info >/dev/null 2>&1 || die "Docker does not answer: start it, or set DOCKER_HOST"
railway whoami >/dev/null 2>&1 || die "run: railway login"
[ -r "$HOME/.config/kiln/app.json" ] || die "$HOME/.config/kiln/app.json (the Kiln App file) is missing"
[ -f "$KILN/compose.local.yaml" ] || die "$KILN has no compose.local.yaml"
[ -f "$LUMBERYARD/Dockerfile" ] || die "$LUMBERYARD is not a Lumberyard checkout"
echo "ok"

step "2. The .test names"
for name in "${NAMES[@]}"; do
  node24 -e "require('dns').promises.lookup('$name').then(a => process.exit(a.address === '127.0.0.1' ? 0 : 1), () => process.exit(1))" ||
    die "$name does not resolve to 127.0.0.1. Run: echo '127.0.0.1 ${NAMES[*]}' | sudo tee -a /etc/hosts"
done
echo "ok: ${NAMES[*]}"

step "3. The GitHub Apps on $ORG"
token=$(gh auth token ${GH_USER:+--user "$GH_USER"})
installed=$(GH_TOKEN=$token gh api "orgs/$ORG/installations?per_page=100" --jq '.installations[].app_slug')
missing=()
for app in kiln-github lumberyard-kb; do
  grep -qx "$app" <<<"$installed" || missing+=("$app")
done
if [ ${#missing[@]} -gt 0 ]; then
  echo "Not installed on $ORG: ${missing[*]}"
  if ! $CHECK; then
    # The install page has choices (the account, the repos), so you click Install yourself.
    for app in "${missing[@]}"; do
      cmux browser open "https://github.com/apps/$app/installations/new" --focus true >/dev/null
      echo "In the cmux browser pane: pick \"$ORG\", then Install. The script waits for it."
      for _ in $(seq 1 180); do
        GH_TOKEN=$token gh api "orgs/$ORG/installations?per_page=100" --jq '.installations[].app_slug' |
          grep -qx "$app" && break
        sleep 5
      done
      GH_TOKEN=$token gh api "orgs/$ORG/installations?per_page=100" --jq '.installations[].app_slug' |
        grep -qx "$app" || die "$app is still not installed on $ORG"
      echo "ok: $app is installed"
    done
  fi
else
  echo "ok: kiln-github and lumberyard-kb are installed"
fi

if $CHECK; then
  echo "The callback URLs: the run without --check adds them in a cmux browser pane."
else
  step "4. The .test callback URLs of the Apps (cmux browser)"
  echo "Each user of the production Apps gets these URLs too. Remove them after the Q/A: --cleanup"
  (cd "$KILN" && node24 scripts/qa-local-github.mjs)
fi

if $CHECK; then
  step "State"
  [ -f "$KILN/.env.local" ] && echo ".env.local: present" || echo ".env.local: missing"
  [ -f "$KILN/qa-local/certs/local.pem" ] && echo "certificate: present" || echo "certificate: missing"
  compose ps --format '{{.Service}} {{.Status}}' 2>/dev/null || true
  exit 0
fi

step "5. Secrets and certificate (.env.local, qa-local/certs)"
(cd "$KILN" && node24 scripts/qa-local-env.mjs --lumberyard "$LUMBERYARD" ${INDEX[@]+"${INDEX[@]}"})

step "6. Build and start the stack"
compose up --build --wait

step "7. Smoke"
(cd "$KILN" && node24 --use-system-ca scripts/qa-local-smoke.mjs)

step "8. Open the apps in cmux browser panes"
for url in https://kiln.test/ https://kiln-api.test/benchdog/ https://lumberyard.test/; do
  cmux browser open "$url" --focus false >/dev/null && echo "opened $url"
done
cat <<EOF

The stack runs. Stop it with: bash scripts/qa-local.sh --down
After the Q/A, stop it and remove the callback URLs with: bash scripts/qa-local.sh --cleanup
After a rebuild of the PWA, clear the site data of kiln.test (the service worker keeps old files).
EOF
