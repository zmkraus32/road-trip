#!/usr/bin/env bash
# Signs the app: sign.sh <unsigned.apk> <signed.apk>
# Releases use the private key in the repo's SIGNING_KEY secret (a base64 keystore).
# Without the secret, the build gets a throwaway key: fine for testing, never released.
set -euo pipefail
tools=$(ls -d "$ANDROID_HOME"/build-tools/3[5-9]* | sort -V | tail -1)
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT; key="$tmp/key"
if [ -n "${SIGNING_KEY:-}" ]; then printf '%s' "$SIGNING_KEY" | tr -d '[:space:]' | base64 -d > "$key"
else keytool -genkeypair -keystore "$key" -storetype pkcs12 -storepass roadtrip -alias personal -keyalg EC -groupname secp256r1 -validity 30 -dname "CN=Throwaway"; fi
"$tools/apksigner" sign --min-sdk-version 29 --v1-signing-enabled false --ks "$key" --ks-pass pass:roadtrip --ks-key-alias personal --out "$2" "$1"
"$tools/apksigner" verify --min-sdk-version 29 --print-certs "$2"
