#!/usr/bin/env bash
source "$(dirname "$0")/lib.sh"; need_root
log "[3/9] Menjalankan skrip SQL aplikasi (berurutan, sekali per berkas)"
SQL_DIR="$KIT_DIR/supabase/migrations"   # berkas bertanda waktu: 20260101000100_nama.sql (dijalankan berurutan)
wait_db
psql_db -q -c "create schema if not exists cbt_deploy; create table if not exists cbt_deploy.applied_sql(name text primary key, applied_at timestamptz not null default now());"

shopt -s nullglob
for path in "$SQL_DIR"/*.sql; do
  file="$(basename "$path")"; f="${file#*_}"; f="${f%.sql}"   # nama tanpa awalan waktu (sama dengan catatan lama)
  done_="$(psql_db -tA -c "select 1 from cbt_deploy.applied_sql where name='$f'" | tr -d '[:space:]')"
  if [ "$done_" = "1" ]; then ok "lewati $f (sudah dijalankan)"; continue; fi
  echo "  -> $file"
  if ! psql_db -q -1 -f - < "$path" >/tmp/cbt-sql.out 2>&1; then
    cat /tmp/cbt-sql.out
    die "SQL gagal pada $f.sql. Perbaiki penyebabnya lalu jalankan ulang: sudo ./scripts/03-sql.sh (berkas sebelumnya tidak diulang)."
  fi
  psql_db -q -c "insert into cbt_deploy.applied_sql(name) values ('$f')"
done
psql_db -q -c "notify pgrst, 'reload schema'" || true
ok "semua SQL selesai"
