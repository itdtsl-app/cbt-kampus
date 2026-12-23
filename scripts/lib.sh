#!/usr/bin/env bash
# Fungsi bersama untuk semua skrip. Jangan dijalankan langsung.
set -Eeuo pipefail

KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ -f "$KIT_DIR/config.env" ]; then
  # shellcheck disable=SC1091
  source "$KIT_DIR/config.env"
fi

SERVER_IP="${SERVER_IP:-}"
TIMEZONE="${TIMEZONE:-Asia/Jakarta}"
ALLOWED_SUBNET="${ALLOWED_SUBNET:-any}"
INSTALL_DIR="${INSTALL_DIR:-/opt/cbt}"
WEB_ROOT="${WEB_ROOT:-/var/www/cbt}"
DASHBOARD_USERNAME="${DASHBOARD_USERNAME:-supabase}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
ADMIN_EMAIL="${ADMIN_EMAIL:-}"
ADMIN_NAME="${ADMIN_NAME:-Administrator}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-}"
AUTH_RATE_LIMIT_HEADER="${AUTH_RATE_LIMIT_HEADER:-X-Client-IP}"
AUTH_RATE_LIMIT_TOKEN="${AUTH_RATE_LIMIT_TOKEN:-3000}"

SB_DIR="$INSTALL_DIR/supabase"
APP_DIR="$INSTALL_DIR/app"
STATE_DIR="$INSTALL_DIR/state"
CRED_FILE="$INSTALL_DIR/credentials.txt"
API_LOCAL="http://127.0.0.1:8000"     # Kong (hanya localhost)

log()  { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
ok()   { printf '  \033[1;32m[OK]\033[0m %s\n' "$*"; }
warn() { printf '  \033[1;33m[!]\033[0m %s\n' "$*"; }
die()  { printf '\n\033[1;31m[GAGAL]\033[0m %s\n' "$*" >&2; exit 1; }
need_root() { [ "$(id -u)" -eq 0 ] || die "Jalankan dengan sudo."; }

# docker compose di folder Supabase
dc() { (cd "$SB_DIR" && docker compose "$@"); }
# psql sebagai role postgres di dalam container db (sama seperti SQL Editor Supabase)
psql_db() { dc exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
# baca nilai dari .env Supabase
getenvv() { grep -E "^$1=" "$SB_DIR/.env" | head -1 | cut -d= -f2-; }
# set/ganti KEY=VALUE pada berkas .env (memakai awk agar aman untuk karakter khusus)
setenv() {
  local f="$1" k="$2" v="$3"
  if grep -qE "^${k}=" "$f"; then
    awk -v k="$k" -v v="$v" 'BEGIN{FS="=";OFS="="} $1==k {print k "=" v; next} {print}' "$f" > "$f.tmp" && mv "$f.tmp" "$f"
  else
    printf '%s=%s\n' "$k" "$v" >> "$f"
  fi
}
# set hanya jika variabelnya ada di .env (nama variabel bervariasi antar versi Supabase)
setenv_if() { if grep -qE "^$2=" "$1"; then setenv "$1" "$2" "$3"; fi; }

wait_db() {
  log "Menunggu database & layanan Supabase siap (maks 5 menit)"
  local i r
  for i in $(seq 1 100); do
    r="$(psql_db -tA -c "select (to_regclass('auth.users') is not null and to_regclass('storage.buckets') is not null)" 2>/dev/null | tr -d '[:space:]' || true)"
    if [ "$r" = "t" ]; then ok "database siap"; return 0; fi
    sleep 3
  done
  die "Database tidak siap. Cek: cd $SB_DIR && docker compose ps && docker compose logs --tail=50"
}

wait_api() {
  local anon i; anon="$(getenvv ANON_KEY)"
  for i in $(seq 1 60); do
    if curl -fsS -o /dev/null -H "apikey: $anon" "$API_LOCAL/auth/v1/health" 2>/dev/null; then ok "API siap"; return 0; fi
    sleep 3
  done
  die "API (Kong/Auth) tidak merespons. Cek: cd $SB_DIR && docker compose logs --tail=50 kong auth"
}
