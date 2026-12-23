#!/usr/bin/env bash
source "$(dirname "$0")/lib.sh"; need_root
log "[8/9] Menyiapkan backup otomatis harian"
mkdir -p "$INSTALL_DIR/kit" "$INSTALL_DIR/backups"
rsync -a --delete "$KIT_DIR/scripts" "$KIT_DIR/nginx" "$INSTALL_DIR/kit/"
cp "$KIT_DIR/config.env" "$INSTALL_DIR/kit/config.env"
chmod 600 "$INSTALL_DIR/kit/config.env"; chmod +x "$INSTALL_DIR/kit/scripts/"*.sh
cat > /etc/cron.d/cbt-backup <<CRON
# Backup database & berkas CBT Kampus, setiap hari 02:00
0 2 * * * root $INSTALL_DIR/kit/scripts/backup.sh >> /var/log/cbt-backup.log 2>&1
CRON
chmod 644 /etc/cron.d/cbt-backup
ok "backup harian 02:00 -> $INSTALL_DIR/backups (disimpan ${BACKUP_KEEP_DAYS} hari)"
