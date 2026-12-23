#!/usr/bin/env bash
# Pulihkan dari snapshot:  sudo ./restore-snapshot.sh /opt/cbt/backups/snapshot_YYYY-MM-DD_HHMM.tgz
source "$(dirname "$0")/lib.sh"; need_root
f="${1:-}"; [ -f "$f" ] || die "Pakai: $0 <berkas snapshot .tgz>"
read -r -p "Ini MENIMPA database & berkas saat ini dengan isi snapshot. Ketik YA untuk lanjut: " a
[ "$a" = "YA" ] || { echo "Dibatalkan."; exit 0; }
dc down || true
rm -rf "$SB_DIR/volumes/db/data" "$SB_DIR/volumes/storage"
tar -xzf "$f" -C "$INSTALL_DIR"
dc up -d
wait_db; wait_api
ok "pemulihan selesai"
