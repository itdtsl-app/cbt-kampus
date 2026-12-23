#!/usr/bin/env bash
# Uji beban ujian penuh: N peserta login, mulai ujian, menjawab, heartbeat, lalu mengumpulkan.
#
#   sudo ./loadtest-exam.sh "<judul-atau-UUID-ujian>" [N=200] [menit=5] [ramp_detik=60] [jawab_tiap_detik=20]
#
# Contoh:
#   sudo ./loadtest-exam.sh "UJI BEBAN 200"                 # 200 peserta, 5 menit, login tersebar 60 detik
#   sudo ./loadtest-exam.sh "UJI BEBAN 200" 200 10 30 5     # lebih berat: jawab tiap ~5 detik
#
# PRASYARAT: buat ujian khusus di aplikasi (lihat PANDUAN-INSTALASI.md, "Uji beban ujian penuh").
#   - Judul ujian HARUS memuat kata "UJI BEBAN" (pengaman agar ujian asli tidak tersentuh).
#   - Status AKTIF, jendela waktu sedang terbuka, durasi lebih lama dari lama uji.
#
# Skrip membuat N akun uji (zzlt0001@mhs.cbt.local ...), memasukkannya ke kelas ujian itu,
# menjalankan k6 (Docker), lalu MENGHAPUS semua akun uji beserta datanya.
source "$(dirname "$0")/lib.sh"; need_root

TARGET="${1:-}"; N="${2:-200}"; DUR_MIN="${3:-5}"; RAMP="${4:-60}"; EVERY="${5:-20}"
{ [ -n "$TARGET" ] && [[ "$N" =~ ^[0-9]+$ ]] && [[ "$DUR_MIN" =~ ^[0-9]+$ ]] && [[ "$RAMP" =~ ^[0-9]+$ ]] && [[ "$EVERY" =~ ^[0-9]+$ ]]; } \
  || die "Pakai: $0 \"<judul/UUID ujian>\" [N=200] [menit=5] [ramp_detik=60] [jawab_tiap_detik=20]"
[ "$N" -ge 1 ] && [ "$N" -le 1000 ] && [ "$DUR_MIN" -ge 1 ] && [ "$EVERY" -ge 1 ] || die "Nilai di luar rentang (N 1-1000, menit >= 1, jawab_tiap >= 1)."
DUR=$(( DUR_MIN * 60 ))

SRK="$(getenvv SERVICE_ROLE_KEY)"; ANON="$(getenvv ANON_KEY)"
HDR="$AUTH_RATE_LIMIT_HEADER"
q1() { printf '%s\n' "$1" | psql_db -tA -v x="$TARGET" | tr -d '\r' | head -1; }

# ---------- 1. Cari & periksa ujian ----------
wait_api
if [[ "$TARGET" =~ ^[0-9a-fA-F-]{36}$ ]]; then
  EXAM="$(q1 "select id from exams where id = :'x'::uuid")"
else
  cnt="$(q1 "select count(*) from exams where title = :'x'")"
  [ "$cnt" = "1" ] || die "Ujian berjudul \"$TARGET\" ditemukan $cnt kali (harus tepat 1). Pakai UUID, atau samakan judulnya persis."
  EXAM="$(q1 "select id from exams where title = :'x'")"
fi
[ -n "$EXAM" ] || die "Ujian tidak ditemukan."
TITLE="$(printf "select title from exams where id = :'e';\n" | psql_db -tA -v e="$EXAM" | head -1)"
if ! printf '%s' "$TITLE" | grep -qi 'uji beban' && [ "${FORCE:-0}" != "1" ]; then
  die "Judul ujian \"$TITLE\" tidak memuat \"UJI BEBAN\". Buat ujian khusus uji beban agar ujian asli tidak tersentuh."
fi
ex() { printf "select %s from exams where id = :'e';\n" "$1" | psql_db -tA -v e="$EXAM" | tr -d '[:space:]'; }
STATUS="$(ex status)"; START_S="$(ex "extract(epoch from (start_at - now()))::int")"; END_S="$(ex "extract(epoch from (end_at - now()))::int")"
DURATION_S="$(( $(ex duration_minutes) * 60 ))"; EXAM_TOKEN="$(printf "select coalesce(access_token,'') from exams where id = :'e';\n" | psql_db -tA -v e="$EXAM" | head -1 | tr -d '[:space:]')"
NQ="$(printf "select count(*) from exam_questions where exam_id = :'e';\n" | psql_db -tA -v e="$EXAM" | tr -d '[:space:]')"
NCLS="$(printf "select count(*) from exam_classes where exam_id = :'e';\n" | psql_db -tA -v e="$EXAM" | tr -d '[:space:]')"

