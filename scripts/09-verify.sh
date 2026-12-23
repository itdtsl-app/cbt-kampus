#!/usr/bin/env bash
source "$(dirname "$0")/lib.sh"
log "[9/9] Pemeriksaan akhir (smoke test)"
BASE="http://127.0.0.1"          # lewat Nginx, seperti yang dilihat browser
ANON="$(getenvv ANON_KEY)"; SRK="$(getenvv SERVICE_ROLE_KEY)"
# shellcheck disable=SC1090
[ -f "$CRED_FILE" ] && { set -a; source "$CRED_FILE"; set +a; }
PASS_N=0; FAIL_N=0
pass() { ok "$1"; PASS_N=$((PASS_N+1)); }
fail() { printf '  \033[1;31m[GAGAL]\033[0m %s\n' "$1"; FAIL_N=$((FAIL_N+1)); }

# 1. Halaman web
if curl -fsS "$BASE/" | grep -q 'id="root"'; then pass "halaman web tampil"; else fail "halaman web tidak tampil (cek Nginx & $WEB_ROOT)"; fi
# 2. API lewat Nginx
if curl -fsS -o /dev/null -H "apikey: $ANON" "$BASE/auth/v1/health"; then pass "API Supabase terjangkau lewat Nginx"; else fail "API tidak terjangkau lewat Nginx"; fi
# 3. Port internal tidak terbuka ke jaringan
exposed="$(ss -H -ltn | awk '{print $4}' | grep -E ':(8000|8443|5432|6543|4000|3000)$' | grep -vE '^(127\.|\[::1\])' || true)"
if [ -z "$exposed" ]; then pass "port internal (8000/5432/6543/...) hanya di localhost"; else fail "port terbuka ke jaringan: $(echo "$exposed" | tr '\n' ' ')"; fi
# 3b. Batas laju login per klien aktif di container Auth
aid="$(dc ps -q auth 2>/dev/null | head -1 || true)"
if [ -n "$aid" ] && docker inspect "$aid" --format '{{range .Config.Env}}{{println .}}{{end}}' | grep -q "^GOTRUE_RATE_LIMIT_HEADER=${AUTH_RATE_LIMIT_HEADER}$"; then
  pass "batas laju login dihitung per klien (header ${AUTH_RATE_LIMIT_HEADER})"
else
  fail "pengaturan batas laju login tidak aktif di container Auth (jalankan ulang 02-supabase.sh)"
fi
# 4. Bucket gambar soal
b="$(psql_db -tA -c "select public from storage.buckets where id='question-images'" | tr -d '[:space:]')"
if [ "$b" = "t" ]; then pass "bucket question-images ada & publik"; else fail "bucket question-images tidak ada"; fi

# 5. Login admin
TOKEN=""
if [ -n "${ADMIN_EMAIL:-}" ] && [ -n "${ADMIN_PASSWORD:-}" ]; then
  TOKEN="$(curl -sS -X POST "$BASE/auth/v1/token?grant_type=password" -H "apikey: $ANON" -H 'Content-Type: application/json' \
    -d "$(jq -n --arg e "$ADMIN_EMAIL" --arg p "$ADMIN_PASSWORD" '{email:$e,password:$p}')" | jq -r '.access_token // empty')"
fi
if [ -n "$TOKEN" ]; then pass "login admin berhasil"; else fail "login admin gagal (password admin ada di $CRED_FILE bila dibuat otomatis)"; fi

