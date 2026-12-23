# CBT Kampus

Aplikasi ujian berbasis komputer (CBT) untuk kampus: bank soal (boleh bergambar), jadwal ujian, pengamanan ujian (layar penuh, deteksi Developer Tools, satu perangkat per akun, ikatan IP), monitoring, penilaian, laporan, serta berita acara dengan kop surat yang dapat diatur.

**Teknologi:** React + Vite (frontend) · Supabase (Postgres, Auth, Storage, Edge Functions).
**Dua cara pasang:** Supabase Cloud + GitHub Pages, atau server lokal kampus (self-hosted).

> Status pengujian: kode dibangun dan diperiksa (build, sintaks SQL, pembacaan template). Pemasangan di proyek Supabase/GitHub dan server nyata **belum diuji oleh penyusun**; workflow GitHub Actions belum pernah dijalankan. Lakukan uji terima (`docs/PANDUAN-CBT-KAMPUS.md`, bagian 26) sebelum ujian resmi.

## Struktur repositori

```
app/                    Frontend (React + Vite). package.json, src/, public/ (template soal & mahasiswa)
supabase/
  config.toml           Konfigurasi Supabase CLI
  migrations/           16 berkas SQL bertanda waktu (skema, RLS, fungsi, bucket gambar soal)
  functions/            Edge Functions: create-user, delete-users, import-students, reset-password
  optional/             SQL opsional (tidak otomatis), mis. kebijakan IP untuk cloud
.github/workflows/      ci.yml · deploy-pages.yml · deploy-supabase.yml
install.sh, scripts/    Pemasang & perawatan server lokal (jalur B)
nginx/, config.env.example
docs/                   PANDUAN-CBT-KAMPUS.md (instalasi + penggunaan), catatan tahap
```

---

## Jalur A: Supabase Cloud + GitHub Pages

### 1. Buat proyek Supabase
Buat proyek di supabase.com. Catat: **Project ref** (bagian `xxxx` pada `https://xxxx.supabase.co`), **database password**, serta **URL** dan **anon public key** (Project Settings → API). Buat juga **access token** di Account → Access Tokens.

### 2. Dorong repositori ke GitHub
```bash
git init && git add . && git commit -m "CBT Kampus"
git branch -M main
git remote add origin https://github.com/USERNAME/NAMA-REPO.git
git push -u origin main
```

### 3. Isi Secrets GitHub (Settings → Secrets and variables → Actions)
| Secret | Isi |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | Access token akun Supabase |
| `SUPABASE_PROJECT_ID` | Project ref |
| `SUPABASE_DB_PASSWORD` | Password database proyek |
| `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | anon public key (**bukan** `service_role`) |

### 4. Aktifkan GitHub Pages
Settings → Pages → Source: **GitHub Actions**.

### 5. Terapkan database & fungsi
Actions → **Deploy database & Edge Functions ke Supabase** → Run workflow (atau otomatis saat push yang mengubah `supabase/`). Atau manual dari komputer Anda:
```bash
npm i -g supabase            # atau: brew install supabase/tap/supabase
supabase login
supabase link --project-ref <ref>
supabase db push
supabase functions deploy
```
Proyek yang **sudah** pernah dijalankan manual lewat SQL Editor: tandai migrasi yang sudah ada agar tidak diulang, mis. `supabase migration repair --status applied 20260101000100 20260101000200 …`, lalu `supabase db push` untuk sisanya.

### 6. Pengaturan Dashboard Supabase (tidak dibawa oleh repositori)
- **Authentication → Sign In / Providers → Email**: matikan *Confirm email* dan pendaftaran bebas (*Allow new users to sign up*).
- **Authentication → URL Configuration**: *Site URL* = alamat Pages Anda (`https://USERNAME.github.io/NAMA-REPO/`).
- **Authentication → Rate Limits**: naikkan batas masuk (sign-in) bila tersedia di paket Anda. Pada ujian serentak seluruh mahasiswa tampak berasal dari satu IP kampus, sehingga batas bawaan per IP bisa menolak banyak login.
- **SMTP kustom** bila memakai tombol "lupa password" lewat email (email bawaan sangat dibatasi). Reset password oleh admin/dosen tidak memerlukannya.

### 7. Buat akun admin pertama
Authentication → Users → **Add user** (isi email + password, centang *Auto Confirm User*). Lalu di SQL Editor:
```sql
update public.profiles set role = 'ADMIN', is_active = true
where id = (select id from auth.users where email = 'admin@kampus.ac.id');
```
Buka situs Pages, masuk dengan akun itu. Admin kemudian membuat dosen, kelas, dan mahasiswa dari aplikasi.

### 8. Catatan khusus cloud
- **Kontrol IP & perangkat:** server melihat IP publik kampus (NAT) dan header IP bisa dipalsukan klien. Jalankan `supabase/optional/cloud_ip_policy_warn.sql` agar ujian memakai mode **Hanya catat**. Pembatasan *satu perangkat per akun* tetap bekerja.
- **Batas paket:** periksa batas penyimpanan, pengguna aktif, dan penjedaan proyek tidak aktif pada paket Supabase Anda sebelum hari ujian.
- **Performa ujian serentak:** lakukan uji beban kecil sebelum ujian besar.

---

## Jalur B: Server lokal kampus (self-hosted)

Ubuntu Server 24.04, tanpa domain/HTTPS, diakses lewat IP lokal. Lengkapnya di `docs/PANDUAN-CBT-KAMPUS.md` (Bagian A).

```bash
git clone https://github.com/USERNAME/NAMA-REPO.git ~/cbt-deploy && cd ~/cbt-deploy
cp config.env.example config.env && nano config.env      # isi IP server, email admin, dll.
sudo chmod +x install.sh scripts/*.sh
sudo ./install.sh                                         # 9 tahap, sekali jalan
```
Memperbarui: `git pull`, lalu dari folder yang sama `sudo ./scripts/03-sql.sh`, `sudo ./scripts/04-functions.sh`, `sudo ./scripts/05-frontend.sh`, `sudo ./scripts/09-verify.sh`, dan `sudo ./scripts/08-backup.sh` (menyegarkan salinan skrip di `/opt/cbt/kit`). Migrasi yang sudah dijalankan dilewati otomatis. **Jangan meng-commit `config.env`** (sudah ada di `.gitignore`).

## Jalur C: Pengembangan lokal

```bash
supabase start                       # perlu Docker; menerapkan supabase/migrations
cd app && cp .env.example .env       # isi URL & anon key dari keluaran `supabase status`
npm ci && npm run dev
```

## Menambah migrasi baru

Buat berkas `supabase/migrations/<YYYYMMDDHHMMSS>_nama_singkat.sql` dengan awalan waktu **lebih besar** dari yang ada (huruf kecil, angka, garis bawah). Berkas harus aman diulang (`if not exists`, `create or replace`). CI memeriksa nama dan urutan. Jangan mengubah migrasi yang sudah dipakai; tambahkan berkas baru.

## Keamanan

- Jangan pernah menaruh `service_role` key di frontend, repositori, atau Secrets `VITE_*`. Edge Functions memakainya dari lingkungan Supabase.
- Jangan meng-commit `.env`, `config.env`, atau berkas kredensial.
- Aplikasi tidak mengirim kunci jawaban ke browser; seluruh penilaian terjadi di database.

## Lisensi

Belum ditentukan. Tambahkan berkas `LICENSE` sesuai kebijakan kampus sebelum repositori dipublikasikan.
