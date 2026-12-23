# Panduan Lengkap CBT Kampus
**Instalasi, perawatan, dan penggunaan aplikasi · Server lokal kampus · Ubuntu Server 24.04 · diakses lewat IP lokal (tanpa domain, tanpa HTTPS)**

## Isi panduan

**Bagian A: Instalasi dan perawatan**
0 Gambaran singkat · 1 Kebutuhan · 2 Pasang Ubuntu · 3 IP tetap · 4 Salin paket · 5 `config.env` · 6 Jalankan installer · 7 Periksa dari komputer lain · 8 Penyiapan awal aplikasi · 9 Perawatan harian (backup, IP peserta, uji beban) · 10 Daftar periksa hari ujian · 11 Pemecahan masalah · 12 Keamanan · 13 Hapus/mulai dari nol · 14 Catatan dan batasan

**Bagian B: Penggunaan aplikasi (termasuk fitur baru)**
15 Peran dan menu · 16 Alur ujian · 17 Bank soal, impor, dan **gambar pada soal** · 18 Menjadwalkan ujian · 19 **Pengamanan ujian** (DevTools, satu perangkat, IP) · 20 **Monitoring dan Reset Perangkat & IP** · 21 Penilaian dan laporan · 22 **Berita Acara** dengan kop surat dan tanda tangan yang dapat diatur · 23 Panduan mahasiswa

**Bagian C: Pembaruan, uji terima, dan pemecahan masalah**
24 Memasang pembaruan (patch) · 25 Daftar berkas SQL · 26 Uji terima fitur baru · 27 Pemecahan masalah tambahan

### Fitur yang ditambahkan setelah paket awal

| Fitur | Ringkasan | Bagian |
|---|---|---|
| Gambar pada soal | Impor Word/Excel kini membaca gambar soal dan gambar opsi; daftar soal menampilkannya | 17 |
| Deteksi Developer Tools | F12 dan pintasan DevTools diblokir; DevTools yang terbuka dicatat sebagai pelanggaran | 19 |
| Satu akun, satu perangkat | Akun mahasiswa hanya aktif di satu perangkat | 19, 20 |
| Ikatan IP dan IP kembar | Ujian terikat ke IP awal; satu IP tidak boleh dipakai dua peserta aktif (mode per ujian) | 19 |
| Reset Perangkat & IP | Menu dan tombol untuk pindah perangkat/ganti IP, dengan riwayat | 20 |
| Berita Acara Ujian | Dokumen pelaksanaan ujian dengan daftar hadir, kop surat, dan tanda tangan yang dapat diatur | 22 |
| Berita Acara Hasil Ujian | Ringkasan dan daftar nilai peserta, memakai kop yang sama | 22 |
| Perbaikan `02-supabase.sh` | Port dan batas laju login kini benar-benar diterapkan pada Supabase versi baru | 24 |

> **Penting sebelum memasang pembaruan:** jalankan skrip pemasangan (`03-sql.sh`, `05-frontend.sh`, `09-verify.sh`) dari folder **`cbt-deploy`**, bukan dari `/opt/cbt/kit`. Lihat bagian 24.

---

# BAGIAN A: INSTALASI DAN PERAWATAN

---

## 0. Gambaran singkat

```
Browser mahasiswa/dosen  ──►  http://192.168.1.50  (Nginx, port 80)
                                   │
                  ┌────────────────┴─────────────────┐
                  │ tampilan web (berkas statis)     │
                  │ /auth /rest /storage /functions  │──►  Supabase (Docker, hanya localhost)
                  └──────────────────────────────────┘      Postgres · Auth · Storage · Edge Functions
```

- Satu alamat, satu port (80). Port database dan API Supabase **tidak** terbuka ke jaringan.
- Semua dipasang oleh satu perintah: `sudo ./install.sh`. Anda tinggal menyiapkan server, mengedit satu berkas pengaturan, lalu menunggu.
- Perbaikan khusus HTTP sudah diterapkan di kode (`src/uuid.js`). Tanpa perbaikan itu, mahasiswa tidak bisa memulai ujian di alamat `http://IP`.

---

## 1. Kebutuhan

| Item | Minimum | Disarankan |
|---|---|---|
| CPU | 2 core | 4 core |
| RAM | 4 GB | 8 GB atau lebih |
| Disk | 40 GB SSD | 100 GB SSD |
| Jaringan | Ethernet, **IP tetap**, bisa keluar ke internet | + UPS |
| OS | Ubuntu Server 24.04 LTS | |

Server harus bisa mengakses internet (saat instalasi, dan saat Edge Function dimulai) ke: `docker.com`, `github.com`, `registry-1.docker.io`, `ghcr.io`, `registry.npmjs.org`, dan `esm.sh`. Jika kampus memakai proxy atau filter, minta admin jaringan membuka domain tersebut.

Sebelum mulai, tanyakan ke admin jaringan:
1. IP tetap untuk server (mis. `192.168.1.50`), gateway, dan DNS-nya.
2. Apakah komputer lab/mahasiswa berada di subnet yang boleh mengakses IP itu.

---

## 2. Pasang Ubuntu Server 24.04

1. Unduh ISO **Ubuntu Server 24.04 LTS** dari ubuntu.com, tulis ke flashdisk (Rufus/balenaEtcher), dan boot server dari flashdisk.
2. Pilih **Ubuntu Server** (bukan "minimized"). Ikuti wizard:
   - Bahasa: English (disarankan agar pesan error mudah dicari).
   - Jaringan: biarkan DHCP dulu (IP tetap diatur di langkah 3).
   - Disk: gunakan seluruh disk (boleh LVM).
   - Buat pengguna, mis. `admincbt`, dan nama server `cbt-server`.
   - **Centang "Install OpenSSH server".**
   - Jangan pilih paket snap tambahan.
3. Setelah selesai dan reboot, login lalu perbarui sistem:

```bash
sudo apt update && sudo apt full-upgrade -y
sudo reboot
```

---

## 3. Atur IP tetap

Cek nama antarmuka jaringan dan berkas netplan:

```bash
ip -br a
ls /etc/netplan
```

Edit berkas yang ada (namanya bisa `00-installer-config.yaml` atau `50-cloud-init.yaml`). Ganti `enp3s0` dan alamat sesuai jaringan Anda:

```bash
sudo nano /etc/netplan/50-cloud-init.yaml
```

```yaml
network:
  version: 2
  ethernets:
    enp3s0:
      dhcp4: false
      addresses: [192.168.1.50/24]
      routes:
        - to: default
          via: 192.168.1.1
      nameservers:
        addresses: [192.168.1.1, 8.8.8.8]
```

Terapkan dengan aman (otomatis kembali bila salah dalam 2 menit):

```bash
sudo netplan try
```

Cek internet dan DNS:

```bash
ping -c 2 8.8.8.8
curl -I https://github.com
curl -I https://esm.sh
```

Ketiganya harus berhasil sebelum lanjut. Jika `curl` gagal, bereskan proxy/firewall kampus dulu.

---

## 4. Salin paket ke server

Dari laptop Anda (Windows 10/11 sudah punya `scp`):

```bash
scp cbt-kampus-deploy.zip admincbt@192.168.1.50:~
```

Di server:

```bash
sudo apt install -y unzip
unzip cbt-kampus-deploy.zip
cd cbt-deploy
```

> **Jangan hapus folder `cbt-deploy` setelah instalasi.** Folder ini dipakai lagi untuk mengubah tampilan (logo, nama instansi) dan membangun ulang aplikasi.

Alternatif tanpa jaringan: salin zip lewat flashdisk.

---

## 5. Atur `config.env`

```bash
cp config.env.example config.env
nano config.env
```

Yang **wajib** Anda periksa:

| Pengaturan | Isi |
|---|---|
| `SERVER_IP` | IP tetap server, sama dengan langkah 3 |
| `TIMEZONE` | `Asia/Jakarta` (WIB), `Asia/Makassar` (WITA), `Asia/Jayapura` (WIT) |
| `ADMIN_EMAIL` | Email akun admin aplikasi (untuk login) |
| `ADMIN_PASSWORD` | Kosongkan agar dibuat acak, atau isi (minimal 8 karakter) |
| `ALLOWED_SUBNET` | `any` = semua jaringan kampus; atau batasi, mis. `192.168.0.0/16` |
| `AUTH_RATE_LIMIT_HEADER`, `AUTH_RATE_LIMIT_TOKEN` | Batas laju login per klien (lihat bagian *Uji login serentak*). Umumnya tidak perlu diubah |

Simpan: `Ctrl+O`, Enter, `Ctrl+X`.

> Jika Anda melewatkan langkah ini, `install.sh` akan membuat `config.env` otomatis dengan IP yang terdeteksi dan menanyakan konfirmasi.

---

## 6. Jalankan installer

```bash
sudo ./install.sh
```

Lamanya sekitar **10–25 menit** (unduhan image Docker paling lama). Tahapannya:

