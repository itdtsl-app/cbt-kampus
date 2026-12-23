#!/usr/bin/env bash
# Backup panas (tanpa henti layanan): dump database + gambar soal + konfigurasi.
source "$(dirname "$0")/lib.sh"; need_root
BK="$INSTALL_DIR/backups"; ts="$(date +%F_%H%M)"; mkdir -p "$BK"
echo "[$(date '+%F %T')] mulai backup $ts"
dc exec -T db pg_dump -U postgres -Fc --no-owner postgres > "$BK/db_$ts.dump"
[ -s "$BK/db_$ts.dump" ] || { echo "backup database KOSONG"; rm -f "$BK/db_$ts.dump"; exit 1; }
tar -czf "$BK/files_$ts.tgz" -C "$INSTALL_DIR" supabase/.env credentials.txt supabase/volumes/storage supabase/volumes/functions 2>/dev/null || true
chmod 600 "$BK"/*_"$ts".* 
find "$BK" -type f -mtime +"$BACKUP_KEEP_DAYS" -delete
echo "[$(date '+%F %T')] selesai: $(du -h "$BK/db_$ts.dump" | cut -f1) database, $(du -h "$BK/files_$ts.tgz" | cut -f1) berkas"
