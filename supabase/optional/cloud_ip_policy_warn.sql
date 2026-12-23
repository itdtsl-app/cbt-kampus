-- OPSIONAL, hanya untuk Supabase Cloud. Jalankan di SQL Editor (bukan migrasi otomatis).
-- Di cloud, server melihat IP publik kampus (NAT) dan header IP dapat dipalsukan klien.
-- Mode "BLOCK" bisa menolak peserta sah. Jadikan "WARN" (hanya catat) sebagai bawaan.
alter table exams alter column ip_policy set default 'WARN';
update exams set ip_policy = 'WARN' where ip_policy = 'BLOCK';