if [ -n "$TOKEN" ]; then
  # 6. RPC dashboard
  c="$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$BASE/rest/v1/rpc/staff_dashboard" -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{}')"
  if [ "$c" = 200 ]; then pass "fungsi database (RPC staff_dashboard) berjalan"; else fail "RPC staff_dashboard HTTP $c"; fi
  # 6b. IP klien sampai ke database (dasar fitur pemantauan IP peserta)
  ipr="$(curl -sS -X POST "$BASE/rest/v1/rpc/my_client_ip" -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{}' | tr -d '"[:space:]')"
  if [[ "$ipr" =~ ^[0-9a-fA-F:.]+$ ]]; then pass "IP klien terbaca di database ($ipr) -> pemantauan IP peserta siap"
  else fail "IP klien tidak terbaca di database (hasil: '${ipr:-kosong}'). Cek header X-Client-IP di Nginx dan SQL cbt_kampus_ip_peserta"; fi
  # 6c. Gambar soal: unggah lewat Nginx lalu buka lewat alamat publik (seperti yang dilakukan browser), lalu hapus
  png="$(mktemp)"; printf 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==' | base64 -d > "$png"
  oname="zz-verify-$(date +%s).png"
  up="$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$BASE/storage/v1/object/question-images/$oname" -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: image/png' --data-binary @"$png")"
  got="$(curl -sS -o /dev/null -w '%{http_code} %{content_type}' "$BASE/storage/v1/object/public/question-images/$oname")"
  curl -sS -o /dev/null -X DELETE "$BASE/storage/v1/object/question-images/$oname" -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" || true
  rm -f "$png"
  if [ "$up" = 200 ] && [ "${got%% *}" = 200 ] && [[ "$got" == *image/png* ]]; then pass "gambar soal dapat diunggah & dibuka lewat Nginx"
  else fail "gambar soal bermasalah (unggah HTTP $up, buka: $got). Cek Nginx /storage/ dan layanan storage"; fi
  # 7. Edge Function: harus menolak masukan kosong dengan pesan dari kode kita
  r="$(curl -sS -X POST "$BASE/functions/v1/create-user" -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{}')"
  if echo "$r" | grep -q 'Nama wajib diisi'; then pass "Edge Function create-user berjalan"; else fail "Edge Function create-user tidak sesuai harapan: $r"; fi
  # 8. Uji impor 1 mahasiswa (membuktikan Auth + trigger + fungsi import), lalu dihapus
  r="$(curl -sS -X POST "$BASE/functions/v1/import-students" -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
    -d '{"rows":[{"nim":"ZZTEST001","nama":"Uji Instalasi"}]}')"
  sid="$(echo "$r" | jq -r '.results[0].student_id // empty')"; st="$(echo "$r" | jq -r '.results[0].status // empty')"
  if [ -n "$sid" ] && [ "$st" = "DIBUAT" ]; then
    pass "impor mahasiswa berjalan (akun @mhs.cbt.local dapat dibuat)"
    curl -sS -o /dev/null -X DELETE "$API_LOCAL/auth/v1/admin/users/$sid" -H "apikey: $SRK" -H "Authorization: Bearer $SRK" || true
  else
    fail "impor mahasiswa uji gagal: $r"
    [ -n "$sid" ] && curl -sS -o /dev/null -X DELETE "$API_LOCAL/auth/v1/admin/users/$sid" -H "apikey: $SRK" -H "Authorization: Bearer $SRK" || true
  fi
fi

echo
if [ "$FAIL_N" -eq 0 ]; then
  printf '\033[1;32mSEMUA PEMERIKSAAN LULUS (%s)\033[0m\n' "$PASS_N"
else
  printf '\033[1;31m%s pemeriksaan gagal, %s lulus. Lihat bagian Pemecahan Masalah di PANDUAN-INSTALASI.md\033[0m\n' "$FAIL_N" "$PASS_N"
fi
cat <<INFO

=======================  RINGKASAN  =======================
 Aplikasi (untuk mahasiswa/dosen) : http://$SERVER_IP
 Login admin                      : ${ADMIN_EMAIL:-$(grep '^ADMIN_EMAIL=' "$CRED_FILE" 2>/dev/null | cut -d= -f2)}
 Password admin                   : lihat $CRED_FILE
 Supabase Studio (khusus admin)   : dari laptop admin jalankan
      ssh -L 8000:localhost:8000 <user>@$SERVER_IP
    lalu buka http://localhost:8000  (user/password di $CRED_FILE)
 Status sistem                    : sudo $INSTALL_DIR/kit/scripts/status.sh
 Backup otomatis                  : $INSTALL_DIR/backups (02:00 setiap hari)
 Uji login serentak (sebelum ujian): sudo $INSTALL_DIR/kit/scripts/loadtest-login.sh 200
 Log instalasi                    : /var/log/cbt-install.log
===========================================================
INFO
[ "$FAIL_N" -eq 0 ]