| Tahap | Yang dikerjakan |
|---|---|
| 1 | Pasang Docker, Nginx, firewall (ufw), sinkronisasi waktu (chrony), atur zona waktu |
| 2 | Unduh Supabase, buat semua kata sandi & kunci acak, kunci port ke localhost, atur batas laju login **per klien**, jalankan |
| 3 | Jalankan 16 berkas SQL aplikasi berurutan (aman diulang, berkas yang sudah jalan dilewati) |
| 4 | Pasang 4 Edge Function (`create-user`, `delete-users`, `import-students`, `reset-password`) |
| 5 | Bangun tampilan web (di dalam container Node, tidak perlu pasang Node) lalu pasang di Nginx |
| 6 | Atur Nginx (satu alamat, meneruskan IP asli klien) dan firewall |
| 7 | Buat akun admin aplikasi |
| 8 | Aktifkan backup harian pukul 02:00 |
| 9 | **Pemeriksaan otomatis**: halaman web, API, port tertutup, batas laju login per klien, IP klien terbaca di database, bucket gambar, **unggah dan buka gambar soal lewat Nginx**, login admin, fungsi database, Edge Function, dan uji impor 1 mahasiswa (dihapus lagi) |

Di akhir muncul ringkasan. **Catat dan simpan** isi `/opt/cbt/credentials.txt` (password admin, password Studio, kata sandi database) di tempat aman:

```bash
sudo cat /opt/cbt/credentials.txt
```

Jika ada tahap gagal, installer berhenti dengan pesan jelas. Perbaiki penyebabnya, lalu jalankan `sudo ./install.sh` lagi. Tahap yang sudah selesai aman diulang, dan rahasia tidak dibuat ulang. Log lengkap ada di `/var/log/cbt-install.log`.

---

## 7. Periksa dari komputer lain

1. Dari komputer lab atau laptop di jaringan kampus, buka **`http://192.168.1.50`**. Halaman login CBT tampil.
2. Login dengan email dan password admin dari `credentials.txt`.
3. Dashboard admin tampil tanpa pesan error merah.

### Membuka Supabase Studio (opsional, khusus admin)

Studio sengaja **tidak** dibuka ke jaringan. Dari laptop admin buat terowongan SSH:

```bash
ssh -L 8000:localhost:8000 admincbt@192.168.1.50
```

Biarkan jendela itu terbuka, lalu buka `http://localhost:8000` di browser. Masuk dengan user/password Studio dari `credentials.txt`. Studio dipakai untuk melihat tabel atau log, bukan untuk pekerjaan harian.

---

## 8. Penyiapan awal aplikasi (urutan yang disarankan)

Nama menu bisa sedikit berbeda dari tulisan di bawah.

1. **Data master** (Admin): fakultas, program studi, **tahun akademik (tandai yang aktif)**, mata kuliah.
2. **Dosen**: menu Daftar Dosen → *+ Tambah Dosen*. Password acak ditampilkan sekali; salin atau cetak.
3. **Kelas**: Kelas & Mahasiswa → buat kelas per mata kuliah, tugaskan dosen pengampu.
4. **Mahasiswa**: menu Impor Mahasiswa. Gunakan templat Excel (`template_mahasiswa.xlsx`, dapat diunduh dari aplikasi). Pilih kelas tujuan. Password acak muncul **sekali** di hasil impor → cetak **Kartu Peserta** atau unduh Excel-nya.
5. **Bank soal**: dosen mengisi soal manual atau impor dari templat Word/Excel.
6. **Jadwal ujian**: pilih bank soal, kelas, jadwal, durasi, token (opsional), dan pengaturan anti-curang.
7. **Uji coba**: buat 1 ujian kuis singkat dan coba dari akun mahasiswa percobaan di komputer lab sebelum hari-H.

### Ubah nama instansi & logo

Di folder `cbt-deploy`:

```bash
nano app/src/branding.js          # nama aplikasi, nama instansi, teks login
nano app/index.html               # judul tab browser (tag <title>)
# taruh berkas berikut (opsional):
#   app/public/logo.png        logo persegi, mis. 400x400, latar transparan
#                              (juga dipakai sebagai ikon tab browser)
#   app/public/login-bg.jpg    foto latar login, mis. 1920x1080
sudo ./scripts/05-frontend.sh     # bangun ulang & pasang (sekitar 1–2 menit)
```

---

## 9. Perawatan harian

Semua perintah di bawah dijalankan di server.

| Keperluan | Perintah |
|---|---|
| Lihat status (container, port, disk, RAM, jam, backup) | `sudo /opt/cbt/kit/scripts/status.sh` |
| Lihat log suatu layanan | `cd /opt/cbt/supabase && sudo docker compose logs -f --tail=100 auth` (ganti `auth` dengan `rest`, `functions`, `storage`, `db`, atau gerbang API: `kong` / `envoy` tergantung versi Supabase; lihat `docker compose ps`) |
| Mulai ulang semua layanan Supabase | `cd /opt/cbt/supabase && sudo docker compose restart` |
| Hentikan / jalankan | `sudo docker compose down` / `sudo docker compose up -d` (di folder yang sama) |
| Mulai ulang Nginx | `sudo systemctl restart nginx` |
| Ulang pemeriksaan | `sudo ./scripts/09-verify.sh` (dari folder `cbt-deploy`) |
| Lupa password admin | `sudo ./scripts/reset-admin-password.sh email@kampus.ac.id PasswordBaru123` |
| Reset password mahasiswa/dosen | Lewat aplikasi (tombol *Reset password*) oleh admin atau dosen pengampu |

Server otomatis hidup lagi setelah reboot atau listrik padam karena Docker dan Nginx aktif saat boot. Tunggu 2–3 menit hingga semua container siap.

### Backup

- **Otomatis harian 02:00** (tanpa menghentikan layanan): database (`db_*.dump`) dan berkas (`files_*.tgz`: gambar soal, konfigurasi, kunci) di `/opt/cbt/backups`, disimpan 14 hari.
- **Snapshot dingin** (menghentikan layanan ±1–2 menit) adalah cara pemulihan paling andal. Jalankan **di luar jam ujian**, terutama sebelum pembaruan besar dan sebelum semester baru:

```bash
sudo /opt/cbt/kit/scripts/snapshot.sh
```

- **Pulihkan dari snapshot**:

```bash
sudo /opt/cbt/kit/scripts/restore-snapshot.sh /opt/cbt/backups/snapshot_YYYY-MM-DD_HHMM.tgz
```

- **Wajib: salin backup ke komputer/disk lain.** Backup di server yang sama ikut hilang jika disk rusak. Contoh, dari komputer lain yang selalu hidup:

```bash
rsync -av admincbt@192.168.1.50:/opt/cbt/backups/ /data/backup-cbt/
```

  (Agar bisa dibaca tanpa sudo, salin dulu dengan `sudo` atau atur izin folder sesuai kebijakan Anda.)

- File `db_*.dump` adalah dump logis. Gunakannya untuk menyelamatkan data oleh orang yang paham PostgreSQL, **bukan** sebagai satu-satunya jalur pemulihan. Uji pemulihan snapshot sekali di server percobaan sebelum Anda mengandalkannya.

### Mengganti IP server

1. Ubah IP di netplan (langkah 3) dan `SERVER_IP` di `config.env`.
2. Jalankan berurutan dari folder `cbt-deploy`:

```bash
sudo ./scripts/02-supabase.sh
sudo ./scripts/05-frontend.sh
sudo ./scripts/09-verify.sh
```

Tips: bila memungkinkan minta nama DNS internal (mis. `cbt.kampus.local`) yang mengarah ke IP server; lalu isi `SERVER_IP` dengan nama itu. IP bisa berganti nanti tanpa mengubah alamat yang dibagikan ke mahasiswa.

### Memperbarui aplikasi atau Supabase

- **Aplikasi (kode baru)**: timpakan pembaruan ke folder `cbt-deploy`, lalu jalankan `03-sql.sh`, `04-functions.sh` (bila ada Edge Function baru), `05-frontend.sh`, dan `09-verify.sh` **dari folder `cbt-deploy`**. Prosedur lengkap ada di **bagian 24**. Nama berkas SQL baru ditambahkan ke daftar `FILES` di `scripts/03-sql.sh` (pembaruan sudah melakukannya).
- **Supabase (image Docker)**: jangan memperbarui mendadak. Buat snapshot dulu, baca catatan rilis Supabase, lalu `cd /opt/cbt/supabase && sudo docker compose pull && sudo docker compose up -d`, kemudian jalankan `09-verify.sh`. Versi berkas Docker yang dipakai tercatat di `/opt/cbt/state/supabase-commit.txt`.

### Memantau IP peserta saat ujian

Halaman **Monitoring Ujian → Pantau** (admin, dosen, proktor) menampilkan kolom **IP** untuk tiap peserta:

- IP dicatat saat peserta memulai ujian dan diperbarui tiap 15 detik (detak jantung). Sumbernya header `X-Client-IP` yang diisi Nginx, sehingga tidak bisa dipalsukan oleh peserta.
- Label merah **berubah n×** muncul bila IP peserta berganti selama ujian (misalnya pindah komputer atau jaringan). Arahkan kursor ke IP untuk melihat riwayatnya.
- Label merah **sama dgn n peserta lain** muncul bila peserta lain yang masih aktif memakai IP yang sama.
- **Peserta juga melihat IP perangkatnya sendiri**: di beranda (baris di bawah sapaan) dan di header layar ujian (diperbarui tiap 15 detik). Ini membantu proktor mencocokkan komputer dengan nomor IP di tabel pantau, dan membuat pencatatan transparan bagi peserta.
- Kotak **Cari NIM / nama / IP** membantu proktor menemukan peserta dari nomor IP komputer, dan tombol **Unduh Excel (status & IP)** menyimpan rekap untuk arsip.

Hal yang perlu dipahami:

- Penanda ini adalah **petunjuk, bukan bukti**. Jaringan yang memakai NAT atau proxy (mis. wifi kampus tertentu) dapat membuat banyak peserta tampak satu IP. Pemantauan paling akurat bila komputer lab memiliki IP sendiri-sendiri.
- IP yang tampil adalah IP yang dilihat server. Jika ada perangkat jaringan (router/NAT) di depan server yang mengganti IP asal, yang tercatat adalah IP perangkat itu.
- Untuk transparansi, beri tahu peserta bahwa alamat IP dicatat selama ujian (sudah tertulis di panduan pengguna).
- Pada mode **Hanya catat**, pencatatan IP tidak mengunci atau menghukum peserta; keputusan ada pada pengawas. Pada mode **Ketat** (bawaan untuk ujian baru), sistem menolak IP kembar dan perpindahan IP sampai pengawas melakukan reset. Lihat **bagian 19.3 dan 20**.

**Memasang fitur ini pada instalasi yang sudah berjalan** (dari folder `cbt-deploy` yang baru):

```bash
sudo ./scripts/03-sql.sh          # menjalankan cbt_kampus_ip_peserta.sql dan cbt_kampus_ip_tampil.sql (yang lama dilewati)
sudo ./scripts/05-frontend.sh     # membangun ulang tampilan web
sudo ./scripts/06-nginx.sh        # memastikan header X-Client-IP aktif di Nginx
sudo ./scripts/09-verify.sh       # harus lulus, termasuk "IP klien terbaca di database"
```

Instalasi baru otomatis menyertakan fitur ini. Pemantauan IP kini dilengkapi kontrol per ujian dan menu reset (bagian 19–20).

### Uji login serentak (wajib sebelum ujian pertama)

Semua mahasiswa mengakses server lewat Nginx dan Kong. Tanpa pengaturan khusus, Supabase Auth menganggap mereka **satu IP**, dan menurut dokumentasi Supabase endpoint login dibatasi sekitar 150 permintaan per 5 menit per IP dengan lonjakan maksimal 30. Satu kelas yang login bersamaan bisa terkena error 429. Karena itu paket ini mengatur dua hal:

1. Nginx mengirim IP asli klien lewat header `X-Client-IP` (diganti oleh Nginx, jadi tidak bisa dipalsukan klien).
2. Auth memakai header itu sebagai kunci batas (`GOTRUE_RATE_LIMIT_HEADER`), sehingga tiap komputer punya jatahnya sendiri. Batas per klien juga dinaikkan (`GOTRUE_RATE_LIMIT_TOKEN_REFRESH`).

Pengaturan itu ditulis ke `docker-compose.override.yml` oleh `02-supabase.sh`. Buktikan bahwa ia bekerja di server Anda:

```bash
sudo /opt/cbt/kit/scripts/loadtest-login.sh 200          # 200 login serentak, tiap "mahasiswa" IP berbeda
sudo /opt/cbt/kit/scripts/loadtest-login.sh 200 shared   # pembanding: semua dianggap satu IP (hanya informasi)
```

- Hasil `perclient` harus **LULUS** (semua HTTP 200). Skrip juga melaporkan waktu respons median, p95, dan maksimum. Bila p95 melebihi 5 detik, CPU server kewalahan saat login serentak, jadi pertimbangkan CPU lebih banyak atau masuk bertahap per kelompok.
- Mode `shared` biasanya menghasilkan banyak 429. Itu normal dan menunjukkan mengapa batas dihitung per klien.
- Skrip membuat satu akun uji `zzloadtest@mhs.cbt.local` dan menghapusnya otomatis. **Jangan jalankan saat ujian berlangsung.**
- Bila `perclient` masih ada 429, jalankan `sudo ./scripts/09-verify.sh` dan baca petunjuk yang ditampilkan skrip. Nama variabel Auth bisa berubah antar versi Supabase, dan variabel yang tidak dikenali diabaikan secara diam-diam. Uji inilah yang menangkap kasus itu.

### Uji beban ujian penuh (contoh: 200 peserta)

`loadtest-login.sh` hanya menguji login. Uji ini menyimulasikan **ujian yang sebenarnya**: 200 peserta login, melihat daftar ujian, memulai ujian, menjawab soal (semua tipe), mengirim detak jantung tiap 15 detik, lalu mengumpulkan. Pembebanannya memakai **k6** yang berjalan di Docker (otomatis diunduh).

**Persiapan satu kali (di aplikasi, sebagai dosen atau admin):**

1. Buat **kelas khusus uji**, mis. *ZZ Uji Beban*, tanpa mahasiswa.
2. Buat **bank soal** berisi 20–40 soal campuran (PG, PG kompleks, Benar/Salah, Menjodohkan, Isian, Esai). Cara tercepat: impor dari templat Excel.
3. **Jadwalkan ujian** dengan judul mengandung kata **`UJI BEBAN`**, mis. *UJI BEBAN 200*:
   - Kelas peserta: kelas uji tadi.
   - Mulai: waktu yang **sudah lewat** (mis. 10 menit lalu). Ditutup: minimal 1 jam ke depan.
   - Durasi: minimal 30 menit. Status: **AKTIF**. Token boleh diisi atau dikosongkan.

Judul wajib memuat "UJI BEBAN" sebagai pengaman, agar skrip tidak menyentuh ujian asli.

**Menjalankan uji:**

```bash
sudo /opt/cbt/kit/scripts/loadtest-exam.sh "UJI BEBAN 200"
```

Bawaannya: 200 peserta, login tersebar 60 detik, mengerjakan 5 menit, menjawab sekitar tiap 20 detik. Variasi:

```bash
# beban lebih berat: 10 menit, login tersebar 30 detik, jawab tiap ~5 detik
sudo /opt/cbt/kit/scripts/loadtest-exam.sh "UJI BEBAN 200" 200 10 30 5
# uji skala lebih besar
sudo /opt/cbt/kit/scripts/loadtest-exam.sh "UJI BEBAN 200" 400
```

Skrip meminta Anda mengetik **YA**, lalu membuat akun `zzlt0001…@mhs.cbt.local`, memasukkannya ke kelas uji, menjalankan k6, dan **menghapus semua akun uji beserta datanya** di akhir (juga bila uji dihentikan di tengah jalan). Selama uji, buka **Monitoring Ujian** untuk melihat peserta uji bermunculan dengan IP `10.99.x.x`; ini sekaligus menguji tampilan monitor pada beban nyata.

**Membaca hasil.** Baris yang paling penting (k6 menampilkan median/p90/p95 tiap tahap):

| Tahap | Batas lulus (p95) | Keterangan |
|---|---|---|
| `t_login` | < 3 detik | Login memakai CPU (hashing password); lonjakan wajar saat banyak peserta masuk bersamaan |
| `t_start_exam` | < 3 detik | Menyusun soal dan acakan per peserta |
| `t_save_answer` | < 1 detik | Paling sering dipanggil; indikator utama kesehatan sistem |
| `t_heartbeat` | < 1 detik | Dipanggil tiap 15 detik per peserta |
| `t_submit` | < 5 detik | Penilaian otomatis saat dikumpulkan |
| `rate_limited_429` | harus 0 | Jika ada, batas laju login belum dihitung per klien |
| `http_req_failed` | < 1% | Permintaan yang gagal |

Di akhir tampil **LULUS** atau **GAGAL**, jumlah peserta per status, jumlah jawaban tersimpan, serta **puncak CPU per container** dan CPU server.

**Jika gagal, periksa berurutan:**

1. **Ada 429**: jalankan `09-verify.sh` dan `loadtest-login.sh 200`. Pengaturan `GOTRUE_RATE_LIMIT_HEADER` belum aktif.
2. **p95 tinggi dan CPU server/`supabase-db` tinggi (mendekati 100%)**: server kekurangan CPU. Tambah core, atau kurangi beban per menit (login bertahap per kelompok, atau kecilkan jumlah peserta per sesi).
3. **p95 tinggi tetapi CPU rendah**: kemungkinan antrean koneksi database. Periksa `docker compose logs --tail=100 rest db` untuk pesan koneksi/timeout, lalu hubungi saya dengan lognya untuk disetel.
4. **Container restart atau RAM habis**: cek `free -h` dan `status.sh`; tambah RAM (disarankan ≥ 8 GB).
5. **Disk penuh atau lambat**: pakai SSD; cek `df -h`.

