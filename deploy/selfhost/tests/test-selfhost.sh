#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C

TEST_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SELFHOST_DIR="$(cd "$TEST_DIR/.." && pwd)"

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

assert_rc() {
  local expected="$1"
  shift
  local rc=0
  "$@" >/dev/null 2>&1 || rc=$?
  if [[ "$rc" -ne "$expected" ]]; then
    fail "Expected rc=$expected, got rc=$rc for: $*"
  fi
}

echo "[1/9] Checking LF line endings, bash -n syntax, and generic private-address hygiene..."
if grep -rn $'\r' "$SELFHOST_DIR" >/dev/null 2>&1; then
  fail "CRLF line endings found under deploy/selfhost"
fi

for sh_file in "$SELFHOST_DIR/etc/common.sh" "$SELFHOST_DIR"/sbin/elumia-* "$SELFHOST_DIR/tests/test-selfhost.sh"; do
  bash -n "$sh_file"
done

if grep -rnE \
  '(^|[^0-9])(192\.168\.[0-9]{1,3}\.[0-9]{1,3}|10\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}|172\.(1[6-9]|2[0-9]|3[0-1])\.[0-9]{1,3}\.[0-9]{1,3}|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.[0-9]{1,3}\.[0-9]{1,3})([^0-9]|$)' \
  --exclude=test-selfhost.sh "$SELFHOST_DIR" >/dev/null 2>&1; then
  fail "Private RFC1918 or CGNAT IP address found in deploy/selfhost"
fi

if grep -rnEi '[a-z0-9-]+\.ts\.net' --exclude=test-selfhost.sh "$SELFHOST_DIR" \
  | grep -vF 'your-tailnet.ts.net' >/dev/null 2>&1; then
  fail "Non-placeholder Tailscale .ts.net domain found in deploy/selfhost"
fi

echo "[2/9] Checking docker CLI argv secret-hygiene and systemd unit syntax..."
if grep -rnE -- '-e[[:space:]]+[A-Za-z0-9_]*(PASS|PW|SECRET|JWT_KEY|PRIVATE_KEY|TOKEN)[A-Za-z0-9_]*=' \
  "$SELFHOST_DIR/sbin/" >/dev/null 2>&1; then
  fail "Secret value passed via docker -e VAR=VALUE on process cmdline"
fi

