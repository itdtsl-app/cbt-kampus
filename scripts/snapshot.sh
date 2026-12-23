#!/usr/bin/env bash
# Salinan DINGIN (layanan dihentikan ~1-2 menit): paling andal untuk dipulihkan.
# Jalankan sebelum pembaruan besar atau di luar jam ujian:  sudo ./snapshot.sh
source "$(dirname "$0")/lib.sh"; need_root
BK="$INSTALL_DIR/backups"; ts="$(date +%F_%H%M)"; mkdir -p "$BK"
log "Menghentikan layanan Supabase sementara"
dc down
tar -czf "$BK/snapshot_$ts.tgz" -C "$INSTALL_DIR" supabase/.env credentials.txt supabase/volumes/db/data supabase/volumes/storage supabase/volumes/functions state
chmod 600 "$BK/snapshot_$ts.tgz"
dc up -d
ok "snapshot: $BK/snapshot_$ts.tgz ($(du -h "$BK/snapshot_$ts.tgz" | cut -f1))"