[ "$STATUS" = "AKTIF" ] || die "Status ujian '$STATUS'. Ubah ke AKTIF di Manajemen Ujian."
[ "$START_S" -le 0 ] || die "Ujian baru dibuka $START_S detik lagi. Atur jadwal mulai ke waktu yang sudah lewat."
NEED=$(( RAMP + DUR + 120 ))
[ "$END_S" -gt "$NEED" ] || die "Jendela ujian menutup dalam $END_S detik, sedangkan uji butuh sekitar $NEED detik. Perpanjang waktu 'Ditutup'."
[ "$DURATION_S" -gt $(( DUR + 90 )) ] || die "Durasi ujian ($((DURATION_S/60)) menit) terlalu singkat untuk uji $DUR_MIN menit. Naikkan durasi ujian."
[ "$NQ" -ge 1 ] || die "Ujian belum memiliki soal."
[ "$NCLS" -ge 1 ] || die "Ujian belum memiliki kelas peserta."

echo
echo "  Ujian        : $TITLE"
echo "  Peserta uji  : $N akun (zzlt0001..@mhs.cbt.local), dimasukkan sementara ke kelas ujian ini"
echo "  Soal         : $NQ | login tersebar $RAMP dtk | mengerjakan $DUR_MIN menit | jawab tiap ~$EVERY dtk"
echo "  Akhirnya     : semua akun uji & datanya DIHAPUS otomatis"
read -r -p "Ketik YA untuk memulai: " a
[ "$a" = "YA" ] || { echo "Dibatalkan."; exit 0; }

PASS="$(openssl rand -hex 8)Aa1"

# ---------- Pembersihan (selalu dijalankan) ----------
STAT=/tmp/cbt-lt-stats.txt; VM=/tmp/cbt-lt-vmstat.txt
SPID=""; VPID=""
cleanup_users() {
  local ids
  # hasil/peserta tidak ikut terhapus saat akun dihapus (tanpa cascade), jadi hapus dulu lewat SQL
  psql_db -q >/dev/null 2>&1 <<'SQL' || true
delete from activity_logs where user_id in (select id from auth.users where email like 'zzlt%@mhs.cbt.local');
delete from exam_participants where student_id in (select id from auth.users where email like 'zzlt%@mhs.cbt.local');
SQL
  ids="$(psql_db -tA -c "select id from auth.users where email like 'zzlt%@mhs.cbt.local'" 2>/dev/null | tr -d '\r' || true)"
  if [ -n "$ids" ]; then
    printf '%s\n' "$ids" | xargs -P 16 -I{} curl -sS -o /dev/null -X DELETE "$API_LOCAL/auth/v1/admin/users/{}" \
      -H "apikey: $SRK" -H "Authorization: Bearer $SRK" || true
  fi
}
finish() {
  [ -n "$SPID" ] && kill "$SPID" 2>/dev/null || true
  [ -n "$VPID" ] && kill "$VPID" 2>/dev/null || true
  log "Membersihkan akun uji"
  cleanup_users
  left="$(psql_db -tA -c "select count(*) from auth.users where email like 'zzlt%@mhs.cbt.local'" 2>/dev/null | tr -d '[:space:]' || echo '?')"
  if [ "$left" = "0" ]; then ok "semua akun uji sudah dihapus"
  else warn "Masih ada $left akun uji. Jalankan ulang skrip ini (ia membersihkan sisa di awal) atau hapus lewat menu Daftar Mahasiswa (NIM berawalan ZZLT)."; fi
}
trap finish EXIT
cleanup_users   # sisa uji sebelumnya

# ---------- 2. Buat akun uji ----------
log "Membuat $N akun uji"
export API_LOCAL SRK PASS
mk() {
  local i; i="$(printf '%04d' "$1")"
  curl -sS -o /dev/null -w '%{http_code}\n' -X POST "$API_LOCAL/auth/v1/admin/users" \
    -H "apikey: $SRK" -H "Authorization: Bearer $SRK" -H 'Content-Type: application/json' \
    -d "$(jq -nc --arg e "zzlt${i}@mhs.cbt.local" --arg p "$PASS" --arg n "Peserta Uji $i" --arg id "ZZLT$i" \
        '{email:$e,password:$p,email_confirm:true,user_metadata:{full_name:$n,nim_nip:$id}}')"
}
export -f mk
codes="$(seq 1 "$N" | xargs -P 16 -I{} bash -c 'mk {}')"
made="$(printf '%s\n' "$codes" | grep -cE '^(200|201)$' || true)"
[ "$made" -eq "$N" ] || die "Hanya $made dari $N akun berhasil dibuat (kode: $(printf '%s\n' "$codes" | sort | uniq -c | tr '\n' ' '))."
ok "$N akun uji dibuat"

