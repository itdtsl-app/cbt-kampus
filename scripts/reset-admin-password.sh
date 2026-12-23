#!/usr/bin/env bash
# Atur ulang password akun (mis. admin lupa):  sudo ./reset-admin-password.sh email@kampus.ac.id PasswordBaru123
source "$(dirname "$0")/lib.sh"; need_root
email="$(printf '%s' "${1:-}" | tr '[:upper:]' '[:lower:]')"; pass="${2:-}"
[ -n "$email" ] && [ "${#pass}" -ge 8 ] || die "Pakai: $0 <email> <password-baru (min 8 karakter)>"
SRK="$(getenvv SERVICE_ROLE_KEY)"
id="$(printf "select id from auth.users where email = :'e';\n" | psql_db -tA -v e="$email" | tr -d '[:space:]')"
[ -n "$id" ] || die "Akun $email tidak ditemukan."
code="$(curl -sS -o /tmp/cbt-rp.json -w '%{http_code}' -X PUT "$API_LOCAL/auth/v1/admin/users/$id" \
  -H "apikey: $SRK" -H "Authorization: Bearer $SRK" -H 'Content-Type: application/json' \
  -d "$(jq -n --arg p "$pass" '{password:$p}')")"
[ "$code" = 200 ] || die "Gagal (HTTP $code): $(cat /tmp/cbt-rp.json)"
ok "password $email diubah"