**Batasan uji ini (penting):**

- k6 berjalan **di server yang sama**, sehingga ikut memakai CPU. Hasilnya cenderung **lebih pesimis** daripada ujian nyata. Jika Anda punya komputer lain di jaringan, jalankan uji dari sana (butuh penyesuaian; lihat saya).
- Uji menembak API langsung (Kong, `127.0.0.1:8000`) dengan header IP berbeda per peserta. Ia **tidak** mencakup beban Nginx dan pengunduhan berkas web (ringan), maupun perilaku browser sebenarnya (render, layar penuh).
- Jawaban acak dan jeda yang dimodelkan hanya aproksimasi. Mahasiswa nyata bisa lebih bursty (mis. semua menekan *Kumpulkan* di menit terakhir). Uji juga skenario itu dengan `loadtest-exam.sh ... 200 5 5 3` (login cepat, jawab sering).
- Tetap lakukan **uji coba nyata** dengan puluhan peserta sungguhan di lab sebelum ujian besar.

---

## 10. Daftar periksa hari ujian

- [ ] Listrik server di UPS; jaringan lab stabil.
- [ ] `sudo /opt/cbt/kit/scripts/status.sh`: semua container *healthy*, disk bebas >20%, jam server benar.
- [ ] `sudo ./scripts/09-verify.sh`: semua lulus.
- [ ] Snapshot dingin atau backup terbaru sudah disalin ke komputer lain.
- [ ] Login mahasiswa percobaan dari beberapa komputer lab (browser Chrome/Edge versi terbaru).
- [ ] Jadwal, durasi, token ujian, dan kelas peserta sudah dicek ulang.
- [ ] Proktor tahu cara membuka menu **Monitoring Ujian**, membuka kunci peserta yang terkunci, dan memakai **Reset Perangkat & IP** untuk peserta yang pindah komputer (bagian 20).
- [ ] **Kontrol IP & perangkat** pada ujian dipilih sesuai jaringan (Ketat bila tiap komputer ber-IP sendiri; Hanya catat bila ada NAT). Angka "IP: …" di layar peserta sudah dicek berbeda tiap komputer.
- [ ] Kop surat, kota, dan penanda tangan bawaan untuk **Berita Acara** sudah diisi admin (bagian 22).
- [ ] `loadtest-login.sh` dan `loadtest-exam.sh` dengan jumlah peserta terbesar Anda: **LULUS** dan p95 wajar.
- [ ] Untuk ujian besar: lakukan **uji beban nyata** dari lab asli beberapa hari sebelumnya (login, kerjakan soal, kumpulkan) dengan jumlah peserta terbesar yang direncanakan. Setiap peserta mengirim simpan jawaban sekitar tiap 1,5 detik dan *heartbeat* berkala.

---

## 11. Pemecahan masalah

| Gejala | Penyebab umum | Solusi |
|---|---|---|
| Installer berhenti di tahap 1 pada `curl https://get.docker.com` | Internet/proxy diblokir | Buka akses ke `docker.com`, lalu jalankan ulang `install.sh` |
| `docker compose pull` sangat lambat / "rate limit" | Docker Hub membatasi unduhan | Tunggu 1–6 jam, atau `sudo docker login` dengan akun gratis |
| Tahap 2: "Compose terlalu lama" | Docker lama terpasang | `sudo apt remove docker.io docker-compose`, jalankan ulang |
| Tahap 3: SQL gagal | Pesan error ditampilkan di layar | Perbaiki lalu `sudo ./scripts/03-sql.sh` (berkas yang sudah berhasil dilewati) |
| Tahap 4: peringatan layanan *functions* tidak ada | Struktur docker Supabase versi baru berubah | Kirim `/var/log/cbt-install.log` dan isi `docker compose config --services` untuk dianalisis |
| Verifikasi: "port terbuka ke jaringan" | Override port tidak diterapkan | `sudo ss -ltnp \| grep -E ':(8000\|5432\|6543)'`, lalu jalankan ulang `02-supabase.sh` |
| Halaman web putih / "konfigurasi belum terisi" | Frontend dibangun tanpa kunci | `sudo ./scripts/05-frontend.sh` |
| Browser komputer lain: "Failed to fetch" | IP berbeda dari `SERVER_IP`, atau firewall | Pastikan alamat yang dibuka sama dengan `SERVER_IP`; periksa `ALLOWED_SUBNET`; `curl http://IP/auth/v1/health` |
| Banyak mahasiswa gagal login bersamaan, error 429 / "too many requests" | Batas laju login Auth dihitung satu IP | Jalankan `09-verify.sh` dan `loadtest-login.sh 200`; pastikan `docker-compose.override.yml` memuat `GOTRUE_RATE_LIMIT_HEADER`; naikkan `AUTH_RATE_LIMIT_TOKEN` di `config.env` lalu jalankan ulang `02-supabase.sh` |
| Kolom IP di Monitoring kosong (—) | Header `X-Client-IP` tidak sampai ke database | Jalankan `09-verify.sh` (cek *IP klien terbaca*), pastikan `nginx/cbt.conf` memuat `X-Client-IP` dan SQL `cbt_kampus_ip_peserta` sudah dijalankan (`03-sql.sh`) |
| Mahasiswa tidak bisa memulai ujian | Berkas lama tanpa perbaikan `uuid` | Pastikan `app/src/uuid.js` ada dan `ExamRunner.jsx` memakai `uuid()`, lalu jalankan `05-frontend.sh` |
| Gambar soal tidak tampil | `SUPABASE_PUBLIC_URL` salah; atau gambar tidak terbaca saat impor | Cek `/opt/cbt/supabase/.env`; jalankan `02-supabase.sh` lalu `05-frontend.sh`. Untuk gambar dari impor Word/Excel lihat bagian 17.6 |
| Impor mahasiswa / tambah dosen error | Edge Function gagal dimuat | `docker compose logs --tail=100 functions`; pastikan server bisa `curl https://esm.sh` |
| Container sering restart, RAM habis | RAM kurang | Tambah RAM (≥8 GB) atau tambah swap; cek `free -h` |
| Waktu ujian terasa salah | Jam server salah | `timedatectl`; pastikan zona waktu benar dan `System clock synchronized: yes` |
| Tombol "salin password" tidak bekerja | Browser membatasi clipboard di HTTP | Normal; salin manual atau cetak kartu peserta |

Jika Anda minta bantuan, sertakan: `/var/log/cbt-install.log`, hasil `status.sh`, dan `docker compose logs --tail=100 <layanan>`.

---

## 12. Keamanan