psql_db -q -v x="$EXAM" <<'SQL'
insert into class_students (class_id, student_id)
select ec.class_id, u.id
from (select class_id from exam_classes where exam_id = :'x'::uuid limit 1) ec
cross join auth.users u
where u.email like 'zzlt%@mhs.cbt.local'
on conflict do nothing;
SQL
ok "akun uji dimasukkan ke kelas ujian"

# ---------- 3. Jalankan k6 ----------
log "Menyiapkan k6 (Docker)"
docker pull -q grafana/k6:latest >/dev/null || warn "Gagal menarik image k6 terbaru; memakai salinan lokal bila ada."
: > "$STAT"; : > "$VM"
( while :; do docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}' >> "$STAT" 2>/dev/null; sleep 5; done ) &
SPID=$!
vmstat 5 > "$VM" &
VPID=$!

log "Menjalankan uji: $N peserta, $DUR_MIN menit mengerjakan (total ~$(( (RAMP + DUR + 60) / 60 )) menit)"
echo "Tip: buka Monitoring Ujian di aplikasi untuk melihat peserta uji bermunculan (IP 10.99.x.x)."
echo
rc=0
docker run --rm -i --network host \
  -e BASE="$API_LOCAL" -e ANON="$ANON" -e EXAM="$EXAM" -e EXAM_TOKEN="$EXAM_TOKEN" -e PASS="$PASS" -e HDR="$HDR" \
  -e N="$N" -e RAMP="$RAMP" -e DUR="$DUR" -e EVERY="$EVERY" \
  -v "$KIT_DIR/scripts/exam-load.js":/test/exam-load.js:ro \
  grafana/k6:latest run --quiet /test/exam-load.js || rc=$?

kill "$SPID" "$VPID" 2>/dev/null || true; SPID=""; VPID=""

# ---------- 4. Ringkasan sisi server ----------
echo
echo "================  RINGKASAN SERVER  ================"
printf "select p.status::text as status, count(*) as peserta from exam_participants p join auth.users u on u.id = p.student_id where p.exam_id = :'e' and u.email like 'zzlt%%@mhs.cbt.local' group by 1 order by 1;\n" \
  | psql_db -v e="$EXAM" || true
printf "select count(*) as jawaban_tersimpan from answers a join exam_participants p on p.id = a.participant_id join auth.users u on u.id = p.student_id where p.exam_id = :'e' and u.email like 'zzlt%%@mhs.cbt.local';\n" \
  | psql_db -v e="$EXAM" || true
echo
echo "Puncak CPU per container (selama uji):"
awk '{ v=$2; gsub("%","",v); if (v+0 > m[$1]) m[$1]=v+0 } END { for (k in m) printf "  %-28s %5.0f%%\n", k, m[k] }' "$STAT" | sort -k2 -nr | head -6
awk 'NR>3 && $15 ~ /^[0-9]+$/ { if (mn=="" || $15<mn) mn=$15 } END { if (mn!="") printf "\nCPU server terpakai puncak: sekitar %d%%  (100%% = seluruh core penuh)\n", 100-mn }' "$VM"
echo "===================================================="
echo
if [ "$rc" -eq 0 ]; then
  printf '\033[1;32mLULUS\033[0m: semua ambang batas terpenuhi untuk %s peserta.\n' "$N"
else
  printf '\033[1;31mGAGAL\033[0m: ada ambang batas yang terlampaui (k6 kode %s). Baca bagian "thresholds" di atas.\n' "$rc"
  echo "Petunjuk: 429 -> jalankan loadtest-login.sh & periksa pengaturan Auth; p95 tinggi + CPU database/rest tinggi -> tambah CPU atau"
  echo "turunkan beban; p95 tinggi tetapi CPU rendah -> kemungkinan antrean koneksi database (lihat PANDUAN bagian uji beban)."
fi
exit "$rc"
