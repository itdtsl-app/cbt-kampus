#!/usr/bin/env bash
source "$(dirname "$0")/lib.sh"; need_root
log "[2/9] Memasang & mengonfigurasi Supabase (Docker)"

ver="$(docker compose version --short | sed 's/^v//')"
[ "$(printf '%s\n2.24.4\n' "$ver" | sort -V | head -1)" = "2.24.4" ] || die "Docker Compose $ver terlalu lama (butuh >= 2.24.4)."

# --- 1. Ambil berkas docker Supabase (sekali saja) ---
if [ ! -f "$SB_DIR/docker-compose.yml" ]; then
  tmp="$(mktemp -d)"
  git clone --depth 1 https://github.com/supabase/supabase.git "$tmp/supabase"
  mkdir -p "$SB_DIR"
  cp -rf "$tmp/supabase/docker/." "$SB_DIR/"
  git -C "$tmp/supabase" rev-parse HEAD > "$STATE_DIR/supabase-commit.txt"
  rm -rf "$tmp"
  ok "berkas Supabase diambil (commit $(cut -c1-10 "$STATE_DIR/supabase-commit.txt"))"
fi
[ -f "$SB_DIR/.env" ] || cp "$SB_DIR/.env.example" "$SB_DIR/.env"
ENVF="$SB_DIR/.env"

# --- 2. Rahasia: dibuat SEKALI. Jangan diulang, karena database memakai kata sandi ini. ---
if [ ! -f "$STATE_DIR/secrets.done" ]; then
  b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
  jwt() {
    local h p s
    h="$(printf '{"alg":"HS256","typ":"JWT"}' | b64url)"
    p="$(printf '%s' "$1" | b64url)"
    s="$(printf '%s.%s' "$h" "$p" | openssl dgst -binary -sha256 -hmac "$2" | b64url)"
    printf '%s.%s.%s' "$h" "$p" "$s"
  }
  PG_PASS="$(openssl rand -hex 16)"
  JWT_SECRET="$(openssl rand -hex 32)"
  now="$(date +%s)"; exp="$((now + 315360000))"   # berlaku 10 tahun
  ANON="$(jwt "{\"role\":\"anon\",\"iss\":\"supabase\",\"iat\":$now,\"exp\":$exp}" "$JWT_SECRET")"
  SERVICE="$(jwt "{\"role\":\"service_role\",\"iss\":\"supabase\",\"iat\":$now,\"exp\":$exp}" "$JWT_SECRET")"
  DASH_PASS="$(openssl rand -hex 10)"

  setenv "$ENVF" POSTGRES_PASSWORD "$PG_PASS"
  setenv "$ENVF" JWT_SECRET "$JWT_SECRET"
  setenv "$ENVF" ANON_KEY "$ANON"
  setenv "$ENVF" SERVICE_ROLE_KEY "$SERVICE"
  setenv "$ENVF" DASHBOARD_USERNAME "$DASHBOARD_USERNAME"
  setenv "$ENVF" DASHBOARD_PASSWORD "$DASH_PASS"
  setenv "$ENVF" SECRET_KEY_BASE "$(openssl rand -hex 64)"
  setenv_if "$ENVF" VAULT_ENC_KEY "$(openssl rand -hex 16)"
  setenv_if "$ENVF" PG_META_CRYPTO_KEY "$(openssl rand -hex 16)"
  setenv_if "$ENVF" LOGFLARE_PUBLIC_ACCESS_TOKEN "$(openssl rand -hex 24)"
  setenv_if "$ENVF" LOGFLARE_PRIVATE_ACCESS_TOKEN "$(openssl rand -hex 24)"
  setenv_if "$ENVF" LOGFLARE_API_KEY "$(openssl rand -hex 24)"

  umask 077
  cat > "$CRED_FILE" <<CRED
# RAHASIA - simpan di tempat aman, jangan dibagikan. Dibuat $(date '+%F %T')
SUPABASE_STUDIO_USER=$DASHBOARD_USERNAME
SUPABASE_STUDIO_PASSWORD=$DASH_PASS
POSTGRES_PASSWORD=$PG_PASS
JWT_SECRET=$JWT_SECRET
CRED
  touch "$STATE_DIR/secrets.done"
  ok "rahasia dibuat -> $CRED_FILE"