- Alamat memakai **HTTP**. Password terkirim tanpa enkripsi di dalam LAN kampus. Ini wajar untuk jaringan tertutup, tetapi jangan membuka server ini ke internet. Jika kelak perlu HTTPS, buat sertifikat dari CA internal kampus (bukan Let's Encrypt, karena tidak ada domain publik).
- `credentials.txt`, `/opt/cbt/supabase/.env`, dan backup berisi kunci rahasia. Izinnya sudah dibatasi (root). Jangan dikirim lewat chat/email dan jangan diunggah ke GitHub.
- Kunci `service_role` **tidak pernah** masuk ke tampilan web. Yang tertanam di web hanya `anon key`, yang memang publik.
- Pendaftaran akun bebas dimatikan (`DISABLE_SIGNUP=true`). Akun hanya dibuat oleh admin lewat aplikasi.
- Port 8000, 5432, 6543 dan lainnya hanya di `127.0.0.1`. Docker mengabaikan `ufw`, karena itu penguncian dilakukan lewat `docker-compose.override.yml`, bukan lewat `ufw`.
- Batasi SSH ke subnet admin bila memungkinkan, dan gunakan kunci SSH alih-alih password.
- Akun mahasiswa dikunci ke satu perangkat aktif, dan ujian terikat ke IP awal (mode Ketat). Pembatasan login dijalankan oleh aplikasi; ikatan sesi dan IP pada ujian ditegakkan di server. Deteksi Developer Tools bersifat penghalang, bukan pengunci (bagian 19).
- Biarkan pembaruan keamanan otomatis Ubuntu (`unattended-upgrades`) menyala. Reboot terjadwal di luar jam ujian.

---

## 13. Hapus / mulai dari nol

**Reset total (menghapus semua data ujian dan akun!)**:

```bash
cd /opt/cbt/supabase && sudo docker compose down -v
sudo rm -rf /opt/cbt /var/www/cbt
sudo rm -f /etc/nginx/sites-enabled/cbt /etc/cron.d/cbt-backup
cd ~/cbt-deploy && sudo ./install.sh
```

---

## 14. Catatan dan batasan

### Keterbatasan Supabase self-hosted yang perlu diketahui

- **Tidak ada kuota cloud** (batas ukuran database, penyimpanan, jumlah pengguna); batasnya hanya perangkat keras server Anda. Kapasitas ujian serentak belum terukur: lakukan uji beban nyata.
- **Batas laju login per IP** (dibahas di atas) ditangani lewat header `X-Client-IP` dan dibuktikan dengan `loadtest-login.sh`.
- **Satu server = satu titik gagal.** Tidak ada replikasi, failover, atau pemulihan ke titik waktu tertentu. Andalkan UPS, snapshot, dan backup yang disalin keluar server.
- **Pembaruan dan tambalan keamanan adalah tugas Anda** (Docker image, Ubuntu).
- **Edge Function** harus disalin manual ke server dan butuh internet (`esm.sh`) saat container dimulai.
- **Studio self-hosted** lebih terbatas daripada dashboard cloud; sebagian pengaturan (SMTP, opsi Auth) lewat berkas `.env` atau `docker-compose.override.yml`.
- **Tanpa SMTP**, reset password lewat email tidak tersedia; reset dilakukan admin atau dosen dari aplikasi.

### Catatan lain

- Paket ini disusun dengan membaca seluruh kode proyek `cbt-kampus-tahap16`. Bagian yang bisa saya uji di lingkungan saya sudah diuji (perbaikan `uuid`, pembuatan kunci JWT, pembaca/penulis `.env`, pembangkit konfigurasi port, sintaks semua skrip). **Instalasi penuh di server Ubuntu nyata belum bisa saya jalankan** karena lingkungan saya tidak punya Docker dan internet. Karena itu tahap 9 (pemeriksaan otomatis) sengaja dibuat teliti: ia membuktikan sistem benar-benar berfungsi di server Anda.
- Struktur berkas Docker Supabase dapat berubah antar versi. Skrip membaca konfigurasi secara dinamis, mencatat versi yang dipakai, dan berhenti dengan pesan jelas bila ada yang tidak cocok.
- Setelah paket awal, aplikasi ditambah fitur-fitur di Bagian B (gambar soal, deteksi DevTools, keamanan perangkat & IP, reset perangkat/IP, berita acara). Perubahan kodenya telah diuji pada tahap pembangunan aplikasi dan pembacaan template, tetapi **belum diuji di server dan browser nyata**; jalankan **uji terima di bagian 26** sebelum ujian resmi.

---
---

# BAGIAN B: PANDUAN PENGGUNAAN APLIKASI

Bagian ini menjelaskan cara memakai aplikasi, termasuk fitur-fitur yang ditambahkan setelah paket instalasi awal: **gambar pada soal**, **deteksi Developer Tools**, **keamanan perangkat & IP**, **menu Reset Perangkat & IP**, serta **Berita Acara Ujian** dan **Berita Acara Hasil Ujian** dengan kop surat yang dapat diatur.

> Nama menu dan tombol bisa sedikit berbeda dari tulisan di sini. Fitur-fitur baru memakai nama persis seperti di aplikasi.

---

## 15. Peran dan menu

Ada empat peran. Menu yang tampil mengikuti peran akun.

| Menu | Grup | Admin | Dosen | Proktor |
|---|---|:-:|:-:|:-:|
| Dashboard Utama | Menu Utama | ✔ | ✔ | ✔ |
| Fakultas, Program Studi, Tahun Akademik, Mata Kuliah, Kelas | Data Master | ✔ | | |
| Kelas & Mahasiswa, Daftar Dosen, Daftar Mahasiswa, Pengguna & Peran | Data Master | ✔ | | |
| Kelas Saya | Data Master | | ✔ | |
| Impor Mahasiswa | Data Master | ✔ | ✔ | |
| Bank Soal | Manajemen Soal | ✔ | ✔ | |
| Manajemen Ujian | Pelaksanaan & Evaluasi | ✔ | ✔ | |
| Monitoring Ujian | Pelaksanaan & Evaluasi | ✔ | ✔ | ✔ |
| Laporan Hasil Ujian | Pelaksanaan & Evaluasi | ✔ | ✔ | ✔ |
| Nilai Jawaban (penilaian esai) | Pelaksanaan & Evaluasi | ✔ | ✔ | |
| Analisis Butir Soal | Pelaksanaan & Evaluasi | ✔ | ✔ | |
| Cetak Kartu Peserta | Pelaksanaan & Evaluasi | ✔ | ✔ | |
| **Berita Acara Ujian** (baru) | Pelaksanaan & Evaluasi | ✔ | ✔ | ✔ |
| **Berita Acara Hasil Ujian** (baru) | Pelaksanaan & Evaluasi | ✔ | ✔ | ✔ |
| **Reset Perangkat & IP** (baru) | Pelaksanaan & Evaluasi | ✔ | ✔ | ✔ |

- **Admin**: mengelola data master, akun, dan pengaturan sistem (kop surat, kunci perangkat).
- **Dosen**: mengelola kelas, bank soal, ujian, dan penilaian.
- **Proktor/pengawas**: memantau ujian, membuka kunci peserta, mereset perangkat/IP, dan mencetak berita acara.
- **Mahasiswa**: hanya melihat daftar ujian dan mengerjakannya.

---

## 16. Alur ujian dari awal sampai arsip

| Tahap | Kegiatan | Menu |
|---|---|---|
| 1. Persiapan | Data master, kelas, mahasiswa, dosen (lihat langkah 8) | Data Master |
| 2. Soal | Isi bank soal manual atau impor Word/Excel (boleh bergambar) | Bank Soal |
| 3. Jadwal | Pilih bank soal, kelas, jadwal, durasi, token, dan pengamanan | Manajemen Ujian |
| 4. Kartu | Cetak kartu peserta berisi akun mahasiswa | Cetak Kartu Peserta |
| 5. Uji coba | Satu ujian singkat dari komputer lab | Manajemen Ujian |
| 6. Hari-H | Pantau peserta, buka kunci, reset perangkat/IP bila perlu | Monitoring Ujian, Reset Perangkat & IP |
| 7. Selesai | Ujian ditutup; nilai otomatis keluar, esai dinilai manual | Nilai Jawaban |
| 8. Laporan | Rekap nilai dan analisis soal | Laporan Hasil Ujian, Analisis Butir Soal |
| 9. Arsip | Cetak berita acara pelaksanaan dan berita acara hasil | Berita Acara Ujian, Berita Acara Hasil Ujian |

---

## 17. Bank soal dan impor soal

### 17.1 Tipe soal

| Tipe | Isi `tipe` | Kunci |
|---|---|---|
| Pilihan ganda | `PG` | Satu huruf, mis. `B` |
| Pilihan ganda kompleks | `PGK` | Beberapa huruf dipisah koma, mis. `A,C,E` |
| Benar/Salah | `BENAR_SALAH` | `BENAR` atau `SALAH` |
| Menjodohkan | `MENJODOHKAN` | Dari pasangan "kiri \| kanan" |
| Isian singkat | `ISIAN` | Jawaban diterima; beberapa jawaban dipisah `;` |
| Esai | `ESAI` | Tidak ada, dinilai manual |

### 17.2 Template Excel

Unduh **template_soal.xlsx** dari halaman Bank Soal. Baris kuning adalah **contoh**; hapus sebelum mengunggah. Yang dibaca adalah **nama kolom** di baris pertama, jadi urutan kolom boleh berbeda.

| Kolom | Isi |
|---|---|
| `tipe`, `soal` | Wajib |
| `gambar` | Gambar untuk soal (semua tipe) |
| `opsi_a` … `opsi_e` | Pilihan jawaban (PG/PGK minimal 2). Menjodohkan: `kiri \| kanan` |
| `gambar_a` … `gambar_e` | Gambar untuk opsi A sampai E (**hanya PG dan PGK**) |
| `kunci`, `bobot`, `kesulitan`, `pembahasan` | Bobot bawaan 1; kesulitan 1 mudah, 2 sedang, 3 sulit |

**Cara memasukkan gambar di Excel**

1. Klik sel di kolom `gambar` (atau `gambar_a` dst.) pada baris soal tersebut.
2. **Insert / Sisipkan → Pictures / Gambar → This Device**, pilih berkas.
3. **Pilih "Place over Cells" / "Letakkan di atas sel".** Jangan pilih *Place in Cell* karena tidak dapat dibaca sistem (sistem akan memberi peringatan bila mendeteksinya).
4. Letakkan **sudut kiri atas gambar di dalam sel** yang dituju, dan perbesar tinggi baris agar gambar terlihat.
5. Satu gambar per sel. Alternatif: isi sel kolom gambar dengan alamat gambar (`https://…`).

> Jangan menyalin-tempel baris soal beserta gambarnya di dalam Excel; gambar tidak ikut tergeser. Sisipkan gambar setelah seluruh baris selesai diurutkan.

### 17.3 Template Word

Unduh **template_soal.docx**. Setiap soal ditulis dengan kata kunci di awal baris:

```
TIPE: PG
SOAL: Perhatikan gambar berikut. Panjang sisi miringnya adalah ...
[sisipkan gambar di baris ini]
A. 4 cm
B. 5 cm
C. 6 cm
KUNCI: B
BOBOT: 1
KESULITAN: 2
PEMBAHASAN: Teorema Pythagoras.
---
```

- Gambar **di baris SOAL atau tepat di bawahnya (sebelum opsi A)** menjadi gambar soal.
- Gambar **pada baris opsi** (`A. ` lalu gambar) menjadi gambar opsi. Opsi boleh hanya berisi gambar.
- Gambar pada `PEMBAHASAN` tidak dipakai.
- Pemisah `---` boleh dihilangkan; soal baru otomatis dimulai setiap ada baris `TIPE:`.
- Gunakan gambar **In Line with Text** (sebaris dengan teks), bukan gambar mengambang.

### 17.4 Pratinjau impor

Setelah memilih berkas, tampil pratinjau sebelum disimpan:

- Kolom **Gambar** menampilkan gambar kecil yang terbaca (soal dan opsi A–E). Jika kosong padahal Anda memasukkan gambar, periksa letak gambar (lihat 17.6).
- **OK** hijau = siap disimpan. Pesan merah = baris bermasalah, tidak ikut disimpan.
- Pesan oranye = peringatan (mis. lebih dari satu gambar pada soal; hanya yang pertama dipakai).
- Gambar baru **diunggah ke penyimpanan setelah Anda menekan simpan**, bukan saat pratinjau.

### 17.5 Gambar di editor soal

Di editor soal tersedia unggah gambar untuk **soal** dan untuk **setiap opsi** (PG/PGK). Gambar besar diperkecil otomatis di browser, jadi batas 2 MB tidak lagi menjadi masalah.

### 17.6 Batasan dan bila gambar tidak muncul

| Hal | Keterangan |
|---|---|
| Format | PNG, JPG, GIF, WEBP. EMF/WMF ditolak dengan pesan jelas; tempel ulang sebagai PNG/JPG |
| Ukuran | Diperkecil otomatis (sisi terpanjang 1600 px). GIF di atas 2 MB ditolak |
| Jumlah | Satu gambar per soal dan per opsi |
| Tipe soal | Gambar opsi hanya untuk PG/PGK |

Bila gambar tidak muncul:

1. Excel: pastikan memakai **Place over Cells**, dan sudut kiri atas gambar ada di sel kolom gambar pada baris yang benar.
2. Word: pastikan gambar **In Line with Text** dan ditaruh tepat di bawah `SOAL` atau pada baris opsi.
3. Kolom **Gambar** di pratinjau kosong → posisi gambar salah. Pesan "gambar tidak dapat dimuat" di daftar soal → masalah penyimpanan/Nginx, jalankan `sudo ./scripts/09-verify.sh` dan lihat pemeriksaan *gambar soal dapat diunggah & dibuka lewat Nginx*.
4. Gambar lama yang gagal diimpor sebelum pembaruan ini tidak pernah tersimpan; impor ulang dari berkas aslinya.

---

## 18. Menjadwalkan ujian dan pengaturannya

Menu **Manajemen Ujian → + Jadwalkan Ujian**.

| Pengaturan | Fungsi | Saran |
|---|---|---|
| Durasi, Maks. percobaan, Nilai lulus (KKM) | Lama pengerjaan, jumlah kesempatan, batas tuntas | Sesuai aturan mata kuliah |
| Token ujian | Kode yang diketik peserta untuk mulai | Bagikan di ruang ujian saat mulai |
| Acak urutan soal / opsi | Mengurangi contek | Aktif |
| Tampilkan nilai ke mahasiswa | Nilai tampil setelah selesai | Nonaktif bila ada esai |
| Wajib layar penuh | Keluar layar penuh dicatat sebagai pelanggaran | Aktif |
| Blokir salin/tempel & klik kanan | Percobaan dicatat sebagai pelanggaran | Aktif |
| Kunci otomatis setelah N pelanggaran | Ujian peserta terkunci setelah N pelanggaran; 0 = tidak dikunci | 3 |
| **Kontrol IP & perangkat** (baru) | Lihat bagian 19.3 | **Ketat** untuk lab ber-IP sendiri-sendiri |

Status **DRAFT** belum terlihat mahasiswa; **AKTIF** terlihat sesuai jadwal; **SELESAI** menutup ujian.

---

## 19. Pengamanan ujian

### 19.1 Lapisan yang berlaku

| Lapisan | Cara kerja | Akibat |
|---|---|---|
| Layar penuh | Keluar layar penuh terdeteksi | Pelanggaran |
| Pindah tab/jendela | Tab atau jendela kehilangan fokus | Pelanggaran |
| Salin/tempel & klik kanan | Diblokir | Pelanggaran |
| **Developer Tools** (baru) | Tombol F12, Ctrl+Shift+I/J/C/K, Ctrl+U diblokir; DevTools yang terbuka terdeteksi | Pelanggaran `DEVTOOLS` |
| Satu sesi per ujian | Ujian yang sama tidak bisa berjalan di dua tab/perangkat | Tab kedua dihentikan |
| **Satu perangkat per akun** (baru) | Akun mahasiswa hanya aktif di satu perangkat | Login kedua ditolak |
| **Ikatan IP & IP kembar** (baru) | Ujian terikat ke IP awal; satu IP tidak boleh dipakai dua peserta aktif | Ujian dihentikan di perangkat itu sampai di-reset pengawas |

Pelanggaran dicatat per peserta dan tampil di **Monitoring Ujian**. Bila jumlahnya mencapai batas "Kunci otomatis", ujian terkunci dan perlu dibuka proktor.

### 19.2 Developer Tools: apa yang bisa dan tidak bisa

Deteksi bekerja dengan tiga sinyal (ukuran jendela, konsol, dan jeda `debugger`) dan baru melapor bila terdeteksi **dua kali berturut-turut** untuk mengurangi salah deteksi. Perangkat ponsel dilewati.

Yang perlu dipahami:

- Ini **penghalang dan pencatat**, bukan pengunci. Peserta yang ahli tetap dapat mengakalinya.
- Deteksi bisa keliru pada zoom browser atau layar tertentu. Uji dulu di komputer lab Anda (zoom 100%, 125%, 150%).
- Untuk mematikan: ubah `DEVTOOLS_ENABLED` menjadi `false` di `app/src/devtoolsGuard.js`, lalu `sudo ./scripts/05-frontend.sh`.
- **Pencegahan yang benar-benar kuat** hanya lewat komputer peserta: **Safe Exam Browser**, atau kebijakan browser di komputer lab (Chrome/Edge: `DeveloperToolsAvailability = 2` lewat GPO/policy). Kunci jawaban sendiri tidak pernah dikirim ke browser, sehingga membuka DevTools tidak membuka kunci.

### 19.3 Kontrol IP & perangkat per ujian

| Mode | Perilaku |
|---|---|
| **Ketat** (bawaan) | Ujian terikat ke IP pertama peserta. IP berubah → ditolak. IP yang sama dipakai peserta lain yang sedang aktif → ditolak. Pindah IP/perangkat hanya lewat reset pengawas |
| **Hanya catat** | Tidak menolak. IP dicatat dan ditandai di pemantauan (berubah n×, sama dengan n peserta lain) |
| **Nonaktif** | Tidak ada pemeriksaan IP |

Aturan tambahan mode Ketat:

- Peserta yang menutup browser lalu membukanya lagi dari **IP yang sama** bisa melanjutkan sendiri (setelah ±45 detik). Dari IP lain harus di-reset.
- Peserta lain yang sudah tidak mengirim detak jantung lebih dari 90 detik tidak lagi dianggap memakai IP itu.
- Jika server **tidak dapat membaca IP** klien, pemeriksaan dilewati (tidak ada peserta yang terkunci karena salah konfigurasi).

**Peringatan NAT.** Mode Ketat hanya cocok bila tiap komputer terlihat server dengan IP sendiri. Bila peserta lewat router/hotspot yang melakukan NAT, semua tampak satu IP dan peserta sah akan ditolak. Cek angka **"IP: …"** di layar peserta sebelum hari ujian, dan gunakan **Hanya catat** bila jaringan Anda ber-NAT.

### 19.4 Satu akun, satu perangkat

- Setelah login, perangkat mahasiswa memegang "kunci" yang diperbarui tiap 30 detik.
- Login dari perangkat lain ditolak: *"Akun sedang dipakai di perangkat lain"*.
- Kunci lepas saat mahasiswa menekan **Keluar**, atau otomatis setelah **2 menit** tanpa aktivitas (browser ditutup, komputer mati).
- Bila kunci di-reset pengawas, perangkat lama dihentikan: *"Sesi perangkat ini dihentikan"*.
- Berlaku untuk **mahasiswa**; dosen, proktor, dan admin boleh login di beberapa perangkat.
- Pembatasan login ini dijalankan oleh aplikasi sehingga bukan penguncian mutlak. Yang ditegakkan ketat di server adalah ikatan sesi dan IP pada ujian.
- Admin dapat mematikannya atau mengubah batas 2 menit di menu **Reset Perangkat & IP**.

---

## 20. Monitoring dan Reset Perangkat & IP

### 20.1 Monitoring Ujian

Tabel peserta menampilkan IP, status, progres, jumlah pelanggaran, dan waktu aktif terakhir; diperbarui tiap 10 detik. Tombol per baris:

| Tombol | Fungsi |
|---|---|
| **Buka kunci** | Membuka ujian yang terkunci (boleh menambah waktu) |
| **Reset IP** (baru) | Melepas ikatan IP dan perangkat peserta |
| **Akhiri** | Mengakhiri ujian peserta |

### 20.2 Menu Reset Perangkat & IP

Dipakai saat peserta harus **pindah komputer** atau **IP-nya berganti**, atau akunnya masih "terkunci" di perangkat lain.

- Tanpa kata kunci, daftar hanya menampilkan mahasiswa yang sedang aktif (login atau ujian). Cari NIM/nama untuk menemukan siapa saja.
- Kolom: status login, ujian aktif, **IP terikat**, IP terakhir, aktif terakhir.
- Tombol **Reset** melepas kunci login, IP terikat, dan sesi ujian peserta tersebut, dan **mencatatnya di riwayat** (siapa yang mereset).
- **Riwayat terbaru** menampilkan: login ganda ditolak, IP kembar, IP berubah, dan reset.

**Prosedur kasus umum: komputer peserta rusak di tengah ujian**

1. Peserta pindah ke komputer cadangan dan login. Bila ditolak karena akun masih aktif di komputer lama, lanjut langkah 2.
2. Proktor buka **Reset Perangkat & IP** (atau **Reset IP** pada Monitoring), cari peserta, klik **Reset**, dan konfirmasi.
3. Peserta login lagi di komputer cadangan dan buka ujiannya. Jawaban yang sudah tersimpan tetap ada, dan waktu ujian tidak berubah.
4. Ujian kini terikat ke IP komputer cadangan.

### 20.3 Pesan yang dilihat mahasiswa

| Pesan | Arti | Tindakan |
|---|---|---|
| Akun sedang dipakai di perangkat lain | Ada perangkat lain aktif | Keluar dari perangkat itu, atau tunggu ±2 menit, atau minta reset |
| Sesi perangkat ini dihentikan | Akun dibuka di perangkat lain atau di-reset | Login ulang bila memang berpindah |
| Alamat IP/perangkat berubah | Mode Ketat: IP berbeda dari awal | Hubungi proktor untuk reset |
| Alamat IP dipakai peserta lain | Mode Ketat: IP kembar dengan peserta aktif | Hubungi proktor |
| Ujian terbuka di tempat lain | Ujian yang sama dibuka di tab/perangkat lain | Tutup tab lain |
| Ujian dikunci | Pelanggaran melewati batas | Proktor membuka kunci |

---

## 21. Penilaian dan laporan

- **Nilai otomatis** dihitung saat peserta mengumpulkan atau waktu habis untuk tipe PG, PGK, Benar/Salah, Menjodohkan, dan Isian.
- **Nilai Jawaban** dipakai dosen untuk menilai esai (dan menyesuaikan nilai bila perlu). Nilai akhir peserta bisa berubah setelah esai dinilai; cetak laporan resmi **setelah** penilaian esai selesai.
- **Laporan Hasil Ujian** menampilkan rekap nilai per ujian dan dapat diunduh.
- **Analisis Butir Soal** membantu dosen menilai kualitas soal (tingkat kesukaran dan daya beda).

---

## 22. Berita Acara dengan kop surat dan tanda tangan yang dapat diatur

Ada dua dokumen cetak (A4), keduanya memakai kop surat yang sama.

### 22.1 Mengatur kop surat dan penanda tangan bawaan (admin)

Di halaman berita acara, admin melihat tombol **Atur kop surat & tanda tangan bawaan**.

- **Logo kiri dan kanan** (opsional): unggah PNG/JPG; otomatis diperkecil.
- **Baris teks kop**: tambah/hapus baris, atur teks, ukuran huruf, dan tebal. Pratinjau kop tampil langsung.
- **Garis ganda** di bawah kop: aktif/nonaktif.
- **Kota**: untuk tulisan "Kota, tanggal" di atas tanda tangan.
- **Penanda tangan bawaan**: jumlah bebas; atur kalimat atas ("Mengetahui,"), jabatan, nama, dan NIP; urutkan dengan tombol naik/turun.

Pengaturan ini berlaku untuk semua berita acara. Dosen dan proktor tidak dapat mengubah kop, tetapi dapat mengkhususkan **penanda tangan** per dokumen.

**Isian otomatis pada nama/NIP penanda tangan**

| Tulis | Terisi dengan |
|---|---|
| `{dosen}` `{nip_dosen}` | Nama dan NIP/NIDN pembuat ujian |
| `{pengawas1}` `{nip_pengawas1}` | Pengawas pertama yang diisi pada berita acara pelaksanaan |
| `{pengawas2}` `{nip_pengawas2}` … | Pengawas kedua dan seterusnya |

### 22.2 Berita Acara Ujian (pelaksanaan)

Menu **Berita Acara Ujian** (atau tombol *Berita acara* di Manajemen Ujian) → pilih ujian.

| Diisi manual | Terisi otomatis dari sistem |
|---|---|
| Nomor surat (opsional), ruang, tanggal, jam mulai/selesai, zona waktu, tanggal surat | Jumlah peserta **terdaftar, hadir, tidak hadir** dan daftar nama yang tidak hadir |
| Pengawas (nama dan NIP, boleh lebih dari satu) | Jenis ujian, mata kuliah, kelas, durasi |
| Catatan kejadian (mis. listrik padam) | Ringkasan pelanggaran: jumlah, jenisnya (termasuk DevTools), peserta terkunci |
| Pilihan: sertakan ringkasan pelanggaran, daftar tidak hadir, **lampiran daftar hadir** (halaman terpisah, ada kolom tanda tangan peserta) | |
| Penanda tangan khusus dan jumlah kolom per baris (1–4) | |

Klik **Simpan** untuk menyimpan isian (tersimpan per ujian dan dapat dicetak ulang), lalu **Pratinjau & Cetak**.

### 22.3 Berita Acara Hasil Ujian

Menu **Berita Acara Hasil Ujian** (atau tombol *BA hasil* di Manajemen Ujian) → pilih ujian. Isinya: kop, judul, baris info ujian/KKM/skor maksimal, **empat kotak ringkasan** (peserta selesai, rata-rata, tertinggi/terendah, persentase tuntas), **tabel nilai** (peringkat, NIM, nama, kelas, benar/salah/kosong, skor, nilai, huruf, ketuntasan), catatan, dan tanda tangan.

| Pengaturan | Keterangan |
|---|---|
| KKM | Terisi dari nilai lulus ujian; boleh diubah. Status TUNTAS dihitung ulang sesuai KKM ini |
| Urutan daftar | Peringkat (nilai tertinggi), NIM, atau nama |
| Kolom Benar/Salah/Kosong | Dapat disembunyikan |
| Catatan tambahan, nomor surat, tanggal surat | Opsional |
| Penanda tangan | Memakai bawaan admin (baris pengawas dilewati); dapat dikhususkan |

Yang perlu diketahui:

- Peserta yang mengerjakan lebih dari sekali dicantumkan dengan **nilai terbaik**.
- Peserta yang belum selesai/belum bernilai **tidak dicantumkan**; jumlahnya muncul di catatan.
- Bila ada **esai belum dinilai**, muncul peringatan karena nilai bisa berubah. Cetak setelah penilaian selesai.

### 22.4 Mencetak

1. Klik **Pratinjau & Cetak**, lalu **Cetak / Simpan PDF**.
2. Di jendela cetak pilih kertas **A4**, dan **matikan "Header and footer"** agar bersih. Pilih "Save as PDF" untuk arsip digital.
3. Cocokkan angka berita acara hasil dengan **Laporan Hasil Ujian** pada ujian pertama yang Anda cetak.

### 22.5 Batasan

- Kop surat berlaku untuk seluruh sistem. Kop berbeda per dosen/departemen belum tersedia.
- Label jenis ujian di judul memakai teks tetap (KUIS, UJIAN TENGAH SEMESTER, UJIAN AKHIR SEMESTER, TRY OUT).

---

## 23. Panduan singkat untuk mahasiswa (dapat dicetak)

1. Buka alamat ujian di Chrome atau Edge, lalu masuk dengan NIM/email dan password pada **Kartu Peserta**.
2. Gunakan **satu perangkat saja**. Jangan login di perangkat lain selama ujian.
3. Pilih ujian, masukkan **token** dari pengawas, lalu mulai. Izinkan **layar penuh**.
4. Selama ujian **jangan**: keluar dari layar penuh, berpindah tab/jendela, menyalin/menempel, membuka Developer Tools (F12). Semua tercatat dan bila melebihi batas, ujian terkunci.
5. Alamat **IP** perangkat Anda tampil di layar dan dicatat selama ujian. Jangan berganti jaringan atau komputer di tengah ujian.
6. Jawaban tersimpan otomatis. Tekan **Kumpulkan** setelah selesai; bila waktu habis, jawaban terkirim otomatis.
7. Jika komputer bermasalah, **jangan** menyalakan perangkat lain sendiri. Panggil pengawas untuk melakukan reset perangkat.
8. Tekan **Keluar** setelah selesai agar akun bebas dipakai kembali.

---
---

# BAGIAN C: PEMBARUAN, UJI TERIMA, DAN PEMECAHAN MASALAH

## 24. Memasang pembaruan (patch)

> **Bila memakai repositori Git** (lihat `README.md`): pembaruan cukup `git pull` di folder `cbt-deploy`, lalu langkah 3–4 di bawah. Struktur repositori: SQL di `supabase/migrations`, Edge Function di `supabase/functions`, frontend di `app`.

> **Aturan emas: folder `cbt-deploy` (mis. `~/cbt-deploy`) adalah sumber utama.** Pembaruan ditimpakan ke sana, dan skrip pemasangan dijalankan **dari sana**. Folder `/opt/cbt/kit` hanya berisi salinan skrip operasional (`status.sh`, `snapshot.sh`, `loadtest-*.sh`, dst.) dan **tidak berisi folder `app`**. Menjalankan `05-frontend.sh` dari `/opt/cbt/kit/scripts` akan gagal dengan pesan `change_dir "/opt/cbt/kit/app" failed`.

Pembaruan datang sebagai zip berisi file yang berubah, dengan struktur yang sama seperti `cbt-deploy`.

```bash
# 1. Buat snapshot dulu (di luar jam ujian)
sudo /opt/cbt/kit/scripts/snapshot.sh

# 2. Timpakan pembaruan ke folder sumber
unzip -o patch-cbt-terbaru.zip -d /tmp/patch
rsync -a /tmp/patch/ ~/cbt-deploy/
cd ~/cbt-deploy
sudo chmod +x scripts/*.sh

# 3. Terapkan (semuanya dari ~/cbt-deploy)
sudo ./scripts/03-sql.sh        # hanya menjalankan berkas SQL yang belum pernah jalan
sudo ./scripts/05-frontend.sh   # membangun ulang tampilan web
sudo ./scripts/09-verify.sh     # semua harus lulus

# 4. Segarkan salinan skrip operasional di /opt/cbt/kit
sudo ./scripts/08-backup.sh
```

Tambahan sesuai isi pembaruan:

- **Pembaruan `02-supabase.sh` (perbaikan port & batas laju login)**: jalankan `sudo ./scripts/02-supabase.sh` **di luar jam ujian**. Layanan Supabase dibuat ulang sekitar 1–2 menit. Hasilnya harus menampilkan container `Recreated`/`Started` dan `09-verify.sh` lulus. Penyebab perbaikan: Supabase versi baru mengisi `COMPOSE_FILE` di `.env`, sehingga Docker tidak memuat `docker-compose.override.yml` otomatis dan port tetap terbuka ke jaringan.
- **Berkas SQL baru** cukup diletakkan di `supabase/migrations/` dengan awalan waktu berurutan (mis. `20260101001700_nama.sql`); `03-sql.sh` membacanya otomatis dan melewati yang sudah jalan.
- Jangan menjalankan `rsync` dengan `--delete` ke `cbt-deploy`, agar `config.env` Anda tidak terhapus.

## 25. Daftar berkas SQL (16)

| Berkas | Isi |
|---|---|
| `cbt_kampus_schema`, `tahap4`, `tahap5` | Skema inti, mekanik ujian, penilaian |
| `kartu_peserta`, `aksi_massal`, `daftar_pengguna`, `kelas_dosen`, `dosen_kelas_impor` | Kartu peserta, aksi massal, daftar pengguna, kelas dan impor |
| `perbaikan_esai`, `tinjau_jawaban`, `nilai_manual`, `dashboard` | Penilaian esai, tinjau jawaban, nilai manual, dashboard |
| `ip_peserta`, `ip_tampil` | Pencatatan dan tampilan IP peserta |
| `berita_acara` | Tabel `report_settings` (kop, kota, penanda tangan bawaan) dan `exam_reports` (isi berita acara per ujian) |
| `keamanan_perangkat` | Kolom `exams.ip_policy`, kunci login perangkat, ikatan IP, riwayat `device_events`, fungsi reset |

## 26. Uji terima fitur baru (lakukan sekali setelah pemasangan)

Gunakan ujian percobaan dan **dua akun mahasiswa** (A dan B) dari komputer yang berbeda.

| # | Uji | Hasil yang benar |
|---|---|---|
| 1 | Login akun A di komputer 1, lalu login akun A di komputer 2 | Komputer 2 ditolak: *akun sedang dipakai di perangkat lain* |
| 2 | Di komputer 2, tekan **Reset** pada A di menu Reset Perangkat & IP, lalu login | Berhasil; komputer 1 dihentikan |
| 3 | Mulai ujian (mode Ketat) dengan A; B mencoba mulai dari komputer yang IP-nya sama dengan A | B ditolak: *IP dipakai peserta lain* |
| 4 | Saat ujian A berjalan, pindahkan A ke jaringan/IP lain | Ujian dihentikan: *IP/perangkat berubah*. Setelah **Reset IP**, A dapat melanjutkan dan jawaban tetap utuh |
| 5 | Saat ujian, tekan F12 atau buka DevTools dari menu browser | Tercatat pelanggaran `DEVTOOLS` di Monitoring |
| 6 | Uji juga di laptop dengan zoom 125% dan 150% | Tidak ada pelanggaran palsu. Bila ada, pertimbangkan mode atau menonaktifkan deteksi DevTools |
| 7 | Impor template Excel dan Word bawaan | 2 soal contoh terakhir menampilkan gambar di pratinjau; gambar tampil di daftar soal setelah disimpan |
| 8 | Cetak Berita Acara Ujian dan Berita Acara Hasil Ujian | Kop, angka kehadiran/nilai, dan tanda tangan benar; angka cocok dengan Laporan Hasil Ujian |
| 9 | `sudo ./scripts/09-verify.sh` | Semua lulus, termasuk *gambar soal dapat diunggah & dibuka lewat Nginx* |

> Fitur-fitur ini diuji dengan pembangunan aplikasi, pembacaan template Word/Excel, dan pemeriksaan sintaks SQL. Pengujian di server dan browser sungguhan belum dilakukan oleh penyusun, karena itu uji terima di atas wajib Anda lakukan sebelum ujian resmi.

## 27. Pemecahan masalah tambahan

| Gejala | Penyebab umum | Solusi |
|---|---|---|
| `change_dir "/opt/cbt/kit/app" failed` saat `05-frontend.sh` | Dijalankan dari `/opt/cbt/kit/scripts`, yang tidak memiliki folder `app` | Jalankan dari `~/cbt-deploy` (bagian 24) |
| `command not found` untuk skrip | Path salah (mis. `./scripts/...` dari dalam folder `scripts`) atau belum executable | Pakai path lengkap atau `cd` ke folder induk; `sudo chmod +x scripts/*.sh` |
| `09-verify`: port terbuka ke jaringan / batas laju login tidak aktif | `COMPOSE_FILE` di `.env` membuat override tidak dimuat | Pakai `02-supabase.sh` terbaru lalu jalankan ulang (bagian 24); cek `grep COMPOSE_FILE /opt/cbt/supabase/.env` memuat `docker-compose.override.yml` |
| Mahasiswa: "Akun sedang dipakai di perangkat lain" padahal tidak | Browser ditutup tanpa Keluar | Tunggu ±2 menit atau **Reset** di menu Reset Perangkat & IP |
| Banyak peserta sah ditolak "IP dipakai peserta lain" | Jaringan ber-NAT, semua tampak satu IP | Ubah ujian ke **Hanya catat**; pastikan IP tiap komputer berbeda |
| Peserta ditolak "IP/perangkat berubah" saat wifi berpindah | IP berganti di tengah ujian | **Reset IP** oleh proktor, lalu peserta buka ujian lagi |
| Pelanggaran DevTools muncul pada peserta yang tidak membuka DevTools | Salah deteksi (zoom, jendela terpisah) | Uji zoom; naikkan batas kunci otomatis, atau nonaktifkan deteksi (bagian 19.2) |
| Gambar soal tidak muncul setelah impor | Gambar *Place in Cell* (Excel), gambar mengambang (Word), format EMF/WMF | Lihat bagian 17.6 |
| "Gambar tidak dapat dimuat" di daftar soal | Penyimpanan atau Nginx `/storage/` bermasalah | `09-verify.sh`; lihat `docker compose logs --tail=100 storage` |
| Menu Berita Acara/Reset tidak muncul | Tampilan belum dibangun ulang atau SQL belum dijalankan | `03-sql.sh` lalu `05-frontend.sh` dari `~/cbt-deploy`; muat ulang browser (Ctrl+F5) |
| Kop surat tidak bisa diubah | Hanya admin yang dapat mengubah kop | Login sebagai admin |
| Angka berita acara hasil berbeda dari laporan | KKM diubah, atau peserta lebih dari satu percobaan (dipakai nilai terbaik) | Samakan KKM; baca catatan pada dokumen |
