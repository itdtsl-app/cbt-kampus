#!/usr/bin/env bash
# Pemasang CBT Kampus untuk Ubuntu 24.04.   Jalankan:  sudo ./install.sh
set -Eeuo pipefail
KIT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$KIT_DIR"
[ "$(id -u)" -eq 0 ] || { echo "Jalankan dengan: sudo ./install.sh"; exit 1; }
exec > >(tee -a /var/log/cbt-install.log) 2>&1

if [ ! -f config.env ]; then
  cp config.env.example config.env
  ip="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src"){print $(i+1); exit}}' || true)"
  [ -n "${ip:-}" ] && sed -i "s|^SERVER_IP=.*|SERVER_IP=\"$ip\"|" config.env
  echo; echo "Berkas config.env dibuat dengan isi berikut:"; echo "-----------------------------------------"
  grep -Ev '^\s*(#|$)' config.env; echo "-----------------------------------------"
  read -r -p "Lanjutkan instalasi dengan pengaturan ini? [y/N] " a
  [[ "$a" =~ ^[Yy]$ ]] || { echo "Ubah config.env (nano config.env) lalu jalankan ulang: sudo ./install.sh"; exit 0; }
fi

chmod +x scripts/*.sh
for s in 01-os 02-supabase 03-sql 04-functions 05-frontend 06-nginx 07-admin 08-backup 09-verify; do
  "./scripts/$s.sh"
done
