#!/usr/bin/env bash
# Ship the Kiln release stack and the three-pane stack: one command for the owner.
#
#   bash scripts/ship-three-pane.sh --check   # changes nothing: shows the state of each PR
#   bash scripts/ship-three-pane.sh           # merges each PR in order, then runs the release
#
# For each PR of STACK, in order, the script:
#   1. stops when the PR is closed and not merged, or when its head branch is not the expected one;
#   2. skips the PR when it is already merged;
#   3. sets its base to main when the PR below it is merged (GitHub does not do this, because the
#      branches stay);
#   4. waits until GitHub knows if the PR can merge, and stops on a conflict;
#   5. waits for the checks of its head commit, and stops when a check fails;
#   6. marks a draft ready for review;
#   7. merges it with a merge commit, at the head commit that the checks passed on.
# After the last PR, it runs the release script of the oss-release skill from the root of the repo.
#
# The script is safe to run again after a failure: each step looks at the state on GitHub first,
# and does only the steps that are not done. Use a merge commit, not a squash: each branch of the
# stack holds the branch below it, so a squash would give each next PR the same changes again.
#
# It needs `gh` with a token that can merge (`gh auth status`). It uses the `--jq` of gh.
set -euo pipefail

REPO="${KILN_REPO:-ember-workbench/kiln}"
RELEASE="${OSS_RELEASE:-$HOME/.claude/skills/oss-release/release.sh}"
# The time to wait for the checks of one PR, in seconds. CI (pnpm gate) takes about 20 minutes.
CHECKS_TIMEOUT="${CHECKS_TIMEOUT:-3600}"
POLL=30

# The stack, in the order of the merges: "<PR number> <head branch>".
STACK=(
  "52 release/joe/kiln-tracker-ladders"
  "53 feat/joe/demo-design-parity"
  "54 feat/joe/three-pane-tp0-decisions"
  "55 feat/joe/three-pane-tp1-shell"
  "56 feat/joe/three-pane-tp2-sidebar"
  "57 feat/joe/three-pane-tp3-pr-frame"
  "58 feat/joe/three-pane-tp4-stacks"
  "59 feat/joe/three-pane-tp5-tracker"
  "60 feat/joe/three-pane-tp6-livery-tokens"
  "61 feat/joe/three-pane-tp7-livery-source"
  "62 feat/joe/three-pane-tp8-white-label"
  "63 feat/joe/three-pane-tp9-demo-controls"
  "64 feat/joe/three-pane-tp10-parity"
  "69 feat/joe/three-pane-tp11-polish"
  "85 feat/joe/three-pane-tp12-graph"
  "86 feat/joe/three-pane-tp13-shell"
)

CHECK=0
RUN_RELEASE=1
usage() {
  sed -n '2,6p' "$0"
  echo
  echo "Options: --check (change nothing), --no-release (merge only), --repo <owner/name>"
}
while [ $# -gt 0 ]; do
  case "$1" in
    --check) CHECK=1 ;;
    --no-release) RUN_RELEASE=0 ;;
    --repo) REPO="$2"; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "ship: unknown option $1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

say() { printf '%s\n' "$*"; }
fail() { printf 'ship: STOP: %s\n' "$*" >&2; exit 1; }

command -v gh >/dev/null || fail "gh is not installed"
gh api "repos/$REPO" --jq .full_name >/dev/null || fail "gh cannot read $REPO (gh auth login)"

# One field of a PR, with the --jq of gh: `pr 52 .draft`.
pr() { gh api "repos/$REPO/pulls/$1" --jq "$2"; }

# The newest run of each check of a commit. CI can start two runs of one check on one commit (a
# push and a pull request), and its concurrency group cancels one of them: the newest run counts.
LATEST='[.check_runs | group_by(.name)[] | max_by(.id)]'
OK_CONCLUSIONS='["success", "skipped", "neutral"]'

# The state of the checks of a commit: pass, pending or fail. A commit with no check is pending:
# CI starts a run on each push, so no check yet means that the run did not start.
checks_of() {
  local sha="$1" counts bad running runs status statuses
  counts="$(gh api "repos/$REPO/commits/$sha/check-runs?per_page=100" --jq "$LATEST"' as $runs
    | "\([$runs[] | select(.status == "completed" and ([.conclusion] | inside('"$OK_CONCLUSIONS"') | not))]
        | length) \([$runs[] | select(.status != "completed")] | length) \($runs | length)"')"
  read -r bad running runs <<<"$counts"
  status="$(gh api "repos/$REPO/commits/$sha/status" --jq '.state')"
  statuses="$(gh api "repos/$REPO/commits/$sha/status" --jq '.total_count')"
  if [ "$bad" -gt 0 ] || { [ "$statuses" -gt 0 ] && [[ "$status" =~ ^(failure|error)$ ]]; }; then
    echo fail
  elif [ "$runs" -eq 0 ] && [ "$statuses" -eq 0 ]; then
    echo pending
  elif [ "$running" -gt 0 ] || { [ "$statuses" -gt 0 ] && [ "$status" = "pending" ]; }; then
    echo pending
  else
    echo pass
  fi
}

