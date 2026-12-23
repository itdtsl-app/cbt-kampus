#!/usr/bin/env bash
source "$(dirname "$0")/lib.sh"; need_root
log "[5/9] Membangun & memasang tampilan web (frontend)"
ANON="$(getenvv ANON_KEY)"
[ -n "$ANON" ] || die "ANON_KEY kosong di $SB_DIR/.env"

mkdir -p "$APP_DIR"
rsync -a --delete --exclude node_modules --exclude dist --exclude .env "$KIT_DIR/app/" "$APP_DIR/"
printf 'VITE_SUPABASE_URL=http://%s\nVITE_SUPABASE_ANON_KEY=%s\n' "$SERVER_IP" "$ANON" > "$APP_DIR/.env"

rm -rf "$APP_DIR/dist"
docker run --rm -v "$APP_DIR":/app -w /app \
  -e VITE_BASE=/ -e "VITE_SUPABASE_URL=http://$SERVER_IP" -e "VITE_SUPABASE_ANON_KEY=$ANON" \
  node:22-bookworm-slim sh -c "npm install --no-audit --no-fund && npm run build"
[ -f "$APP_DIR/dist/index.html" ] || die "Build gagal: dist/index.html tidak ada."

mkdir -p "$WEB_ROOT"
find "$WEB_ROOT" -mindepth 1 -delete
cp -r "$APP_DIR/dist/." "$WEB_ROOT/"
chown -R www-data:www-data "$WEB_ROOT"
ok "frontend terpasang di $WEB_ROOT (API: http://$SERVER_IP)"
