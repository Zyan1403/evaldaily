#!/usr/bin/env bash
# Encrypted copies of a month's answer files, so the "Answers video" GitHub workflow can render without the
# plain files ever being committed. Only the encrypted copies live in git (video/vault/).
#
#   bash video/vault.sh keygen            # once: create the key in ~/.evaldaily-video-key and print it
#   bash video/vault.sh encrypt 2027-01   # after generating the month and writing its notes; then commit video/vault/
#   bash video/vault.sh decrypt 2027-01   # used by the workflow (key from $EVALDAILY_VIDEO_KEY)
#
# The key comes from $EVALDAILY_VIDEO_KEY, else ~/.evaldaily-video-key. GitHub has the same key as the VIDEO_KEY secret.
set -euo pipefail
cd "$(dirname "$0")/.."

KEY_FILE="$HOME/.evaldaily-video-key"
VAULT=video/vault
OUT=pipeline/output
FILES=("%s.json" "%s-notes.json")

load_key() {
  if [ -z "${EVALDAILY_VIDEO_KEY:-}" ]; then
    [ -f "$KEY_FILE" ] || { echo "vault: no key. Set EVALDAILY_VIDEO_KEY or run: bash video/vault.sh keygen" >&2; exit 1; }
    EVALDAILY_VIDEO_KEY="$(tr -d '\r\n' < "$KEY_FILE")"
  fi
  export EVALDAILY_VIDEO_KEY
}

crypt() { openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -salt -pass env:EVALDAILY_VIDEO_KEY "$@"; }

month_arg() {
  [[ "${1:-}" =~ ^[0-9]{4}-[0-9]{2}$ ]] || { echo "vault: month must be YYYY-MM, got '${1:-}'" >&2; exit 1; }
}

case "${1:-}" in
  keygen)
    if [ -f "$KEY_FILE" ]; then
      echo "vault: $KEY_FILE already exists; not overwriting it." >&2
    else
      openssl rand -base64 32 > "$KEY_FILE"
      chmod 600 "$KEY_FILE" 2>/dev/null || true
      echo "vault: wrote $KEY_FILE. Keep it private and backed up." >&2
    fi
    echo "Add it to GitHub as the VIDEO_KEY secret:  gh secret set VIDEO_KEY < \"$KEY_FILE\"" >&2
    ;;
  encrypt)
    month_arg "${2:-}"; load_key; mkdir -p "$VAULT"
    for f in "${FILES[@]}"; do
      name=$(printf "$f" "$2")
      [ -f "$OUT/$name" ] || { echo "vault: $OUT/$name not found" >&2; exit 1; }
      crypt -in "$OUT/$name" -out "$VAULT/$name.enc"
      echo "encrypted $OUT/$name -> $VAULT/$name.enc"
    done
    ;;
  decrypt)
    month_arg "${2:-}"; load_key; mkdir -p "$OUT"
    for f in "${FILES[@]}"; do
      name=$(printf "$f" "$2")
      [ -f "$VAULT/$name.enc" ] || { echo "vault: $VAULT/$name.enc not found (run encrypt for $2 and commit it)" >&2; exit 1; }
      crypt -d -in "$VAULT/$name.enc" -out "$OUT/$name"
      echo "decrypted $VAULT/$name.enc -> $OUT/$name"
    done
    ;;
  *)
    sed -n '2,10p' "$0" >&2; exit 1 ;;
esac
