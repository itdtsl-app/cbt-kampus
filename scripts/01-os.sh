#!/usr/bin/env bash
source "$(dirname "$0")/lib.sh"; need_root
log "[1/9] Menyiapkan sistem operasi"

# shellcheck disable=SC1091
. /etc/os-release
[ "${VERSION_ID:-}" = "24.04" ] || warn "Skrip ini diuji untuk Ubuntu 24.04; sistem Anda: ${PRETTY_NAME:-?}"
[[ "$SERVER_IP" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || die "SERVER_IP di config.env tidak valid: '$SERVER_IP'"
ip -4 -o addr show | grep -q " $SERVER_IP/" || warn "SERVER_IP $SERVER_IP tidak ditemukan pada antarmuka jaringan server ini. Pastikan sudah benar."

export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl git jq openssl nginx ufw chrony cron rsync gnupg
ok "paket dasar terpasang"

timedatectl set-timezone "$TIMEZONE"
systemctl enable --now chrony
ok "zona waktu: $TIMEZONE | sinkronisasi waktu: chrony"

if ! command -v docker >/dev/null 2>&1; then
  log "Memasang Docker (skrip resmi get.docker.com)"
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker
docker compose version >/dev/null 2>&1 || die "Plugin 'docker compose' tidak ada. Pasang docker-compose-plugin."
ok "Docker $(docker --version | awk '{print $3}' | tr -d ,) | Compose $(docker compose version --short)"

mkdir -p "$INSTALL_DIR" "$STATE_DIR" "$WEB_ROOT"