else
  ok "rahasia sudah ada (tidak dibuat ulang)"
fi

# --- 3. Alamat & kebijakan akun (dibaca ulang setiap menjalankan skrip ini) ---
setenv "$ENVF" SITE_URL "http://$SERVER_IP"
setenv "$ENVF" API_EXTERNAL_URL "http://$SERVER_IP"
setenv "$ENVF" SUPABASE_PUBLIC_URL "http://$SERVER_IP"
setenv "$ENVF" ADDITIONAL_REDIRECT_URLS "http://$SERVER_IP"
setenv "$ENVF" DISABLE_SIGNUP "true"
setenv_if "$ENVF" ENABLE_ANONYMOUS_USERS "false"
ok "alamat: http://$SERVER_IP | pendaftaran bebas: dimatikan"

# --- 4. Semua port container hanya ke localhost (Docker mengabaikan ufw!) ---
rm -f "$SB_DIR/docker-compose.override.yml"
# Supabase versi baru memakai COMPOSE_FILE di .env. Jika variabel itu diisi, Docker
# TIDAK lagi memuat docker-compose.override.yml otomatis -> override harus didaftarkan di sana.
OVR="docker-compose.override.yml"
base_cf="$(getenvv COMPOSE_FILE || true)"; [ -n "$base_cf" ] || base_cf="docker-compose.yml"
base_cf="$(printf '%s' "$base_cf" | tr ':' '\n' | grep -vx "$OVR" | paste -sd: -)"
ports_tsv="$(cd "$SB_DIR" && COMPOSE_FILE="$base_cf" docker compose config --format json \
  | jq -r '.services | to_entries[] | .key as $k | (.value.ports // [])[] | select(.published != null and .published != "") | [$k, (.published|tostring), (.target|tostring), (.protocol // "tcp")] | @tsv')"
has_auth=0
if (cd "$SB_DIR" && COMPOSE_FILE="$base_cf" docker compose config --services) | grep -qx auth; then has_auth=1; fi
{
  echo "# Dibuat otomatis oleh 02-supabase.sh (jangan diedit; akan ditimpa)."
  echo "# - semua port container hanya ke localhost"
  echo "# - batas laju login Auth dihitung per IP klien (header dari Nginx)"
  echo "services:"
  if [ -n "$ports_tsv" ]; then
    printf '%s\n' "$ports_tsv" | awk -F'\t' '
      $1 != cur { cur = $1; printf "  %s:\n    ports: !override\n", cur }
      { printf "      - \"127.0.0.1:%s:%s/%s\"\n", $2, $3, $4 }'
  fi
  if [ "$has_auth" = 1 ]; then
    printf '  auth:\n    environment:\n      GOTRUE_RATE_LIMIT_HEADER: "%s"\n      GOTRUE_RATE_LIMIT_TOKEN_REFRESH: "%s"\n' \
      "$AUTH_RATE_LIMIT_HEADER" "$AUTH_RATE_LIMIT_TOKEN"
  fi
} > "$SB_DIR/docker-compose.override.yml"
setenv "$ENVF" COMPOSE_FILE "$base_cf:$OVR"
ok "override didaftarkan di COMPOSE_FILE ($base_cf:$OVR)"
ok "port container dikunci ke 127.0.0.1 ($(grep -c '127.0.0.1' "$SB_DIR/docker-compose.override.yml") port)"
if [ "$has_auth" = 1 ]; then ok "batas laju login: per klien (header $AUTH_RATE_LIMIT_HEADER), $AUTH_RATE_LIMIT_TOKEN per 5 menit"
else warn "layanan 'auth' tidak ditemukan di docker-compose.yml; batas laju login tidak diatur"; fi

# --- 5. Unduh image & jalankan ---
log "Mengunduh image Docker (pertama kali bisa 5-15 menit)"
dc pull
dc up -d
wait_db
wait_api
