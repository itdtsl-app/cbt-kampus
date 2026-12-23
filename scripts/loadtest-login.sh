#!/usr/bin/env bash
# Uji login serentak: menyimulasikan N mahasiswa login bersamaan.
#
#   sudo ./loadtest-login.sh [N=100] [perclient|shared]
#
#   perclient (bawaan) : tiap "mahasiswa" memakai IP berbeda (seperti kondisi nyata
#                        di lab). Harus LULUS semua (HTTP 200).
#   shared             : semua dianggap satu IP. Hanya untuk melihat apa yang terjadi
#                        bila batas laju tidak dihitung per klien (kemungkinan banyak 429).
#
# Skrip membuat 1 akun uji (zzloadtest@mhs.cbt.local) lalu menghapusnya di akhir.
# JANGAN dijalankan saat ujian sedang berlangsung (memakai CPU server).
source "$(dirname "$0")/lib.sh"; need_root

N="${1:-100}"; MODE="${2:-perclient}"
{ [[ "$N" =~ ^[0-9]+$ ]] && [ "$N" -ge 1 ] && [ "$N" -le 2000 ]; } || die "Pakai: $0 [jumlah 1-2000, bawaan 100] [perclient|shared]"
[[ "$MODE" == "perclient" || "$MODE" == "shared" ]] || die "Mode harus 'perclient' atau 'shared'."
P=$(( N > 300 ? 300 : N ))            # maksimum proses paralel

ANON="$(getenvv ANON_KEY)"; SRK="$(getenvv SERVICE_ROLE_KEY)"
HDR="$AUTH_RATE_LIMIT_HEADER"
EMAIL="zzloadtest@mhs.cbt.local"; PASS="$(openssl rand -hex 8)"
wait_api

cleanup() {
  local id
  id="$(printf "select id from auth.users where email = :'e';\n" | psql_db -tA -v e="$EMAIL" 2>/dev/null | tr -d '[:space:]' || true)"
  if [ -n "$id" ]; then
    curl -sS -o /dev/null -X DELETE "$API_LOCAL/auth/v1/admin/users/$id" -H "apikey: $SRK" -H "Authorization: Bearer $SRK" || true
  fi
}
trap cleanup EXIT
cleanup   # buang sisa uji sebelumnya

log "Membuat akun uji"
code="$(curl -sS -o /tmp/cbt-lt.json -w '%{http_code}' -X POST "$API_LOCAL/auth/v1/admin/users" \
  -H "apikey: $SRK" -H "Authorization: Bearer $SRK" -H 'Content-Type: application/json' \
  -d "$(jq -n --arg e "$EMAIL" --arg p "$PASS" '{email:$e,password:$p,email_confirm:true}')")"
[[ "$code" == 200 || "$code" == 201 ]] || die "Gagal membuat akun uji (HTTP $code): $(cat /tmp/cbt-lt.json)"

BODY="$(jq -nc --arg e "$EMAIL" --arg p "$PASS" '{email:$e,password:$p}')"

one() {   # $1 = nomor urut, $2 = mode
  local base hdr=()
  if [ "$2" = "perclient" ]; then
    base="$API_LOCAL"   # langsung ke Kong, dengan header IP klien unik (meniru Nginx)
    hdr=(-H "$HDR: 10.99.$(( ($1 - 1) / 250 )).$(( ($1 - 1) % 250 + 1 ))")
  else
    base="http://127.0.0.1"   # lewat Nginx dari server ini: semua tampak satu IP
  fi
  curl -sS -o /dev/null --max-time 60 -w '%{http_code} %{time_total}\n' -X POST \
    "$base/auth/v1/token?grant_type=password" \
    -H "apikey: $ANON" -H 'Content-Type: application/json' "${hdr[@]}" -d "$BODY" 2>/dev/null || echo "000 60"
}
export -f one
export ANON BODY API_LOCAL HDR

log "Menjalankan $N login serentak (mode: $MODE, paralel: $P)"
res="$(seq 1 "$N" | xargs -P "$P" -I{} bash -c 'one {} "$0"' "$MODE")"

total="$(printf '%s\n' "$res" | grep -c .)"
n200="$(printf '%s\n' "$res" | awk '$1==200' | grep -c . || true)"
n429="$(printf '%s\n' "$res" | awk '$1==429' | grep -c . || true)"
nother=$(( total - n200 - n429 ))
sorted="$(printf '%s\n' "$res" | awk '{print $2}' | sort -n)"
p50="$(printf '%s\n' "$sorted" | awk -v n="$total" 'NR==int((n+1)/2) {print; exit}')"
p95="$(printf '%s\n' "$sorted" | awk -v n="$total" 'NR>=int(n*0.95+0.999) {print; exit}')"
pmax="$(printf '%s\n' "$sorted" | tail -1)"

echo
echo "Hasil ($MODE): total=$total | berhasil(200)=$n200 | ditolak 429=$n429 | lainnya=$nother"
echo "Waktu respons (detik): median=$p50  p95=$p95  maks=$pmax"
echo

if [ "$MODE" = "shared" ]; then
  echo "Mode 'shared' hanya informasi: menunjukkan perilaku bila semua klien dianggap satu IP."
  [ "$n429" -gt 0 ] && echo "Ada $n429 penolakan 429, itu sebabnya batas laju dihitung per klien (mode perclient)."
  exit 0
fi

if [ "$n200" -eq "$total" ]; then
  printf '\033[1;32mLULUS\033[0m: semua %s login berhasil.\n' "$total"
  awk -v p="$p95" 'BEGIN{ if (p+0 > 5) print "Catatan: p95 > 5 detik. Server lambat saat login serentak (bcrypt memakai CPU). Pertimbangkan CPU lebih banyak atau mengatur jadwal masuk per kelompok." }'
  exit 0
fi
printf '\033[1;31mGAGAL\033[0m: %s dari %s login tidak berhasil.\n' "$(( total - n200 ))" "$total"
if [ "$n429" -gt 0 ]; then
  echo " - Ada 429 (batas laju): header '$HDR' belum dipakai Auth. Periksa:"
  echo "     sudo ./scripts/09-verify.sh    (cek 'batas laju login dihitung per klien')"
  echo "     cat $SB_DIR/docker-compose.override.yml   (harus ada GOTRUE_RATE_LIMIT_HEADER)"
  echo "   lalu jalankan ulang: sudo ./scripts/02-supabase.sh"
  echo "   Jika tetap 429, naikkan AUTH_RATE_LIMIT_TOKEN di config.env dan jalankan ulang 02-supabase.sh."
fi
if [ "$nother" -gt 0 ]; then
  echo " - $nother permintaan gagal/timeout (kode lain): server kewalahan. Cek 'docker compose logs --tail=50 auth db kong' dan 'free -h'."
fi
exit 1
