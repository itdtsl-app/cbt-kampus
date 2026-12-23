#!/usr/bin/env bash
source "$(dirname "$0")/lib.sh"
echo "== Container ==";  dc ps --format 'table {{.Name}}\t{{.Status}}' 2>/dev/null || dc ps
echo; echo "== Port yang terbuka ==";  ss -ltn | awk 'NR==1 || /:(80|8000|8443|5432|6543|4000)\s/'
echo; echo "== Disk ==";  df -h / "$INSTALL_DIR" | awk '!seen[$0]++'
echo; echo "== Memori ==";  free -h | head -2
echo; echo "== Nginx ==";  systemctl is-active nginx
echo; echo "== Jam server ==";  timedatectl | grep -E 'Local time|Time zone|synchronized'
echo; echo "== Backup terakhir ==";  ls -1t "$INSTALL_DIR/backups" 2>/dev/null | head -3