# The names of the checks of a commit that failed, for the message of a stop.
failed_checks() {
  gh api "repos/$REPO/commits/$1/check-runs?per_page=100" --jq "$LATEST"'[]
    | select(.status == "completed" and ([.conclusion] | inside('"$OK_CONCLUSIONS"') | not))
    | "\(.name): \(.conclusion) \(.html_url)"'
}

wait_checks() {
  local n="$1" sha="$2" state waited=0
  while :; do
    state="$(checks_of "$sha")"
    case "$state" in
      pass) say "  #$n: the checks of ${sha:0:7} pass"; return 0 ;;
      fail) failed_checks "$sha" >&2; fail "#$n: a check of ${sha:0:7} failed. Fix it, then run the script again." ;;
    esac
    [ "$waited" -ge "$CHECKS_TIMEOUT" ] && fail "#$n: the checks of ${sha:0:7} did not end in ${CHECKS_TIMEOUT}s. Run the script again later."
    say "  #$n: the checks of ${sha:0:7} run (${waited}s)"
    sleep "$POLL"; waited=$((waited + POLL))
  done
}

# Waits until GitHub knows if the PR can merge. Stops on a conflict.
wait_mergeable() {
  local n="$1" mergeable waited=0
  while :; do
    mergeable="$(pr "$n" '"\(.mergeable) \(.mergeable_state)"')"
    case "$mergeable" in
      "false "* | *" dirty")
        fail "#$n has a conflict with its base. Merge the base into its branch (no force push), push, then run the script again." ;;
      "true "*) return 0 ;;
    esac
    [ "$waited" -ge 300 ] && fail "#$n: GitHub did not compute the merge in 300s. Run the script again."
    sleep 5; waited=$((waited + 5))
  done
}

# ---- 1. The state of each PR. In --check mode, this is all that the script does. ----

say "Repo: $REPO"
say "PR    state    draft  base                                      checks   head"
problems=0
for entry in "${STACK[@]}"; do
  read -r n branch <<<"$entry"
  read -r state draft base head sha <<<"$(pr "$n" \
    '"\(if .merged then "merged" else .state end) \(.draft) \(.base.ref) \(.head.ref) \(.head.sha)"')"
  checks="-"
  [ "$state" = "open" ] && checks="$(checks_of "$sha")"
  printf '#%-4s %-8s %-6s %-41s %-8s %s\n' "$n" "$state" "$draft" "$base" "$checks" "$head@${sha:0:7}"
  if [ "$head" != "$branch" ]; then
    say "  #$n: the head branch is $head, not $branch"; problems=$((problems + 1))
  fi
  if [ "$state" = "closed" ]; then
    say "  #$n is closed and not merged"; problems=$((problems + 1))
  fi
  if [ "$checks" = "fail" ]; then
    failed_checks "$sha" | sed 's/^/  /'; problems=$((problems + 1))
  fi
done
if [ -f "$RELEASE" ]; then
  say "Release script: $RELEASE"
else
  say "Release script: $RELEASE is not on this computer"
  [ "$RUN_RELEASE" = 1 ] && problems=$((problems + 1))
fi

if [ "$CHECK" = 1 ]; then
  if [ "$problems" -gt 0 ]; then
    say "check: $problems problem(s). The merges would stop at the first one."
    exit 1
  fi
  say "check: no problem. Pending checks wait during the run. Nothing was changed."
  exit 0
fi
[ "$problems" -gt 0 ] && fail "$problems problem(s) above. Fix them, then run the script again."

# ---- 2. The merges, in order. ----

for entry in "${STACK[@]}"; do
  read -r n branch <<<"$entry"
  if [ "$(pr "$n" .merged)" = "true" ]; then
    say "#$n: merged before. Next."
    continue
  fi
  base="$(pr "$n" .base.ref)"
  if [ "$base" != "main" ]; then
    say "#$n: the base was $base, and it is merged. The base is now main."
    gh api -X PATCH "repos/$REPO/pulls/$n" -f base=main --jq '.base.ref' >/dev/null
  fi
  wait_mergeable "$n"
  sha="$(pr "$n" .head.sha)"
  wait_checks "$n" "$sha"
  if [ "$(pr "$n" .draft)" = "true" ]; then
    say "#$n: ready for review"
    gh pr ready "$n" --repo "$REPO"
  fi
  say "#$n: merge (a merge commit, at ${sha:0:7})"
  gh api -X PUT "repos/$REPO/pulls/$n/merge" -f merge_method=merge -f sha="$sha" --jq '.message' ||
    fail "#$n did not merge. Read the message above, then run the script again."
done
say "Each PR of the stack is merged."

# ---- 3. The release. ----

if [ "$RUN_RELEASE" = 0 ]; then
  say "No release (--no-release)."
  exit 0
fi
cd "$(git rev-parse --show-toplevel)"
git fetch origin main
say "Release: bash $RELEASE (from $(pwd))"
bash "$RELEASE"