for unit_file in "$SELFHOST_DIR"/systemd/*.service "$SELFHOST_DIR"/systemd/*.timer; do
  if ! awk '
    /^[[:space:]]*$/ || /^[[:space:]]*[#;]/ { next }
    /^\[[A-Za-z0-9_-]+\]$/ { next }
    /^[A-Za-z0-9_.-]+=/ { next }
    { print FILENAME ":" FNR ": invalid unit line: " $0; bad = 1 }
    END { exit bad }
  ' "$unit_file"; then
    fail "Invalid systemd unit syntax in $unit_file"
  fi
done

if command -v systemd-analyze >/dev/null 2>&1; then
  TMP_SYS="$(mktemp -d)"
  cp -a "$SELFHOST_DIR"/systemd/elumia-backup.service "$SELFHOST_DIR"/systemd/elumia-backup.timer "$TMP_SYS/"
  sed -i 's#^ExecStart=/usr/local/sbin/elumia-backup#ExecStart=/bin/true#' "$TMP_SYS/elumia-backup.service"
  systemd-analyze verify "$TMP_SYS/elumia-backup.timer" >/dev/null 2>&1 || {
    rm -rf "$TMP_SYS"
    fail "systemd-analyze verify rejected elumia-backup.{service,timer}"
  }
  rm -rf "$TMP_SYS"
fi

echo "[3/9] Checking sudoers policy invariants..."
SUDOERS="$SELFHOST_DIR/etc/sudoers.elumia-dev"
grep -qF '/usr/local/sbin/elumia-release ""' "$SUDOERS" || fail "Missing zero-arg guard on elumia-release in sudoers"
grep -qF '/usr/local/sbin/elumia-release --apk' "$SUDOERS" || fail "Missing --apk entry in sudoers"
grep -qF '/usr/local/sbin/elumia-status ""' "$SUDOERS" || fail "Missing zero-arg guard on elumia-status in sudoers"
grep -qF '/usr/local/sbin/elumia-status --logs' "$SUDOERS" || fail "Missing --logs entry in sudoers"
if grep -v '^[[:space:]]*#' "$SUDOERS" | grep -qE 'elumia-(install|restore|backup)'; then
  fail "Admin-only commands must never appear in dev sudoers"
fi

# shellcheck disable=SC1091
source "$SELFHOST_DIR/etc/common.sh"

TMP_WORK="$(mktemp -d)"
trap 'rm -rf "$TMP_WORK"' EXIT

echo "[4/9] Testing assert_safe_secret_file permission, symlink, and UID boundaries..."
MY_UID="$(id -u)"
touch "$TMP_WORK/sec-ok" "$TMP_WORK/sec-open"
chmod 0600 "$TMP_WORK/sec-ok"
chmod 0644 "$TMP_WORK/sec-open"
ln -s "$TMP_WORK/sec-ok" "$TMP_WORK/sec-link"

assert_rc 0 assert_safe_secret_file "$TMP_WORK/sec-ok" "$MY_UID"
assert_rc 1 assert_safe_secret_file "$TMP_WORK/sec-open" "$MY_UID"
assert_rc 1 assert_safe_secret_file "$TMP_WORK/sec-link" "$MY_UID"
assert_rc 1 assert_safe_secret_file "$TMP_WORK/sec-missing" "$MY_UID"
assert_rc 1 assert_safe_secret_file "$TMP_WORK/sec-ok" "$((MY_UID + 1))"

echo "[5/9] Testing GitHub CI check-runs JSON evaluator boundaries..."
assert_rc 1 evaluate_ci_checks_json ""
assert_rc 1 evaluate_ci_checks_json "{}"
assert_rc 10 evaluate_ci_checks_json '{"check_runs":[]}'

ALL_PASS_JSON='{
  "check_runs": [
    {"id": 1, "name": "changes", "status": "completed", "conclusion": "success", "app": {"slug": "github-actions"}},
    {"id": 2, "name": "mobile", "status": "completed", "conclusion": "skipped", "app": {"slug": "github-actions"}},
    {"id": 3, "name": "api", "status": "completed", "conclusion": "skipped", "app": {"slug": "github-actions"}},
    {"id": 4, "name": "api-client", "status": "completed", "conclusion": "skipped", "app": {"slug": "github-actions"}},
    {"id": 5, "name": "scripts", "status": "completed", "conclusion": "success", "app": {"slug": "github-actions"}},
    {"id": 6, "name": "governance", "status": "completed", "conclusion": "success", "app": {"slug": "github-actions"}},
    {"id": 7, "name": "sweep", "status": "in_progress", "conclusion": null, "app": {"slug": "github-actions"}}
  ]
}'
assert_rc 0 evaluate_ci_checks_json "$ALL_PASS_JSON"

NULL_APP_JSON="$(jq '.check_runs[0].app = null' <<<"$ALL_PASS_JSON")"
assert_rc 10 evaluate_ci_checks_json "$NULL_APP_JSON"

ONE_PENDING_JSON="$(jq '.check_runs[4].status = "in_progress" | .check_runs[4].conclusion = null' <<<"$ALL_PASS_JSON")"
assert_rc 10 evaluate_ci_checks_json "$ONE_PENDING_JSON"

CHANGES_SKIPPED_JSON="$(jq '.check_runs[0].conclusion = "skipped"' <<<"$ALL_PASS_JSON")"
assert_rc 1 evaluate_ci_checks_json "$CHANGES_SKIPPED_JSON"

RERUN_PASS_JSON="$(jq '.check_runs += [{"id": 0, "name": "api", "status": "completed", "conclusion": "failure", "app": {"slug": "github-actions"}}]' <<<"$ALL_PASS_JSON")"
assert_rc 0 evaluate_ci_checks_json "$RERUN_PASS_JSON"

RERUN_FAIL_JSON="$(jq '.check_runs += [{"id": 99, "name": "api", "status": "completed", "conclusion": "failure", "app": {"slug": "github-actions"}}]' <<<"$ALL_PASS_JSON")"
assert_rc 1 evaluate_ci_checks_json "$RERUN_FAIL_JSON"

echo "[6/9] Testing 48-hour backup age warning boundaries..."
assert_rc 1 check_backup_age_status "$TMP_WORK/missing.json" 200000 48

jq -n '{timestamp_epoch: 27200, timestamp_iso: "2026-12-29T16:00:00Z", snapshot_id: "abc12345", peer_status: "ok"}' > "$TMP_WORK/exact48.json"
assert_rc 0 check_backup_age_status "$TMP_WORK/exact48.json" 200000 48
assert_rc 1 check_backup_age_status "$TMP_WORK/exact48.json" 200001 48
assert_rc 0 check_backup_age_status "$TMP_WORK/exact48.json" 27195 48

echo "[7/9] Testing Android APK memory pre-flight boundaries (4096 MiB = 4194304 kB)..."
printf 'MemTotal:       16384000 kB\nMemAvailable:    4194303 kB\n' > "$TMP_WORK/mem-low"
printf 'MemTotal:       16384000 kB\nMemAvailable:    4194304 kB\n' > "$TMP_WORK/mem-exact"
printf 'MemTotal:       16384000 kB\n' > "$TMP_WORK/mem-invalid"

assert_rc 1 check_mem_available_mb 4096 "$TMP_WORK/mem-low"
assert_rc 0 check_mem_available_mb 4096 "$TMP_WORK/mem-exact"
assert_rc 1 check_mem_available_mb 4096 "$TMP_WORK/mem-invalid"

echo "[8/9] Testing log secret redaction filter..."
RAW_LOG="$(cat <<'RAW'
2026-12-31 INFO Connecting to postgresql://elumia_api:SuperDbPass99!@db:5432/postgres
Authorization: Bearer eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SigPartAbcDef123456
POSTGRES_PASSWORD=TopSecretRootPgPassword
GOTRUE_JWT_KEYS='[{"kty":"EC","d":"PrivateScalarMustNotLeak123"}]'
{"access_token":"acc_secret_111","refresh_token": "ref_secret_222","client_secret":"cli_secret_333","status":"ok"}
Normal message: GET /health 200 OK
RAW
)"
CLEAN_LOG="$(sanitize_logs <<<"$RAW_LOG")"
for forbidden in "SuperDbPass99" "eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCJ9" "TopSecretRootPgPassword" "PrivateScalarMustNotLeak123" "acc_secret_111" "ref_secret_222" "cli_secret_333"; do
  if grep -qF "$forbidden" <<<"$CLEAN_LOG"; then
    fail "Secret '$forbidden' survived sanitize_logs"
  fi
done
grep -qF 'GET /health 200 OK' <<<"$CLEAN_LOG" || fail "Benign log line corrupted by sanitize_logs"

echo "[9/9] Testing deploy/selfhost manifest & installed-file drift detection..."
FAKE_ETC="$TMP_WORK/etc-elumia"
FAKE_SBIN="$TMP_WORK/sbin"
FAKE_SYSTEMD="$TMP_WORK/systemd"
FAKE_SUDOERS="$TMP_WORK/elumia-dev"
mkdir -p "$FAKE_ETC" "$FAKE_SBIN" "$FAKE_SYSTEMD"
cp -a "$SELFHOST_DIR" "$FAKE_ETC/installed-selfhost"
compute_selfhost_manifest "$FAKE_ETC/installed-selfhost" > "$FAKE_ETC/installed.manifest"

cp -a "$SELFHOST_DIR/docker-compose.yml" "$FAKE_ETC/docker-compose.yml"
cp -a "$SELFHOST_DIR/Caddyfile" "$FAKE_ETC/Caddyfile"
cp -a "$SELFHOST_DIR/Dockerfile.android-builder" "$FAKE_ETC/Dockerfile.android-builder"
cp -a "$SELFHOST_DIR/etc/common.sh" "$FAKE_ETC/common.sh"
cp -a "$SELFHOST_DIR/etc/sudoers.elumia-dev" "$FAKE_SUDOERS"
cp -a "$SELFHOST_DIR/systemd/elumia-backup.service" "$FAKE_SYSTEMD/elumia-backup.service"
cp -a "$SELFHOST_DIR/systemd/elumia-backup.timer" "$FAKE_SYSTEMD/elumia-backup.timer"
for bin in elumia-install elumia-release elumia-status elumia-backup elumia-restore; do
  cp -a "$SELFHOST_DIR/sbin/$bin" "$FAKE_SBIN/$bin"
done

assert_rc 0 verify_installed_parity "$SELFHOST_DIR" "$FAKE_ETC" "$FAKE_SBIN" "$FAKE_SUDOERS" "$FAKE_SYSTEMD"

REPO_COPY="$TMP_WORK/repo-selfhost"
cp -a "$SELFHOST_DIR" "$REPO_COPY"
echo "# drift" >> "$REPO_COPY/Caddyfile"
assert_rc 1 verify_installed_parity "$REPO_COPY" "$FAKE_ETC" "$FAKE_SBIN" "$FAKE_SUDOERS" "$FAKE_SYSTEMD"

echo "# local edit" >> "$FAKE_SBIN/elumia-release"
assert_rc 1 verify_installed_parity "$SELFHOST_DIR" "$FAKE_ETC" "$FAKE_SBIN" "$FAKE_SUDOERS" "$FAKE_SYSTEMD"

echo "test-selfhost: ALL TESTS PASSED"
