#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SELFHOST_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
ENV_FILE="${1:-/data/elumia/.env}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing env file: $ENV_FILE" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

DATA_DIR="${ELUMIA_DATA_DIR:-/data/elumia}"
KEYSTORE_DIR="$DATA_DIR/keystore"
RELEASES_DIR="$DATA_DIR/releases"
CACHE_DIR="$DATA_DIR/build-cache"
mkdir -p "$KEYSTORE_DIR" "$RELEASES_DIR" "$CACHE_DIR/gradle" "$CACHE_DIR/pnpm-store"

echo "Building/updating elumia-android-builder Docker image..."
docker build -t elumia-android-builder -f "$SELFHOST_DIR/Dockerfile.android-builder" "$SELFHOST_DIR"

KEYSTORE_PATH="$KEYSTORE_DIR/elumia-release.jks"
KEYSTORE_PASS_FILE="$KEYSTORE_DIR/keystore.pass"

if [[ ! -f "$KEYSTORE_PATH" ]]; then
  echo "Generating persistent release keystore at $KEYSTORE_PATH..."
  umask 077
  openssl rand -hex 24 > "$KEYSTORE_PASS_FILE"
  KS_PASS="$(cat "$KEYSTORE_PASS_FILE")"
  docker run --rm \
    -u "$(id -u):$(id -g)" \
    -e ELUMIA_KEYSTORE_PASS="$KS_PASS" \
    -v "$KEYSTORE_DIR:/keystore" \
    elumia-android-builder \
    keytool -genkeypair -v \
      -storetype PKCS12 \
      -keystore /keystore/elumia-release.jks \
      -alias elumia-release \
      -keyalg RSA -keysize 2048 -validity 10000 \
      -storepass:env ELUMIA_KEYSTORE_PASS -keypass:env ELUMIA_KEYSTORE_PASS \
      -dname "CN=Elumia Personal, O=Elumia, C=IT"
  chmod 600 "$KEYSTORE_PATH" "$KEYSTORE_PASS_FILE"
fi

KS_PASS="$(cat "$KEYSTORE_PASS_FILE")"
STAMP="$(date -u +%Y%m%d-%H%M%S)"

echo "Compiling signed release APK inside elumia-android-builder..."
docker run --rm \
  -v "$REPO_ROOT:/src:ro" \
  -v "$KEYSTORE_DIR:/keystore:ro" \
  -v "$RELEASES_DIR:/releases" \
  -v "$CACHE_DIR/gradle:/cache/gradle" \
  -v "$CACHE_DIR/pnpm-store:/cache/pnpm-store" \
  -e EXPO_PUBLIC_SUPABASE_URL="$PUBLIC_BASE_URL" \
  -e EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY" \
  -e EXPO_PUBLIC_API_BASE_URL="$PUBLIC_BASE_URL" \
  -e ELUMIA_KEYSTORE_PASS="$KS_PASS" \
  -e ELUMIA_APK_STAMP="$STAMP" \
  -e HOST_UID="$(id -u)" \
  -e HOST_GID="$(id -g)" \
  -e CI=1 \
  elumia-android-builder bash -euo pipefail -c '
    mkdir -p /work
    cp -a /src/package.json /src/pnpm-lock.yaml /src/pnpm-workspace.yaml /work/
    mkdir -p /work/packages /work/apps
    cp -a /src/packages/api-client /work/packages/api-client
    cp -a /src/apps/mobile /work/apps/mobile
    cd /work
    pnpm config set store-dir /cache/pnpm-store
    pnpm install --frozen-lockfile --filter @elumia/api-client --filter mobile
    pnpm --filter @elumia/api-client run build

    cd /work/apps/mobile
    npx --no-install expo prebuild --platform android --clean

    node -e "
      const fs = require(\"fs\");
      const p = \"android/app/build.gradle\";
      const orig = fs.readFileSync(p, \"utf8\");
      const releaseSign = \`        release {
            storeFile file(\"/keystore/elumia-release.jks\")
            storePassword System.getenv(\"ELUMIA_KEYSTORE_PASS\")
            keyAlias \"elumia-release\"
            keyPassword System.getenv(\"ELUMIA_KEYSTORE_PASS\")
        }\`;
      const withConfig = orig.replace(/signingConfigs\s*\{/, \"signingConfigs {\n\" + releaseSign);
      if (withConfig === orig) {
        throw new Error(\"Failed to locate signingConfigs block in build.gradle\");
      }
      const patched = withConfig.replace(/(release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/, \"\$1signingConfig signingConfigs.release\");
      if (patched === withConfig) {
        throw new Error(\"Failed to switch release signingConfig from debug to release in build.gradle\");
      }
      fs.writeFileSync(p, patched);
    "

    cd android
    ./gradlew assembleRelease --no-daemon

    APK_SRC="app/build/outputs/apk/release/app-release.apk"
    cp "$APK_SRC" "/releases/elumia-${ELUMIA_APK_STAMP}.apk"
    cp "$APK_SRC" "/releases/elumia-latest.apk"
    chown "${HOST_UID}:${HOST_GID}" "/releases/elumia-${ELUMIA_APK_STAMP}.apk" "/releases/elumia-latest.apk"
    ls -lh "/releases/elumia-latest.apk"
  '

echo "Signed APK ready at: $RELEASES_DIR/elumia-latest.apk"
