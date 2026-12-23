#!/usr/bin/env bash
source "$(dirname "$0")/lib.sh"; need_root
log "[4/9] Memasang Edge Function (create-user, delete-users, import-students, reset-password)"
SRC="$KIT_DIR/supabase/functions"
DST="$SB_DIR/volumes/functions"
mkdir -p "$DST"
for fn in create-user delete-users import-students reset-password; do
  [ -f "$SRC/$fn/index.ts" ] || die "Fungsi tidak ditemukan: $SRC/$fn"
  rm -rf "${DST:?}/$fn"; cp -r "$SRC/$fn" "$DST/$fn"
  ok "$fn"
done
if dc config --services | grep -qx functions; then
  dc restart functions
  ok "layanan functions dimulai ulang"
else
  warn "Layanan 'functions' tidak ditemukan di docker-compose.yml versi ini. Cek dokumentasi Supabase self-hosting."
fi
