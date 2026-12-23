#!/usr/bin/env bash
source "$(dirname "$0")/lib.sh"; need_root
log "[6/9] Mengatur Nginx & firewall"
sed "s|__WEB_ROOT__|$WEB_ROOT|g" "$KIT_DIR/nginx/cbt.conf" > /etc/nginx/sites-available/cbt
ln -sf /etc/nginx/sites-available/cbt /etc/nginx/sites-enabled/cbt
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable nginx
systemctl reload nginx || systemctl restart nginx
ok "Nginx aktif di port 80"

ufw --force reset >/dev/null
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow OpenSSH >/dev/null
if [ "$ALLOWED_SUBNET" = "any" ]; then
  ufw allow 80/tcp >/dev/null
else
  ufw allow from "$ALLOWED_SUBNET" to any port 80 proto tcp >/dev/null
fi
ufw --force enable >/dev/null
ok "firewall: SSH + port 80 (${ALLOWED_SUBNET}); port lain ditutup"
