#!/usr/bin/env bash
source "$(dirname "$0")/lib.sh"; need_root
log "[7/9] Membuat akun admin aplikasi"
wait_api
[[ "$ADMIN_EMAIL" =~ ^[^[:space:]@\']+@[^[:space:]@\']+\.[^[:space:]@\']+$ ]] || die "ADMIN_EMAIL di config.env tidak valid."
SRK="$(getenvv SERVICE_ROLE_KEY)"
EMAIL="$(printf '%s' "$ADMIN_EMAIL" | tr '[:upper:]' '[:lower:]')"

n="$(printf "select count(*) from auth.users where email = :'e';\n" | psql_db -tA -v e="$EMAIL" | tr -d '[:space:]')"
if [ "$n" != "0" ]; then
  ok "akun $EMAIL sudah ada (tidak dibuat ulang)"
else
  PASS="${ADMIN_PASSWORD:-$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-14)}"
  [ "${#PASS}" -ge 8 ] || die "ADMIN_PASSWORD minimal 8 karakter."
  body="$(jq -n --arg e "$EMAIL" --arg p "$PASS" --arg n "$ADMIN_NAME" \
    '{email:$e,password:$p,email_confirm:true,user_metadata:{full_name:$n}}')"
  code="$(curl -sS -o /tmp/cbt-admin.json -w '%{http_code}' -X POST "$API_LOCAL/auth/v1/admin/users" \
    -H "apikey: $SRK" -H "Authorization: Bearer $SRK" -H 'Content-Type: application/json' -d "$body")"
  [[ "$code" == 200 || "$code" == 201 ]] || die "Gagal membuat admin (HTTP $code): $(cat /tmp/cbt-admin.json)"
  { printf 'ADMIN_EMAIL=%q\n' "$EMAIL"; printf 'ADMIN_PASSWORD=%q\n' "$PASS"; } >> "$CRED_FILE"
  ok "akun dibuat"
fi
printf "update public.profiles set role='ADMIN', is_active=true where id in (select id from auth.users where email = :'e');\n" | psql_db -q -v e="$EMAIL"
r="$(printf "select role from public.profiles where id in (select id from auth.users where email = :'e');\n" | psql_db -tA -v e="$EMAIL" | tr -d '[:space:]')"
[ "$r" = "ADMIN" ] || die "Peran admin gagal diatur (hasil: '$r'). Apakah SQL schema sudah berhasil dijalankan?"
ok "$EMAIL berperan ADMIN"
