#!/usr/bin/env bash
# Shared root-owned helper functions for ProjectElumia self-hosted management.
# Installed to /etc/elumia/common.sh (mode 0640, root:root).

require_root() {
  if [[ "$(id -u)" -ne 0 ]]; then
    echo "ERROR: This command must run as root." >&2
    exit 1
  fi
}

assert_safe_secret_file() {
  local path="$1"
  local expected_uid="${2:-0}"
  if [[ ! -f "$path" || -L "$path" ]]; then
    echo "ERROR: Missing or symlinked secret file: $path" >&2
    return 1
  fi
  local meta uid mode_oct
  meta="$(stat -c '%u %a' "$path")"
  uid="${meta%% *}"
  mode_oct="${meta##* }"
  if [[ "$uid" != "$expected_uid" ]]; then
    echo "ERROR: Secret file $path must be owned by uid=$expected_uid (found uid=$uid)." >&2
    return 1
  fi
  if (( (8#${mode_oct} & 8#0077) != 0 )); then
    echo "ERROR: Secret file $path has overly permissive mode $mode_oct (expected 600 or 400)." >&2
    return 1
  fi
}

load_env_file() {
  local path="$1"
  assert_safe_secret_file "$path" 0
  set -a
  # shellcheck disable=SC1090
  source "$path"
  set +a
}

wait_for_postgres_tcp() {
  local container="$1"
  local timeout_sec="${2:-60}"
  local deadline=$(( $(date +%s) + timeout_sec ))
  while (( $(date +%s) <= deadline )); do
    if docker exec "$container" pg_isready -h 127.0.0.1 -U supabase_admin -d postgres >/dev/null 2>&1 \
      && docker exec "$container" psql -h 127.0.0.1 -v ON_ERROR_STOP=1 -U supabase_admin -d postgres -c 'SELECT 1' >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "ERROR: PostgreSQL TCP server in container '$container' did not become ready within ${timeout_sec}s." >&2
  return 1
}

compute_selfhost_manifest() {
  local dir="$1"
  if [[ ! -d "$dir" ]]; then
    echo "ERROR: Directory not found for manifest: $dir" >&2
    return 1
  fi
  (
    cd "$dir"
    LC_ALL=C find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum
  )
}

verify_installed_parity() {
  local candidate_dir="$1"
  local etc_dir="${2:-/etc/elumia}"
  local sbin_dir="${3:-/usr/local/sbin}"
  local sudoers_path="${4:-/etc/sudoers.d/elumia-dev}"
  local systemd_dir="${5:-/etc/systemd/system}"

  if [[ ! -f "$etc_dir/installed.manifest" || ! -d "$etc_dir/installed-selfhost" ]]; then
    echo "ERROR: Missing installed baseline in $etc_dir. Run 'sudo /usr/local/sbin/elumia-install'." >&2
    return 1
  fi

  local candidate_manifest installed_manifest
  candidate_manifest="$(compute_selfhost_manifest "$candidate_dir")"
  installed_manifest="$(cat "$etc_dir/installed.manifest")"
  if [[ "$candidate_manifest" != "$installed_manifest" ]]; then
    echo "ERROR: Repository deploy/selfhost differs from installed configuration in $etc_dir." >&2
    diff -u <(printf '%s\n' "$installed_manifest") <(printf '%s\n' "$candidate_manifest") >&2 || true
    echo "Run 'sudo /usr/local/sbin/elumia-install' as administrator to review changes and install." >&2
    return 1
  fi

  local pairs=(
    "$etc_dir/docker-compose.yml:$etc_dir/installed-selfhost/docker-compose.yml"
    "$etc_dir/Caddyfile:$etc_dir/installed-selfhost/Caddyfile"
    "$etc_dir/Dockerfile.android-builder:$etc_dir/installed-selfhost/Dockerfile.android-builder"
    "$etc_dir/common.sh:$etc_dir/installed-selfhost/etc/common.sh"
    "$sudoers_path:$etc_dir/installed-selfhost/etc/sudoers.elumia-dev"
    "$systemd_dir/elumia-backup.service:$etc_dir/installed-selfhost/systemd/elumia-backup.service"
    "$systemd_dir/elumia-backup.timer:$etc_dir/installed-selfhost/systemd/elumia-backup.timer"
    "$sbin_dir/elumia-install:$etc_dir/installed-selfhost/sbin/elumia-install"
    "$sbin_dir/elumia-release:$etc_dir/installed-selfhost/sbin/elumia-release"
    "$sbin_dir/elumia-status:$etc_dir/installed-selfhost/sbin/elumia-status"
    "$sbin_dir/elumia-backup:$etc_dir/installed-selfhost/sbin/elumia-backup"
    "$sbin_dir/elumia-restore:$etc_dir/installed-selfhost/sbin/elumia-restore"
  )

  local pair live_path snap_path drifted=0
  for pair in "${pairs[@]}"; do
    live_path="${pair%%:*}"
    snap_path="${pair##*:}"
    if [[ ! -f "$live_path" ]] || ! cmp -s "$live_path" "$snap_path"; then
      echo "ERROR: Installed file drifted or missing: $live_path" >&2
      drifted=1
    fi
  done

  if [[ "$drifted" -ne 0 ]]; then
    echo "Run 'sudo /usr/local/sbin/elumia-install' as administrator to restore clean state." >&2
    return 1
  fi
  return 0
}

# Evaluates GitHub check-runs JSON for the 6 mandatory CI checks.
# Returns: 0 = passed, 10 = pending/in_progress, 1 = failed or invalid.
evaluate_ci_checks_json() {
  local json="$1"
  if [[ -z "$json" ]] || ! jq -e '.check_runs | type == "array"' >/dev/null 2>&1 <<<"$json"; then
    echo "ERROR: Invalid check-runs JSON response from GitHub API." >&2
    return 1
  fi

  local verdict
  verdict="$(jq -r '
    ["changes", "mobile", "api", "api-client", "scripts", "governance"] as $req
    | (
        [ .check_runs[]
          | select((.app.slug // "") == "github-actions")
          | select(.name as $n | $req | index($n))
        ]
        | group_by(.name)
        | map(max_by(.id))
        | INDEX(.name)
      ) as $by_name
    | [
        $req[] as $name
        | ($by_name[$name] // null) as $run
        | if $run == null then
            {name: $name, state: "missing", detail: "missing"}
          elif $run.status != "completed" then
            {name: $name, state: "pending", detail: $run.status}
          elif $name == "changes" and $run.conclusion != "success" then
            {name: $name, state: "failed", detail: ($run.conclusion // "null")}
          elif ($run.conclusion == "success" or $run.conclusion == "skipped") then
            {name: $name, state: "ok", detail: $run.conclusion}
          else
            {name: $name, state: "failed", detail: ($run.conclusion // "null")}
          end
      ] as $results
    | if any($results[]; .state == "failed") then
        "FAIL:" + ([ $results[] | select(.state == "failed") | "\(.name)=\(.detail)" ] | join(","))
      elif any($results[]; .state == "missing" or .state == "pending") then
        "PENDING:" + ([ $results[] | select(.state != "ok") | "\(.name)=\(.detail)" ] | join(","))
      else
        "PASS:" + ([ $results[] | "\(.name)=\(.detail)" ] | join(","))
      end
  ' <<<"$json")"

  case "$verdict" in
    PASS:*)
      echo "CI checks passed (${verdict#PASS:})."
      return 0
      ;;
    PENDING:*)
      echo "CI checks still running (${verdict#PENDING:})."
      return 10
      ;;
    FAIL:*)
      echo "ERROR: CI checks failed (${verdict#FAIL:})." >&2
      return 1
      ;;
    *)
      echo "ERROR: Unexpected CI evaluation state: $verdict" >&2
      return 1
      ;;
  esac
}

wait_for_commit_ci() {
  local repo="$1"
  local sha="$2"
  local wait_seconds="${3:-300}"
  local deadline=$(( $(date +%s) + wait_seconds ))
  local url="https://api.github.com/repos/${repo}/commits/${sha}/check-runs?per_page=100"

  while true; do
    local payload rc=0
    if ! payload="$(curl -fsSL --max-time 20 -H "Accept: application/vnd.github+json" "$url")"; then
      echo "ERROR: Failed to query GitHub check-runs API for ${repo}@${sha}." >&2
      return 1
    fi

    evaluate_ci_checks_json "$payload" || rc=$?
    if [[ "$rc" -eq 0 ]]; then
      return 0
    elif [[ "$rc" -ne 10 ]]; then
      return 1
    fi

    if (( $(date +%s) >= deadline )); then
      echo "ERROR: Timed out after ${wait_seconds}s waiting for CI checks on ${sha}." >&2
      return 1
    fi
    sleep 15
  done
}

ensure_bare_repo_and_fetch() {
  local repo_git="$1"
  local github_repo="$2"
  local branch="${3:-main}"
  local remote_url="https://github.com/${github_repo}.git"

  if [[ ! -d "$repo_git/objects" ]]; then
    mkdir -p "$repo_git"
    chmod 0700 "$repo_git"
    git --git-dir="$repo_git" init --bare --quiet
  fi

  git --git-dir="$repo_git" config core.hooksPath /dev/null
  if git --git-dir="$repo_git" remote get-url origin >/dev/null 2>&1; then
    git --git-dir="$repo_git" remote set-url origin "$remote_url"
  else
    git --git-dir="$repo_git" remote add origin "$remote_url"
  fi

  git --git-dir="$repo_git" -c core.hooksPath=/dev/null fetch --prune --no-tags --quiet \
    origin "+refs/heads/${branch}:refs/remotes/origin/${branch}"
  git --git-dir="$repo_git" rev-parse --verify "refs/remotes/origin/${branch}"
}

check_mem_available_mb() {
  local min_mb="$1"
  local meminfo="${2:-/proc/meminfo}"
  if [[ ! -r "$meminfo" ]]; then
    echo "ERROR: Cannot read memory info from $meminfo" >&2
    return 1
  fi
  local avail_kb
  avail_kb="$(awk '/^MemAvailable:/ {print $2; exit}' "$meminfo")"
  if [[ ! "$avail_kb" =~ ^[0-9]+$ ]]; then
    echo "ERROR: MemAvailable missing in $meminfo" >&2
    return 1
  fi
  local avail_mb=$(( avail_kb / 1024 ))
  if (( avail_mb < min_mb )); then
    echo "ERROR: Insufficient available memory for Android APK build (${avail_mb} MiB < ${min_mb} MiB required)." >&2
    return 1
  fi
  echo "Memory check OK (${avail_mb} MiB available >= ${min_mb} MiB required)."
  return 0
}

check_backup_age_status() {
  local json_path="$1"
  local now_epoch="$2"
  local max_hours="${3:-48}"

  if [[ ! -f "$json_path" ]]; then
    echo "WARNING: No successful backup recorded ($json_path missing)."
    return 1
  fi

  local ts_epoch ts_iso snap_id peer_status
  if ! ts_epoch="$(jq -er '.timestamp_epoch | select(type == "number") | floor' "$json_path" 2>/dev/null)"; then
    echo "WARNING: Corrupt backup metadata in $json_path."
    return 1
  fi
  ts_iso="$(jq -r '.timestamp_iso // "unknown"' "$json_path")"
  snap_id="$(jq -r '.snapshot_id // "unknown"' "$json_path")"
  peer_status="$(jq -r '.peer_status // "disabled"' "$json_path")"

  local age_sec=$(( now_epoch - ts_epoch ))
  if (( age_sec < 0 )); then
    age_sec=0
  fi
  local max_sec=$(( max_hours * 3600 ))
  local age_hours_str
  age_hours_str="$(awk -v s="$age_sec" 'BEGIN { printf "%.1f", s / 3600 }')"

  if (( age_sec > max_sec )); then
    echo "WARNING: Last backup is ${age_hours_str}h old (> ${max_hours}h limit) [at=${ts_iso}, snapshot=${snap_id}, peer=${peer_status}]."
    return 1
  fi

  echo "OK: Last backup ${age_hours_str}h ago (<= ${max_hours}h) [at=${ts_iso}, snapshot=${snap_id}, peer=${peer_status}]."
  return 0
}

sanitize_logs() {
  sed -E \
    -e 's#((postgres(ql)?|redis|https?|sftp)://)[^/@[:space:]]+@#\1[REDACTED]@#g' \
    -e 's/([Bb]earer|[Bb]asic)[[:space:]]+[A-Za-z0-9._~+\/=-]+/\1 [REDACTED]/g' \
    -e 's/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/[REDACTED_JWT]/g' \
    -e 's/("[[:space:]]*(d|password|access_token|refresh_token|client_secret|id_token|secret)[[:space:]]*"[[:space:]]*:[[:space:]]*")[^"]*(")/\1[REDACTED]\3/g' \
    -e 's/([A-Za-z0-9_]*(PASSWORD|PASS|SECRET|TOKEN|JWT_KEYS?|PRIVATE_KEY)[A-Za-z0-9_]*[[:space:]]*[:=][[:space:]]*)('\''[^'\'']*'\''|"[^"]*"|[^[:space:],;]+)/\1[REDACTED]/Ig'
}
